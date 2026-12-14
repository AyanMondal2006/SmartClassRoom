import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CommunityPost } from "../workspace/models.js";
import { Report, CareerTask } from "./models.js";
import { Notification } from "../models/Notification.js";
import { asyncHandler as a, assert } from "../utils/errors.js";
import { validate, validateIds } from "../middleware/validate.js";
import { roles } from "../middleware/auth.js";
import {
  objectId,
  revision,
  versionOf,
  literalSearch,
  parseQuery,
  transaction,
  preferences,
} from "./resumes.js";
import { evidence } from "../../../shared/resume.js";
import { hasSkill, keywords } from "./matching.js";
export const categories = [
  "Interview Experiences",
  "Resume Reviews",
  "Referrals",
  "Off-Campus Openings",
  "DSA & Prep",
  "Career Advice",
];
const visible = { hidden: { $ne: true } };
export const communityRoutes = Router();
for (const param of ["id", "commentId"])
  communityRoutes.param(param, (req, res, next) => validateIds(req, res, next));
const privileged = (u, id) =>
  u.role === "admin" || String(u._id) === String(id);
const found = (result) => assert(result, 404, "Post or comment unavailable.");
export function redactSnapshot(content, ids) {
  const personal = content.personal,
    rows = evidence(content);
  const identifiers = [
    personal.name,
    ...personal.name.split(/\s+/).filter((n) => n.length >= 2),
    personal.email,
    personal.phone,
    personal.location,
    ...content.sections.flatMap((s) =>
      s.entries.flatMap((e) => [e.organization, e.location]),
    ),
  ]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const redact = (text) => {
    let s = text.replace(
      /(?:https?:\/\/|www\.)\S+|\b[\w.-]+\.(?:com|org|net|io|edu|in|dev)\b\S*|[\w.+-]+@[\w.-]+\.\w+|(?:\+?\d[\s().-]*){7,}\d|@[a-z\d_-]+/gi,
      "[removed]",
    );
    for (const term of identifiers)
      s = s.replace(new RegExp(literalSearch(term), "gi"), "[removed]");
    return s;
  };
  const skills = keywords.filter((k) => rows.some((r) => hasSkill(r.text, k)));
  const selected = rows.filter(
    (r) =>
      ids.includes(r.id) &&
      !content.sections.some((s) => s.entries.some((e) => e.id === r.id)),
  );
  return [
    skills.length ? "Skills\n" + skills.join(", ") : "",
    ...selected.map((r) => redact(r.text)),
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 12000);
}
communityRoutes.post(
  "/snapshots",
  roles("student"),
  validate(
    z.strictObject({
      resumeId: objectId,
      revision,
      bulletIds: z.array(z.string().max(64)).max(25).default([]),
    }),
  ),
  a(async (req, res) => {
    const b = req.body,
      owner = req.user._id;
    const result = await transaction(async (session) => {
      await preferences(owner, session);
      const v = await versionOf(owner, b.resumeId, b.revision, session),
        text = redactSnapshot(v.content, b.bulletIds);
      assert(
        text,
        422,
        "Choose visible project bullets or add supported skills to the resume.",
      );
      const [t] = await CareerTask.create(
        [
          {
            owner,
            kind: "snapshot",
            key: randomUUID(),
            fingerprint: v.contentHash,
            resume: v.resume,
            revision: v.revision,
            status: "completed",
            result: { text },
            expiresAt: new Date(Date.now() + 86400000),
          },
        ],
        { session },
      );
      return { snapshotId: t._id, text };
    });
    res.status(201).json(result);
  }),
);
const postFields = {
  title: z.string().trim().min(1).max(160),
  category: z.enum(categories),
  body: z.string().trim().min(1).max(1800),
};
communityRoutes.post(
  "/posts",
  validate(z.strictObject({ ...postFields, snapshotId: objectId.optional() })),
  a(async (req, res) => {
    const { snapshotId, ...fields } = req.body;
    const post = await transaction(async (session) => {
      let snapshot;
      if (snapshotId) {
        const t = await CareerTask.findOneAndDelete(
          {
            _id: snapshotId,
            owner: req.user._id,
            kind: "snapshot",
            expiresAt: { $gt: new Date() },
          },
          { session },
        );
        assert(t, 404, "Preview expired. Create a new preview.");
        snapshot = t.result.text;
      }
      const [p] = await CommunityPost.create(
        [{ ...fields, author: req.user._id, snapshot }],
        { session },
      );
      return p;
    });
    res.status(201).json({ id: post._id });
  }),
);
const shape = (p, u) => ({
  _id: p._id,
  author: p.author,
  title: p.title || "Campus discussion",
  category: p.category || "Career Advice",
  body: p.body,
  createdAt: p.createdAt,
  voteCount: p.likes?.length || 0,
  voted: p.likes?.some((id) => String(id) === String(u._id)),
  bookmarked: p.bookmarks?.some((id) => String(id) === String(u._id)),
  commentCount: p.comments?.length || 0,
  editable: privileged(u, p.author?._id),
  snapshot: p.snapshot || null,
});
communityRoutes.get(
  "/posts",
  a(async (req, res) => {
    const f = parseQuery(
      z.object({
        q: z.string().max(100).default(""),
        category: z.enum(categories).optional(),
        sort: z
          .enum(["Latest", "Top voted", "Trending", "Bookmarked"])
          .default("Latest"),
        after: z.string().max(180).optional(),
      }),
      req,
    );
    const query = { ...visible };
    if (f.q)
      query.$or = ["title", "body"].map((k) => ({
        [k]: new RegExp(literalSearch(f.q), "i"),
      }));
    if (f.category) query.category = f.category;
    if (f.sort === "Bookmarked") query.bookmarks = req.user._id;
    let cursor,
      asOf = Date.now();
    if (f.after) {
      try {
        cursor = JSON.parse(Buffer.from(f.after, "base64url").toString());
      } catch {}
      assert(
        Array.isArray(cursor) &&
          Number.isFinite(cursor[0]) &&
          objectId.safeParse(cursor[1]).success &&
          Number.isSafeInteger(cursor[2]),
        400,
        "Invalid page cursor.",
      );
      asOf = cursor[2];
    }
    query.createdAt = { $lte: new Date(asOf) };
    let score = { $toDouble: "$createdAt" };
    const votes = { $size: { $ifNull: ["$likes", []] } };
    if (f.sort === "Top voted") score = votes;
    if (f.sort === "Trending")
      score = {
        $divide: [
          {
            $add: [
              votes,
              {
                $size: {
                  $setUnion: [{ $ifNull: ["$comments.author", []] }, []],
                },
              },
            ],
          },
          {
            $add: [
              1,
              {
                $divide: [
                  { $subtract: [new Date(asOf), "$createdAt"] },
                  86400000,
                ],
              },
            ],
          },
        ],
      };
    const stages = [{ $match: query }, { $addFields: { rank: score } }];
    if (cursor)
      stages.push({
        $match: {
          $or: [
            { rank: { $lt: cursor[0] } },
            {
              rank: cursor[0],
              _id: {
                $lt: CommunityPost.db.base.Types.ObjectId.createFromHexString(
                  cursor[1],
                ),
              },
            },
          ],
        },
      });
    stages.push(
      { $sort: { rank: -1, _id: -1 } },
      { $limit: 21 },
      { $project: { "comments.body": 0 } },
    );
    const posts = await CommunityPost.aggregate(stages);
    await CommunityPost.populate(posts, {
      path: "author",
      select: "name role",
    });
    const last = posts[19];
    res.json({
      items: posts.slice(0, 20).map((p) => shape(p, req.user)),
      next:
        posts.length > 20
          ? Buffer.from(JSON.stringify([last.rank, last._id, asOf])).toString(
              "base64url",
            )
          : null,
    });
  }),
);
communityRoutes.get(
  "/posts/:id",
  a(async (req, res) => {
    const { offset } = parseQuery(
      z.object({ offset: z.coerce.number().int().min(0).max(200).default(0) }),
      req,
    );
    const p = await CommunityPost.findOne({ _id: req.params.id, ...visible })
      .populate("author comments.author", "name role")
      .lean();
    found(p);
    res.json({
      post: shape(p, req.user),
      comments: p.comments
        .slice(offset, offset + 30)
        .map((c) => ({ ...c, editable: privileged(req.user, c.author?._id) })),
      next: offset + 30 < p.comments.length ? offset + 30 : null,
    });
  }),
);
communityRoutes.patch(
  "/posts/:id",
  validate(z.strictObject(postFields)),
  a(async (req, res) => {
    const p = await CommunityPost.updateOne(
      { _id: req.params.id, author: req.user._id, ...visible },
      { $set: req.body },
    );
    found(p.matchedCount);
    res.sendStatus(204);
  }),
);
communityRoutes.delete(
  "/posts/:id",
  a(async (req, res) => {
    const p = await CommunityPost.findOneAndDelete({
      _id: req.params.id,
      ...(req.user.role === "admin" ? {} : { author: req.user._id }),
    });
    found(p);
    res.sendStatus(204);
  }),
);
for (const [path, field] of [
  ["vote", "likes"],
  ["bookmark", "bookmarks"],
])
  for (const method of ["put", "delete"]) {
    communityRoutes[method](
      "/posts/:id/" + path,
      a(async (req, res) => {
        const r = await CommunityPost.updateOne(
          { _id: req.params.id, ...visible },
          {
            [method === "put" ? "$addToSet" : "$pull"]: {
              [field]: req.user._id,
            },
          },
        );
        found(r.matchedCount);
        res.sendStatus(204);
      }),
    );
  }
