import { Router } from "express";
import { roles } from "../middleware/auth.js";
import { asyncHandler as a } from "../utils/errors.js";
import { Notification } from "../models/Notification.js";
import { GuidanceProfile, FeedState } from "../models/Guidance.js";
import { Entry, CommunityPost } from "../workspace/models.js";
import { preferences, transaction } from "./resumes.js";
import {
  Resume,
  ResumeVersion,
  ResumeAnalysis,
  ProfileAudit,
  Application,
  JobMatch,
  Vector,
  SkillPlan,
  CareerTask,
  Preferences,
  Report,
  Usage,
} from "./models.js";
export const operationRoutes = Router();
operationRoutes.get(
  "/operations",
  roles("admin"),
  a(async (req, res) => {
    const since = new Date(Date.now() - 86400000);
    const month = new Date().toISOString().slice(0, 7);
    const [groups, oldest, completed, sources, usage, web] = await Promise.all([
      CareerTask.aggregate([
        {
          $match: {
            kind: { $in: ["import", "export"] },
            createdAt: { $gte: since },
          },
        },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      CareerTask.findOne({ status: "queued", expiresAt: { $gt: new Date() } })
        .sort({ createdAt: 1 })
        .select("createdAt")
        .lean(),
      CareerTask.find({
        status: "completed",
        kind: { $in: ["import", "export"] },
        updatedAt: { $gte: since },
      })
        .select("createdAt updatedAt")
        .sort({ updatedAt: -1 })
        .limit(1000)
        .lean(),
      FeedState.find({ status: { $exists: true } })
        .select("key attemptedAt successAt status -_id")
        .lean(),
      Usage.findOne({ key: "month/" + month }).lean(),
      Usage.findOne({ key: "web/" + month }).lean(),
    ]);
    const times = completed
      .map((t) => +t.updatedAt - +t.createdAt)
      .sort((a, b) => a - b);
    const percentile = (p) =>
      times.length ? times[Math.ceil(p * times.length) - 1] : null;
    res.json({
      since,
      queue: Object.fromEntries(groups.map((g) => [g._id, g.count])),
      oldestQueuedMs: oldest ? Date.now() - oldest.createdAt : 0,
      completedSample: times.length,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      ai: {
        month,
        responses: usage?.responses || 0,
        reportedTokens: usage?.reportedTokens || 0,
        reservedTokens: usage?.used || 0,
        tokenLimit: Number(process.env.CAREER_MONTHLY_TOKEN_LIMIT || 2000000),
        webSearchReservations: web?.used || 0,
      },
      sources,
    });
  }),
);
operationRoutes.delete(
  "/my-data",
  roles("student"),
  a(async (req, res) => {
    const owner = req.user._id;
    await transaction(async (session) => {
      await preferences(owner, session);
      await Usage.deleteMany(
        { key: new RegExp("^day/" + owner + "/") },
        { session },
      );
      for (const m of [
        Resume,
        ResumeVersion,
        ResumeAnalysis,
        ProfileAudit,
        Application,
        JobMatch,
        Vector,
        SkillPlan,
        CareerTask,
        Preferences,
      ])
        await m.deleteMany({ owner }, { session });
      await Entry.deleteMany(
        { student: owner, kind: { $in: ["resume", "career-chat"] } },
        { session },
      );
      const posts = await CommunityPost.find({ author: owner })
        .distinct("_id")
        .session(session);
      await Report.deleteMany(
        { $or: [{ reporter: owner }, { post: { $in: posts } }] },
        { session },
      );
      await CommunityPost.deleteMany({ author: owner }, { session });
      await CommunityPost.updateMany(
        { $or: [{ likes: owner }, { bookmarks: owner }] },
        { $pull: { likes: owner, bookmarks: owner } },
        { session },
      );
      await CommunityPost.updateMany(
        { "comments.author": owner },
        {
          $set: {
            "comments.$[c].body": "[Removed]",
            "comments.$[c].removed": true,
          },
          $unset: { "comments.$[c].author": 1 },
        },
        { session, arrayFilters: [{ "c.author": owner }] },
      );
      await Notification.deleteMany(
        { user: owner, careerKey: { $type: "string" } },
        { session },
      );
      await GuidanceProfile.updateOne(
        { student: owner },
        { $set: { alerts: false, alertsSince: null } },
        { session },
      );
    });
    res.sendStatus(204);
  }),
);
