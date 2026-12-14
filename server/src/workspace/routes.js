import { Router } from "express";
import mongoose from "mongoose";
import { createHash } from "node:crypto";
import { z } from "zod";
import { roles } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler as a, assert } from "../utils/errors.js";
import { Entry, CommunityPost } from "./models.js";
import { safeHttps } from "../guidance/validation.js";
import { tutorRouter } from "./tutor.js";
import { videosFor } from "./videos.js";
import { GuidanceProfile } from "../models/Guidance.js";
import { legacyRead, legacyWrite } from "../career/resumes.js";
const router = Router();
router.use(roles("student"));
const title = z.string().trim().min(1).max(160);
const https = z.string().max(1500).refine(safeHttps, "Enter an HTTPS link.");
const platform = (host) =>
  z.union([
    z.literal(""),
    https.refine((v) => {
      try {
        return (
          ["www." + host, host].includes(new URL(v).hostname) &&
          new URL(v).pathname.length > 1
        );
      } catch {
        return false;
      }
    }, "Enter a profile URL on " + host),
  ]);
const schemas = {
  resume: z.strictObject({
    title,
    text: z.string().trim().min(1).max(20000),
    template: z.enum(["Classic", "Compact"]),
  }),
  coding: z.strictObject({
    leetcode: platform("leetcode.com"),
    codechef: platform("codechef.com"),
  }),
  course: z
    .strictObject({
      title,
      url: https,
      progress: z.number().int().min(0).max(100),
      due: z.iso.date(),
      start: z.iso.date(),
    })
    .refine(
      (c) => c.due >= c.start,
      "Choose a finish date on or after the start.",
    ),
  task: z.strictObject({
    title,
    status: z.enum(["Pending", "In progress", "Completed"]),
    due: z.iso.date(),
    source: z.string().trim().max(1200),
    minutes: z.number().int().min(1).max(240),
  }),
};
router.get("/entries/resume", a(legacyRead));
router.put("/entries/resume", validate(schemas.resume), a(legacyWrite));
router.get(
  "/entries/:kind",
  a(async (req, res) => {
    const kind = req.params.kind;
    assert(
      Object.hasOwn(schemas, kind) || ["mentor", "coach"].includes(kind),
      404,
      "Unknown collection.",
    );
    const query = Entry.find({ student: req.user._id, kind })
      .select("data createdAt updatedAt")
      .sort({ createdAt: -1 });
    if (["mentor", "coach"].includes(kind)) query.limit(80);
    res.json({ items: await query.lean() });
  }),
);
for (const [kind, schema] of Object.entries(schemas)) {
  const path = "/entries/" + kind;
  if (["resume", "coding"].includes(kind)) {
    router.put(
      path,
      validate(schema),
      a(async (req, res) => {
        const item = await Entry.findOneAndUpdate(
          { student: req.user._id, kind },
          { $set: { data: req.body } },
          { upsert: true, new: true },
        );
        res.json({ item });
      }),
    );
  } else {
    router.post(
      path,
      validate(schema),
      a(async (req, res) =>
        res.status(201).json({
          item: await Entry.create({
            student: req.user._id,
            kind,
            data: req.body,
          }),
        }),
      ),
    );
    router.put(
      path + "/:id",
      validate(schema),
      a(async (req, res) => {
        const item = await Entry.findOneAndUpdate(
          { _id: req.params.id, student: req.user._id, kind },
          { $set: { data: req.body } },
          { new: true },
        );
        assert(item, 404, "This item could not be found.");
        res.json({ item });
      }),
    );
  }
}
router.post(
  "/syllabus",
  validate(z.strictObject({ topics: z.array(schemas.task).min(1).max(60) })),
  a(async (req, res) => {
    await mongoose.connection.transaction((session) =>
      Entry.bulkWrite(
        req.body.topics.map((data) => {
          // Reimporting a syllabus preserves the status of an already scheduled topic.
          const digest = createHash("sha256")
            .update(
              JSON.stringify([
                String(req.user._id),
                "syllabus",
                data.due,
                data.title,
              ]),
            )
            .digest("hex");
          const _id = new mongoose.Types.ObjectId(digest.slice(0, 24));
          return {
            updateOne: {
              filter: { _id, student: req.user._id, kind: "task" },
              update: { $setOnInsert: { data } },
              upsert: true,
            },
          };
        }),
        { session },
      ),
    );
    res.sendStatus(201);
  }),
);
const postText = (limit) =>
  z.strictObject({ body: z.string().trim().min(1).max(limit) });
router.get(
  "/community",
  a(async (req, res) => {
    const items = await CommunityPost.find({hidden:{$ne:true}}).select("-bookmarks")
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("author", "name")
      .populate("comments.author", "name")
      .lean();
    res.json({
      items: items.map(({ likes, ...post }) => ({
        ...post,
        liked: likes.some((id) => id.equals(req.user._id)),
        likeCount: likes.length,
      })),
    });
  }),
);
router.post(
  "/community",
  validate(postText(1800)),
  a(async (req, res) => {
    await CommunityPost.create({ author: req.user._id, body: req.body.body });
    res.sendStatus(201);
  }),
);
router.put(
  "/community/:id/like",
  validate(z.strictObject({ liked: z.boolean() })),
  a(async (req, res) => {
    const result = await CommunityPost.updateOne(
      { _id: req.params.id, hidden:{$ne:true} },
      req.body.liked
        ? { $addToSet: { likes: req.user._id } }
        : { $pull: { likes: req.user._id } },
    );
    assert(result.matchedCount, 404, "Post unavailable.");
    res.sendStatus(204);
  }),
);
router.post(
  "/community/:id/comments",
  validate(postText(500)),
  a(async (req, res) => {
    const result = await CommunityPost.updateOne(
      { _id: req.params.id, hidden:{$ne:true}, "comments.199": { $exists: false } },
      { $push: { comments: { author: req.user._id, body: req.body.body } } },
    );
    assert(
      result.matchedCount,
      409,
      "Post unavailable or comment limit reached.",
    );
    res.sendStatus(201);
  }),
);
router.get(
  "/videos",
  a(async (req, res) => {
    const profile = await GuidanceProfile.findOne({ student: req.user._id })
      .select("interests")
      .lean();
    const groups = await Promise.all(
      (profile?.interests || []).map(async (id) => [id, await videosFor(id)]),
    );
    res.json({ groups: Object.fromEntries(groups) });
  }),
);
router.use("/tutor", tutorRouter);
export default router;
