import { Router } from "express";
import { z } from "zod";
import { CareerItem, FeedState } from "../models/Guidance.js";
import { Application, Preferences, JobMatch, JobSource } from "./models.js";
import {
  owned,
  objectId,
  versionOf,
  revision,
  transaction,
  preferences,
  literalSearch,
  parseQuery,
  migrateLegacy,
} from "./resumes.js";
import {
  jobHash,
  matchResume,
  statuses,
  resumeSkillLookup,
  fitTier,
  fitRubric,
} from "./matching.js";
import { validate, validateIds } from "../middleware/validate.js";
import { asyncHandler as a, assert } from "../utils/errors.js";
export const jobRoutes = Router();
jobRoutes.param("id", (req, res, next) => validateIds(req, res, next));
const selectResume = async (owner, id) => {
  if (!id) {
    await migrateLegacy(owner);
    id = (await Preferences.findOne({ owner }).lean())?.primary;
  }
  return id ? owned(owner, id) : null;
};
export async function postingFor(owner, id, hash) {
  const row = await CareerItem.findOne({
    _id: id,
    kind: { $in: ["job", "internship"] },
  }).lean();
  const application = await Application.findOne({ owner, job: id }).lean();
  assert(row?.active || application?.posting, 404, "Opening unavailable.");
  const liveHash = row && (row.contentHash || jobHash(row));
  const useHistory =
    application?.posting &&
    (!row?.active ||
      (hash && liveHash !== hash && application.posting.contentHash === hash));
  const job = useHistory
    ? { ...application.posting, active: Boolean(row?.active) }
    : { ...row, contentHash: liveHash };
  assert(
    !hash || hash === job.contentHash,
    409,
    "The employer changed this listing. Reopen the job before tailoring.",
  );
  return { job, application };
}
const filters = z.object({
  resumeId: objectId.optional(),
  q: z.string().max(100).default(""),
  location: z.string().max(100).default(""),
  experience: z.enum(["Internship", "Entry level", "Senior"]).optional(),
  type: z
    .enum(["job", "internship", "Full-time", "Part-time", "Contract"])
    .optional(),
  saved: z.literal("true").optional(),
  mode: z.enum(["Remote", "Hybrid", "On-site"]).optional(),
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(30)]))
    .optional(),
  minFit: z.coerce.number().int().min(0).max(100).optional(),
  sort: z.enum(["recent", "fit", "salary"]).default("recent"),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  period: z.string().max(20).optional(),
  after: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(20),
});
export const postingFields =
  "title publisher source externalId description descriptionCoverage contentHash location skills topics url workMode experience employmentType salary firstSeenAt lastSeenAt publishedAt kind active";
