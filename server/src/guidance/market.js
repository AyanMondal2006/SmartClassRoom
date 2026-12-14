import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { JobSource, Preferences, Resume, Vector } from "../career/models.js";
import { matchResume, jobHash } from "../career/matching.js";
import {
  CareerItem,
  FeedState,
  GuidanceProfile,
  Notification,
  User,
} from "../models/index.js";
import { feedSources, fetchSource, matchesRegion, dayMs } from "./feeds.js";

async function reconcileVacancies(keys, session) {
  const rows = await CareerItem.find({ identityKey: { $in: [...keys] } })
    .select("source externalId identityKey active duplicateOf firstSeenAt")
    .sort({ firstSeenAt: 1, _id: 1 })
    .session(session)
    .lean();
  const groups = new Map(),
    jobs = [],
    sources = [];
  for (const row of rows) {
    const group = groups.get(row.identityKey) || [];
    group.push(row);
    groups.set(row.identityKey, group);
  }
  const priority = (row) =>
    (row.active ? 0 : 2) + (/^(?:gh-|lever-)/.test(row.source) ? 0 : 1);
  for (const group of groups.values()) {
    const chosen = group.reduce((best, row) =>
      priority(row) < priority(best) ? row : best,
    );
    for (const row of group) {
      const target = String(row._id) === String(chosen._id) ? null : chosen._id;
      if (String(row.duplicateOf || "") !== String(target || ""))
        jobs.push({
          updateOne: {
            filter: { _id: row._id },
            update: target
              ? { $set: { duplicateOf: target } }
              : { $unset: { duplicateOf: 1 } },
          },
        });
      sources.push({
        updateOne: {
          filter: {
            source: row.source,
            externalId: row.externalId,
            job: { $ne: chosen._id },
          },
          update: { $set: { job: chosen._id } },
        },
      });
    }
  }
  if (jobs.length) await CareerItem.bulkWrite(jobs, { session });
  if (sources.length) await JobSource.bulkWrite(sources, { session });
}
export function pollMinutes() {
  const n = Number(process.env.CAREER_REFRESH_MINUTES || 60);
  if (!Number.isInteger(n) || n < 15 || n > 1440)
    throw new Error(
      "CAREER_REFRESH_MINUTES must be an integer between 15 and 1440.",
    );
  return n;
}
export async function refreshSource(source, now, read = fetchSource) {
  await FeedState.updateOne(
    { key: source.key },
    { $max: { attemptedAt: now } },
    { upsert: true },
  );
  try {
    const items = await read(source, now);
    const runId = randomUUID();
    await mongoose.connection.transaction(async (session) => {
      const previous = await FeedState.findOne({ key: source.key })
        .session(session)
        .lean();
      if (previous?.successAt > now || previous?.attemptedAt > now) return;
      const priorKeys =
        source.type === "jobs"
          ? await CareerItem.distinct("identityKey", {
              source: source.key,
              active: true,
              identityKey: { $type: "string" },
            }).session(session)
          : [];
      // A board's first inventory may contain old undated vacancies. Display those without treating them as new openings.
      const operations = items.map((item) => ({
        updateOne: {
          filter: { source: item.source, externalId: item.externalId },
          update: {
            $set: { ...item, active: true, lastSeenAt: now },
            ...(!item.identityKey && source.type === "jobs"
              ? { $unset: { duplicateOf: 1 } }
              : {}),
            $setOnInsert: {
              firstSeenAt: now,
              alertAt: item.publishedAt || (previous?.successAt ? now : null),
            },
          },
          upsert: true,
        },
      }));
      if (operations.length)
        await CareerItem.bulkWrite(operations, { ordered: true, session });
      const cutoff =
        source.provider === "adzuna" ? new Date(+now - 7 * dayMs) : now;
      await CareerItem.updateMany(
        { source: source.key, lastSeenAt: { $lt: cutoff }, active: true },
        { $set: { active: false } },
        { session },
      );
      if (source.type === "jobs") {
        const records = await CareerItem.find({
          source: source.key,
          lastSeenAt: now,
        })
          .select(
            "source externalId url publishedAt firstSeenAt lastSeenAt contentHash",
          )
          .session(session)
          .lean();
        if (records.length)
          await JobSource.bulkWrite(
            records.map(({ _id, ...row }) => ({
              updateOne: {
                filter: { source: row.source, externalId: row.externalId },
                update: { $set: { ...row, job: _id, runId, active: true } },
                upsert: true,
              },
            })),
            { session },
          );
        await JobSource.updateMany(
          { source: source.key, lastSeenAt: { $lt: cutoff } },
          { $set: { active: false } },
          { session },
        );
        const keys = new Set([
          ...priorKeys,
          ...items.map((i) => i.identityKey).filter(Boolean),
        ]);
        if (keys.size) await reconcileVacancies(keys, session);
        if (process.env.CAREER_VECTOR_INDEX) {
          const closed = await CareerItem.find({
            source: source.key,
            active: false,
          })
            .distinct("_id")
            .session(session);
          await Vector.updateMany(
            { scope: "job", job: { $in: closed }, active: true },
            { $set: { active: false } },
            { session },
          );
        }
      }
      await FeedState.updateOne(
        { key: source.key },
        { $set: { successAt: now, status: "ok" } },
        { session },
      );
    });
  } catch (e) {
    await FeedState.updateOne(
      { key: source.key, attemptedAt: now },
      { $set: { status: "unavailable" } },
    );
    console.warn("Career source unavailable:", source.key, e.message);
  }
}
async function currentListings(profile, now, alertsOnly = false) {
  const query = {
    guidanceEligible: { $ne: false },
    duplicateOf: null,
    source: {
      $in: feedSources()
        .filter((s) => s.type === "jobs")
        .map((s) => s.key),
    },
    kind: { $in: profile.openingTypes },
    topics: { $in: profile.interests },
    active: true,
    lastSeenAt: { $gte: new Date(+now - 2 * dayMs) },
  };
  if (alertsOnly)
    query.alertAt = {
      $gte: new Date(
        Math.max(+new Date(profile.alertsSince), +now - 7 * dayMs),
      ),
      $lte: now,
    };
  const out = [];
  // Apply the geographic preference before limiting results, including city/country aliases.
  for await (const row of CareerItem.find(query)
    .sort({ publishedAt: -1, firstSeenAt: -1, _id: 1 })
    .lean()
    .cursor()) {
    if (matchesRegion(profile.region, row.location)) out.push(row);
    if (!alertsOnly && out.length >= 30) break;
  }
  return out;
}
export async function marketFor(profile, now = new Date()) {
  const sources = feedSources(),
    keys = sources.map((s) => s.key);
  const [news, jobs, states] = await Promise.all([
    CareerItem.find({
      source: { $in: keys },
      kind: "news",
      topics: { $in: profile.interests },
      active: true,
      lastSeenAt: { $gte: new Date(+now - 2 * dayMs) },
      publishedAt: { $gte: new Date(+now - 45 * dayMs) },
    })
      .sort({ publishedAt: -1 })
      .limit(36)
      .lean(),
    currentListings(profile, now),
    FeedState.find({ key: { $in: keys } }).lean(),
  ]);
  return {
    news: [...new Map(news.map((item) => [item.url, item])).values()].slice(
      0,
      18,
    ),
    jobs,
    portals:
      !profile.region || matchesRegion("India", profile.region)
        ? [
            {
              label: "AICTE National Internship Portal",
              url: "https://internship.aicte-india.org/internships",
            },
            {
              label: "National Career Service",
              url: "https://www.ncs.gov.in/",
            },
          ]
        : [],
    enabled: process.env.CAREER_FEEDS_ENABLED !== "false",
    minutes: pollMinutes(),
    sources: sources.map((s) => {
      const state = states.find((row) => row.key === s.key);
      return {
        key: s.key,
        label: s.label,
        type: s.type,
        status: state?.status || "pending",
        attemptedAt: state?.attemptedAt,
        successAt: state?.successAt,
      };
    }),
  };
}
export async function deliverCareerAlerts(now = new Date()) {
  // A student opting into resume-based alerts receives one type of alert for each job.
  for await (const pref of Preferences.find({
    matchAlerts: true,
    primary: { $ne: null },
    alertsSince: { $ne: null },
  })
    .lean()
    .cursor()) {
    if (
      !(await User.exists({ _id: pref.owner, active: true, role: "student" }))
    )
      continue;
    const doc = await Resume.findOne({
      _id: pref.primary,
      owner: pref.owner,
    }).lean();
    if (!doc) continue;
    const profile = await GuidanceProfile.findOne({ student: pref.owner })
      .select("region")
      .lean();
    for await (const j of CareerItem.find({
      kind: { $in: ["job", "internship"] },
      active: true,
      duplicateOf: null,
      lastSeenAt: { $gte: new Date(+now - 2 * dayMs) },
      alertAt: {
        $gte: new Date(Math.max(+pref.alertsSince, +now - 7 * dayMs)),
        $lte: now,
      },
    })
      .lean()
      .cursor()) {
      if (!matchesRegion(profile?.region || "", j.location)) continue;
      const fit = matchResume(doc, j);
      if ((fit.score ?? 0) < 75) continue;
      const key = j.identityKey
        ? "match/vacancy/" + j.identityKey
        : "match/" + j._id + "/" + (j.contentHash || jobHash(j));
      await Notification.updateOne(
        { user: pref.owner, careerKey: key },
        {
          $setOnInsert: {
            title: "New match · " + j.publisher,
            body: j.title + " · " + fit.score + "% listed-skill coverage",
            link: "/dashboard/jobs?opening=" + j._id,
          },
        },
        { upsert: true },
      );
    }
  }
  for await (const p of GuidanceProfile.find({
    alerts: true,
    alertsSince: { $ne: null },
  })
    .lean()
    .cursor()) {
    if (!(await User.exists({ _id: p.student, role: "student", active: true })))
      continue;
    if (
      await Preferences.exists({
        owner: p.student,
        matchAlerts: true,
        primary: { $ne: null },
      })
    )
      continue;
    const jobs = await currentListings(p, now, true);
    const ops = jobs.map((j) => ({
      updateOne: {
        filter: { user: p.student, careerKey: String(j._id) },
        update: {
          $setOnInsert: {
            user: p.student,
            careerKey: String(j._id),
            title: ("New " + j.kind + " · " + j.publisher).slice(0, 160),
            body: j.title + (j.location ? " · " + j.location : ""),
            link: "/guidance?tab=market&opening=" + j._id,
            readAt: null,
            createdAt: now,
            updatedAt: now,
          },
        },
        upsert: true,
        timestamps: false,
      },
    }));
    if (ops.length) await Notification.bulkWrite(ops, { ordered: false });
  }
}
export async function syncFeeds(
  sources = feedSources(),
  read = fetchSource,
  now = new Date(),
) {
  // Bound outbound concurrency, and finish all source snapshots before notifying students.
  for (let i = 0; i < sources.length; i += 3)
    await Promise.all(
      sources.slice(i, i + 3).map((s) => refreshSource(s, now, read)),
    );
  await deliverCareerAlerts(now);
  if (process.env.CAREER_VECTOR_INDEX) {
    const { prepareJobVectors } = await import("../career/assistant.js");
    try {
      await prepareJobVectors();
    } catch {
      console.warn(
        "Career vector indexing deferred. Listed-skill matching is available.",
      );
    }
  }
}
let runRefresh;
export async function requestRefresh() {
  if (!runRefresh)
    return "Scheduled refresh is disabled. Showing the last saved listings.";
  const now = new Date();
  const claimed = await FeedState.updateOne(
    {
      key: "refresh-lease",
      $or: [{ owner: { $exists: false } }, { leaseUntil: { $lte: now } }],
      attemptedAt: { $not: { $gt: new Date(+now - 15 * 60000) } },
    },
    { $set: { attemptedAt: now, leaseUntil: now } },
  );
  if (!claimed.modifiedCount)
    return "A refresh is running or was requested in the last 15 minutes.";
  void runRefresh();
  return "Checking publishers and employers. New articles and openings will appear here automatically.";
}
export function startCareerWorker() {
  if (process.env.CAREER_FEEDS_ENABLED === "false") return () => {};
  const period = pollMinutes() * 60000,
    sources = feedSources(),
    owner = randomUUID(),
    key = "refresh-lease";
  let stopped = false,
    busy = false;
  async function tick() {
    if (stopped || busy) return;
    busy = true;
    try {
      await FeedState.updateOne(
        { key },
        { $setOnInsert: { leaseUntil: new Date(0) } },
        { upsert: true },
      );
      const now = new Date();
      const acquired = await FeedState.findOneAndUpdate(
        { key, leaseUntil: { $lte: now } },
        {
          $set: {
            owner,
            attemptedAt: now,
            leaseUntil: new Date(+now + 15 * 60000),
          },
        },
        { new: true },
      );
      if (!acquired) return;
      // Renew during long notification runs so a second replica cannot reconcile an overlapping snapshot.
      const heartbeat = setInterval(
        () =>
          FeedState.updateOne(
            { key, owner },
            { $set: { leaseUntil: new Date(Date.now() + 15 * 60000) } },
          ).catch((e) => console.warn("Career refresh lease:", e.message)),
        60000,
      );
      heartbeat.unref();
      try {
        await syncFeeds(sources);
      } finally {
        clearInterval(heartbeat);
        await FeedState.updateOne(
          { key, owner },
          {
            $set: { leaseUntil: new Date(Date.now() + period) },
            $unset: { owner: 1 },
          },
        );
      }
    } catch (e) {
      console.warn("Career refresh could not finish:", e.message);
    } finally {
      busy = false;
    }
  }
  runRefresh = tick;
  void tick();
  const timer = setInterval(tick, 60000);
  timer.unref();
  return () => {
    stopped = true;
    runRefresh = undefined;
    clearInterval(timer);
  };
}
