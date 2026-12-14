import { Router } from "express";
import mongoose from "mongoose";
import {
  Assignment,
  Grade,
  GuidanceProfile,
  StudyProgress,
  StudySession,
  Submission,
  CareerItem,
} from "../models/index.js";
import { roles } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler as a, assert } from "../utils/errors.js";
import { campusToday } from "../utils/dates.js";
import { env } from "../config/env.js";
import { accessibleCourseIds } from "../services/access.js";
import { catalog, taskByKey, tracks } from "./curriculum.js";
import { buildPlan, checkpointOutcome } from "./planner.js";
import { profileInput, progressInput, sessionInput } from "./validation.js";
import { marketFor, requestRefresh } from "./market.js";
import { dayMs, matchesRegion, feedSources } from "./feeds.js";
const router = Router();
router.use(roles("student"));
const prefFields =
  "field branch year goal interests familiar weeklyHours days region openingTypes alerts aspiration targetRole hobbies learningStyle sessionMinutes priority -_id";
router.get(
  "/setup",
  a(async (req, res) => {
    const profile = await GuidanceProfile.findOne({ student: req.user._id })
      .select(prefFields + " intakeVersion")
      .lean();
    if (profile?.intakeVersion === 2) return res.json({ complete: true });
    if (profile) delete profile.intakeVersion;
    res.json({ complete: false, catalog: catalog(), profile });
  }),
);
async function myProfile(student) {
  const profile = await GuidanceProfile.findOne({ student })
    .select(prefFields)
    .lean();
  assert(profile, 409, "Complete your learning profile first.");
  return profile;
}
router.get(
  "/",
  a(async (req, res) => {
    const student = req.user._id;
    const profile = await GuidanceProfile.findOne({ student })
      .select(prefFields)
      .lean();
    if (!profile)
      return res.json({ catalog: catalog(), profile: null, plan: null });
    const now = new Date(),
      today = campusToday(now),
      courses = await accessibleCourseIds(req.user);
    const weekStart = campusToday(new Date(+now - 6 * dayMs));
    const [progress, upcoming, recentGrades, effort] = await Promise.all([
      StudyProgress.find({ student }).lean(),
      Assignment.find({
        course: { $in: courses },
        dueAt: { $gte: now, $lt: new Date(+now + 7 * dayMs) },
      })
        .select("title dueAt")
        .sort({ dueAt: 1 })
        .lean(),
      Grade.find({
        student,
        course: { $in: courses },
        published: true,
        updatedAt: { $gte: new Date(+now - 30 * dayMs) },
      })
        .sort({ updatedAt: -1 })
        .limit(15)
        .populate("assignment", "maxPoints title")
        .lean(),
      StudySession.aggregate([
        { $match: { student } },
        {
          $group: {
            _id: "$task",
            total: { $sum: "$minutes" },
            today: {
              $sum: { $cond: [{ $eq: ["$date", today] }, "$minutes", 0] },
            },
            recent: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$date", weekStart] },
                      { $lte: ["$date", today] },
                    ],
                  },
                  "$minutes",
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);
    const submitted = new Set(
      (
        await Submission.distinct("assignment", {
          student,
          assignment: { $in: upcoming.map((x) => x._id) },
        })
      ).map(String),
    );
    const endDate = campusToday(new Date(+now + 6 * dayMs));
    const work = upcoming
      .filter((x) => !submitted.has(String(x._id)))
      .map((x) => ({ title: x.title, dueDate: campusToday(x.dueAt) }))
      .filter((x) => x.dueDate <= endDate);
    const grade = recentGrades.find(
      (g) =>
        g.assignment?.maxPoints > 0 && g.score / g.assignment.maxPoints < 0.65,
    );
    const review = grade
      ? {
          title: grade.assignment.title,
          percent: Math.round((100 * grade.score) / grade.assignment.maxPoints),
        }
      : null;
    res.json({
      catalog: catalog(),
      profile,
      plan: buildPlan(profile, progress, work, today, review, effort),
      timezone: env.campusTimezone,
    });
  }),
);
router.put(
  "/profile",
  validate(profileInput),
  a(async (req, res) => {
    const student = req.user._id;
    const settings = Object.fromEntries(
      Object.entries(req.body).map(([key, value]) => [
        key,
        { $literal: value },
      ]),
    );
    // A single atomic update preserves the original opt-in instant across edits and concurrent saves.
    const alertsSince = req.body.alerts
      ? {
          $cond: [
            { $eq: ["$alerts", true] },
            { $ifNull: ["$alertsSince", "$$NOW"] },
            "$$NOW",
          ],
        }
      : null;
    await GuidanceProfile.updateOne(
      { student },
      [
        {
          $set: {
            ...settings,
            ...(req.body.priority && { intakeVersion: 2 }),
            student,
            alertsSince,
            createdAt: { $ifNull: ["$createdAt", "$$NOW"] },
          },
        },
      ],
      { upsert: true },
    );
    res.json({ message: "Learning profile saved." });
  }),
);
router.post(
  "/progress",
  validate(progressInput),
  a(async (req, res) => {
    const student = req.user._id,
      entry = req.body,
      task = taskByKey.get(entry.task);
    const result = await mongoose.connection.transaction(async (session) => {
      // Serialise progress and preference changes for one student and guard dependent milestones.
      const profile = await GuidanceProfile.findOneAndUpdate(
        { student },
        { $inc: { __v: 1 } },
        { session, new: true },
      );
      assert(
        profile?.interests.includes(task.track),
        409,
        "Choose this topic in your learning profile first.",
      );
      const old = await StudyProgress.findOne({
        student,
        task: entry.task,
      }).session(session);
      if (old?.status === "completed")
        return {
          status: "completed",
          feedback: "This checkpoint is already in your notebook.",
        };
      if (task.index > 0) {
        const previous = tracks[task.track].tasks[task.index - 1];
        assert(
          await StudyProgress.exists({
            student,
            task: task.track + "." + previous.id,
            status: "completed",
          }).session(session),
          409,
          "Complete the preceding milestone first.",
        );
      }
      const outcome = checkpointOutcome(task, entry);
      await StudyProgress.updateOne(
        { student, task: entry.task },
        {
          $set: {
            status: outcome.status,
            note: entry.note,
            projectUrl: entry.projectUrl,
            completedAt: outcome.status === "completed" ? new Date() : null,
          },
          $inc: { attempts: 1 },
        },
        { session, upsert: true, runValidators: true },
      );
      return outcome;
    });
    res.json(result);
  }),
);
router.post(
  "/study-sessions",
  validate(sessionInput),
  a(async (req, res) => {
    const { task, minutes, requestId } = req.body,
      student = req.user._id;
    const row = await mongoose.connection.transaction(async (session) => {
      const profile = await GuidanceProfile.findOneAndUpdate(
        { student },
        { $inc: { __v: 1 } },
        { session, new: true },
      );
      const previous = await StudySession.findOne({
        student,
        requestId,
      }).session(session);
      if (previous) {
        assert(
          previous.task === task && previous.minutes === minutes,
          409,
          "This session was already saved with different values.",
        );
        return previous;
      }
      const info = taskByKey.get(task);
      assert(
        profile?.interests.includes(info.track),
        409,
        "Choose this topic in your learning profile first.",
      );
      if (info.index > 0)
        assert(
          await StudyProgress.exists({
            student,
            task:
              info.track + "." + tracks[info.track].tasks[info.index - 1].id,
            status: "completed",
          }).session(session),
          409,
          "Complete the preceding milestone first.",
        );
      const [created] = await StudySession.create(
        [{ student, task, minutes, requestId, date: campusToday() }],
        { session },
      );
      return created;
    });
    res.json({ minutes: row.minutes, date: row.date });
  }),
);
router.get(
  "/market",
  a(async (req, res) =>
    res.json(await marketFor(await myProfile(req.user._id))),
  ),
);
router.post(
  "/market/refresh",
  a(async (_req, res) => res.json({ message: await requestRefresh() })),
);
router.get(
  "/openings/:id",
  a(async (req, res) => {
    assert(/^[0-9a-f]{24}$/i.test(req.params.id), 400, "Invalid opening.");
    const profile = await myProfile(req.user._id);
    const item = await CareerItem.findOne({
      _id: req.params.id,
      source: {
        $in: feedSources()
          .filter((s) => s.type === "jobs")
          .map((s) => s.key),
      },
      kind: { $in: profile.openingTypes },
      topics: { $in: profile.interests },
      active: true,
      lastSeenAt: { $gte: new Date(Date.now() - 2 * dayMs) },
    }).lean();
    assert(
      item && matchesRegion(profile.region, item.location),
      404,
      "This opening has closed or no longer matches your preferences.",
    );
    res.json({ item });
  }),
);
export default router;