jobRoutes.get(
  "/jobs",
  a(async (req, res) => {
    const f = parseQuery(filters, req),
      owner = req.user._id,
      doc = await selectResume(owner, f.resumeId);
    assert(
      f.sort !== "salary" || (f.currency && f.period),
      400,
      "Choose a currency and pay period for salary ranking.",
    );
    const bookmarks = await Application.distinct("job", {
      owner,
      $or: [{ bookmarked: true }, { status: "Saved" }],
    });
    const savedIds = new Set(bookmarks.map(String));
    const query = {
      active: true,
      duplicateOf: null,
      kind: { $in: ["job", "internship"] },
    };
    if (f.saved) {
      query._id = { $in: bookmarks };
      delete query.active;
      delete query.duplicateOf;
    }
    if (f.type === "job" || f.type === "internship") query.kind = f.type;
    else if (f.type) {
      const pattern = {
        "Full-time": /\bfull[-_ ]?time\b/i,
        "Part-time": /\bpart[-_ ]?time\b/i,
        Contract: /\bcontract(?:or)?\b/i,
      }[f.type];
      query.$and = [{ $or: [{ employmentType: pattern }, { title: pattern }] }];
    }
    if (f.q)
      query.$or = ["title", "publisher", "skills", "description"].map((k) => ({
        [k]: new RegExp(literalSearch(f.q), "i"),
      }));
    if (f.location) query.location = new RegExp(literalSearch(f.location), "i");
    if (f.experience) query.experience = f.experience;
    if (f.mode) query.workMode = f.mode;
    if (f.days)
      query.publishedAt = {
        $gte: new Date(Date.now() - f.days * 86400000),
        $lte: new Date(),
      };
    if (f.sort === "salary") {
      query["salary.currency"] = f.currency;
      query["salary.period"] = f.period;
      query["salary.max"] = { $type: "number" };
    }
    let cursor;
    if (f.after) {
      try {
        cursor = JSON.parse(Buffer.from(f.after, "base64url").toString());
      } catch {}
      assert(
        Array.isArray(cursor) &&
          Number.isFinite(cursor[0]) &&
          objectId.safeParse(cursor[1]).success,
        400,
        "Invalid page cursor.",
      );
    }
    const rows = [];
    const supported = doc ? resumeSkillLookup(doc) : null;
    for await (const j of CareerItem.find(query)
      .select(postingFields)
      .lean()
      .cursor()) {
      const score =
        supported && j.skills?.length
          ? Math.round(
              (100 * j.skills.filter(supported).length) / j.skills.length,
            )
          : null;
      if (f.minFit != null && (score ?? -1) < f.minFit) continue;
      const value =
        f.sort === "fit"
          ? (score ?? -1)
          : f.sort === "salary"
            ? j.salary.max
            : +new Date(j.publishedAt || j.firstSeenAt);
      const id = String(j._id);
      if (
        cursor &&
        (value > cursor[0] || (value === cursor[0] && id >= cursor[1]))
      )
        continue;
      const { description, ...item } = j;
      rows.push({
        item: {
          ...item,
          bookmarked: savedIds.has(id),
          preview: description
            ?.slice(0, 400)
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 240),
          contentHash: j.contentHash || jobHash(j),
          fit: doc && { score, tier: fitTier(score), revision: doc.revision },
        },
        value,
        id,
      });
      rows.sort((a, b) => b.value - a.value || b.id.localeCompare(a.id));
      if (rows.length > f.limit + 1) rows.pop();
    }
    const last = rows[f.limit - 1];
    const sources = await FeedState.find({ key: /^(gh-|lever-|adzuna-)/ })
      .select("key successAt status attemptedAt -_id")
      .lean();
    res.json({
      items: rows.slice(0, f.limit).map((r) => r.item),
      next:
        rows.length > f.limit
          ? Buffer.from(JSON.stringify([last.value, last.id])).toString(
              "base64url",
            )
          : null,
      resume: doc
        ? { _id: doc._id, title: doc.title, revision: doc.revision }
        : null,
      sources,
    });
  }),
);
jobRoutes.get(
  "/jobs/:id",
  a(async (req, res) => {
    const { resumeId, hash } = parseQuery(
      z.object({
        resumeId: objectId.optional(),
        hash: z.string().length(64).optional(),
      }),
      req,
    );
    const { job, application } = await postingFor(
      req.user._id,
      req.params.id,
      hash,
    );
    const doc = await selectResume(req.user._id, resumeId);
    let fit = null;
    if (doc) {
      const key = {
        owner: req.user._id,
        resume: doc._id,
        revision: doc.revision,
        job: job._id,
        contentHash: job.contentHash,
        rubric: fitRubric,
      };
      fit = (await JobMatch.findOne(key).lean())?.result;
      if (!fit) {
        fit = matchResume(doc, job);
        await transaction(async (session) => {
          await preferences(req.user._id, session);
          await owned(req.user._id, doc._id, session);
          await JobMatch.updateOne(
            key,
            { $setOnInsert: { ...key, result: fit } },
            { upsert: true, session },
          );
        });
      }
    }
    const observations = await JobSource.find({
      job: job.duplicateOf || job._id,
    })
      .select(
        "source externalId url publishedAt firstSeenAt lastSeenAt active contentHash",
      )
      .lean();
    res.json({ job, fit, application, observations });
  }),
);
jobRoutes.get(
  "/preferences/alerts",
  a(async (req, res) =>
    res.json({
      enabled: Boolean(
        (await Preferences.findOne({ owner: req.user._id }).lean())
          ?.matchAlerts,
      ),
    }),
  ),
);
jobRoutes.put(
  "/preferences/alerts",
  validate(z.strictObject({ enabled: z.boolean() })),
  a(async (req, res) => {
    await transaction(async (session) => {
      const p = await preferences(req.user._id, session);
      if (p.matchAlerts !== req.body.enabled) {
        p.matchAlerts = req.body.enabled;
        p.alertsSince = p.matchAlerts ? new Date() : null;
        await p.save({ session });
      }
    });
    res.sendStatus(204);
  }),
);
jobRoutes.get(
  "/applications",
  a(async (req, res) =>
    res.json({
      items: await Application.find({ owner: req.user._id })
        .select(
          "job status notes appliedTitle appliedRevision posting.title posting.publisher updatedAt",
        )
        .sort({ updatedAt: -1 })
        .lean(),
    }),
  ),
);
jobRoutes.put(
  "/jobs/:id/application",
  validate(
    z.union([
      z.strictObject({ bookmarked: z.boolean() }),
      z.strictObject({
        status: z.enum(statuses),
        notes: z.string().max(1500).optional(),
        resumeId: objectId.optional(),
        revision: revision.optional(),
        jobHash: z.string().length(64).optional(),
      }),
    ]),
  ),
  a(async (req, res) => {
    const owner = req.user._id,
      id = req.params.id,
      b = req.body;
    const result = await transaction(async (session) => {
      await preferences(owner, session);
      let app = await Application.findOne({ owner, job: id }).session(session);
      const live = await CareerItem.findOne({
        _id: id,
        kind: { $in: ["job", "internship"] },
      })
        .session(session)
        .lean();
      assert(live?.active || app, 404, "Opening unavailable.");
      const posting = live?.active
        ? { ...live, contentHash: live.contentHash || jobHash(live) }
        : app.posting;
      assert(
        !b.jobHash ||
          b.jobHash === posting.contentHash ||
          b.jobHash === app?.posting?.contentHash,
        409,
        "The job has changed. Review the new description.",
      );
      if (b.bookmarked === false && !app) return null;
      if (!app)
        app = new Application({
          owner,
          job: id,
          posting,
          status: "Not applied",
          history: [],
        });
      // Bookmarks and application progress can coexist. Keep the existing
      // Saved tracker state in sync without undoing a submitted application.
      let status = b.status;
      if (b.bookmarked !== undefined) {
        app.bookmarked = b.bookmarked;
        if (b.bookmarked && app.status === "Not applied") status = "Saved";
        else if (!b.bookmarked && app.status === "Saved")
          status = "Not applied";
        else return app.save({ session });
      } else if (status === "Saved" || app.status === "Saved") {
        app.bookmarked = status !== "Not applied";
      }
      if (status === "Applied" && !app.appliedVersion) {
        assert(
          b.resumeId && b.revision,
          400,
          "Select the resume revision you submitted.",
        );
        const v = await versionOf(owner, b.resumeId, b.revision, session);
        app.appliedVersion = v._id;
        app.appliedTitle = v.title;
        app.appliedRevision = v.revision;
        if (!b.jobHash || b.jobHash === posting.contentHash)
          app.posting = posting;
      }
      if (app.status !== status)
        app.history.push({ from: app.status, to: status, at: new Date() });
      app.status = status;
      if (b.notes !== undefined) app.notes = b.notes;
      return app.save({ session });
    });
    res.json({ application: result });
  }),
);