const body = z.string().trim().min(1).max(500);
communityRoutes.post(
  "/posts/:id/comments",
  validate(z.strictObject({ body, parent: objectId.optional() })),
  a(async (req, res) => {
    const id = req.params.id;
    await transaction(async (session) => {
      const p = await CommunityPost.findOne({ _id: id, ...visible }).session(
        session,
      );
      found(p);
      const parent = req.body.parent ? p.comments.id(req.body.parent) : null;
      if (req.body.parent)
        assert(
          parent && !parent.removed && (parent.depth || 1) < 3,
          422,
          "Choose a reply in this thread with fewer than three levels.",
        );
      assert(p.comments.length < 200, 409, "Thread reply limit reached.");
      p.comments.push({
        author: req.user._id,
        body: req.body.body,
        parent: parent?._id,
        depth: (parent ? parent.depth || 1 : 0) + 1,
      });
      await p.save({ session });
      const recipient = parent?.author || p.author;
      if (String(recipient) !== String(req.user._id))
        await Notification.create(
          [
            {
              user: recipient,
              careerKey: "reply/" + p.comments.at(-1)._id,
              title: "New reply to your discussion",
              body: (p.title || "Campus discussion").slice(0, 160),
              link: "/dashboard/community?post=" + id,
            },
          ],
          { session },
        );
    });
    res.sendStatus(201);
  }),
);
for (const method of ["patch", "delete"])
  communityRoutes[method](
    "/posts/:id/comments/:commentId",
    ...(method === "patch" ? [validate(z.strictObject({ body }))] : []),
    a(async (req, res) => {
      const match = {
        _id: req.params.commentId,
        removed: { $ne: true },
        ...(req.user.role === "admin" ? {} : { author: req.user._id }),
      };
      const r = await CommunityPost.updateOne(
        { _id: req.params.id, ...visible, comments: { $elemMatch: match } },
        {
          $set:
            method === "patch"
              ? { "comments.$.body": req.body.body }
              : { "comments.$.body": "[Removed]", "comments.$.removed": true },
        },
      );
      found(r.matchedCount);
      res.sendStatus(204);
    }),
  );
communityRoutes.post(
  "/posts/:id/reports",
  validate(z.strictObject({ reason: body, commentId: objectId.optional() })),
  a(async (req, res) => {
    const p = await CommunityPost.findOne({ _id: req.params.id, ...visible });
    found(p && (!req.body.commentId || p.comments.id(req.body.commentId)));
    await Report.updateOne(
      {
        reporter: req.user._id,
        post: p._id,
        target: req.body.commentId || "post",
      },
      { $setOnInsert: { reason: req.body.reason, outcome: "Open" } },
      { upsert: true },
    );
    res.sendStatus(201);
  }),
);
communityRoutes.get(
  "/reports",
  roles("admin"),
  a(async (req, res) =>
    res.json({
      items: await Report.find({ outcome: "Open" })
        .sort({ _id: 1 })
        .limit(60)
        .lean(),
    }),
  ),
);
communityRoutes.put(
  "/reports/:id",
  roles("admin"),
  validate(z.strictObject({ outcome: z.enum(["Dismissed", "Removed"]) })),
  a(async (req, res) => {
    await transaction(async (session) => {
      const r = await Report.findOneAndUpdate(
        { _id: req.params.id, outcome: "Open" },
        { $set: { outcome: req.body.outcome, moderator: req.user._id } },
        { session },
      );
      found(r);
      if (req.body.outcome === "Removed") {
        if (r.target === "post")
          await CommunityPost.updateOne(
            { _id: r.post },
            { $set: { hidden: true }, $unset: { snapshot: 1 } },
            { session },
          );
        else
          await CommunityPost.updateOne(
            { _id: r.post, "comments._id": r.target },
            {
              $set: {
                "comments.$.removed": true,
                "comments.$.body": "[Removed]",
              },
            },
            { session },
          );
      }
    });
    res.sendStatus(204);
  }),
);
