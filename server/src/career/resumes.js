import { Router } from "express";
import mongoose from "mongoose";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { analyzeResume } from "../../../shared/resume-analysis.js";
import {
  blankContent,
  defaultLayout,
  parseText,
  resumeSchema,
  visibleText,
  readiness,
} from "../../../shared/resume.js";
import {
  Resume,
  ResumeVersion,
  Preferences,
  CareerTask,
  ProfileAudit,
  Vector,
  JobMatch,
  ResumeAnalysis,
} from "./models.js";
import { GuidanceProfile } from "../models/Guidance.js";
import { Entry } from "../workspace/models.js";
import { validate, validateIds } from "../middleware/validate.js";
import { assert, asyncHandler as a, ApiError } from "../utils/errors.js";
export const digest = (v) =>
  createHash("sha256")
    .update(typeof v === "string" || Buffer.isBuffer(v) ? v : JSON.stringify(v))
    .digest("hex");
export const objectId = z.string().regex(/^[a-f\d]{24}$/i);
export const revision = z.number().int().min(1);
export const literalSearch = (value) =>
  value.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
export function parseQuery(schema, req) {
  const result = schema.safeParse(req.query);
  if (!result.success)
    throw new ApiError(
      400,
      "Invalid filters.",
      result.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      })),
    );
  return result.data;
}
export const transaction = (fn) => mongoose.connection.transaction(fn);
export async function owned(owner, id, session = null) {
  const item = await Resume.findOne({ _id: id, owner }).session(session).lean();
  assert(item, 404, "Resume unavailable.");
  return item;
}
export async function versionOf(owner, id, rev, session = null) {
  const v = await ResumeVersion.findOne({ owner, resume: id, revision: rev })
    .session(session)
    .lean();
  assert(v, 404, "Resume revision unavailable.");
  return v;
}
const fields = ({ title, layout, content }) => ({ title, layout, content });
async function snapshot(doc, session, mutationId) {
  await ResumeVersion.create(
    [
      {
        ...fields(doc),
        owner: doc.owner,
        resume: doc._id,
        revision: doc.revision,
        contentHash: digest(fields(doc)),
        mutationId,
      },
    ],
    { session },
  );
}
// Serialize primary selection, migration and deletion on the same per-owner record.
export async function preferences(owner, session) {
  return Preferences.findOneAndUpdate(
    { owner },
    { $inc: { serial: 1 } },
    { upsert: true, new: true, session },
  );
}
async function insert(owner, form, session, id) {
  const pref = await preferences(owner, session);
  const [doc] = await Resume.create(
    [{ ...form, ...(id ? { _id: id } : {}), owner, revision: 1 }],
    { session },
  );
  await snapshot(doc, session);
  if (!pref.primary) {
    pref.primary = doc._id;
    await pref.save({ session });
    await mirrorPrimary(owner, doc, session);
  }
  return doc;
}
function legacyFields(r) {
  return {
    title: r.title,
    template: r.layout.template === "Compact Technical" ? "Compact" : "Classic",
    text:
      r.legacyText ??
      [visibleText(r.content), r.content.unassigned].filter(Boolean).join("\n"),
  };
}
async function mirrorPrimary(owner, doc, session) {
  if (!doc) {
    await Entry.deleteOne({ student: owner, kind: "resume" }, { session });
    return;
  }
  const data = legacyFields(doc);
  await Entry.updateOne(
    { student: owner, kind: "resume" },
    {
      $set: {
        data,
        mirrorHash: digest(data),
        mirrorResume: doc._id,
        mirrorRevision: doc.revision,
      },
    },
    { upsert: true, session },
  );
}
export async function migrateLegacy(owner) {
  const peek = await Entry.findOne({ student: owner, kind: "resume" }).lean();
  if (!peek || peek.mirrorHash === digest(peek.data)) return;
  await transaction(async (session) => {
    const pref = await preferences(owner, session);
    const old = await Entry.findOne({ student: owner, kind: "resume" })
      .session(session)
      .lean();
    if (!old || old.mirrorHash === digest(old.data)) return;
    const layout = defaultLayout();
    if (old.data.template === "Compact") layout.template = "Compact Technical";
    const form = {
      title: old.data.title,
      layout,
      content: parseText(old.data.text),
      legacyText: old.data.text,
    };
    if (
      pref.primary &&
      old.mirrorResume &&
      String(pref.primary) === String(old.mirrorResume)
    ) {
      await saveVersion(
        owner,
        pref.primary,
        old.mirrorRevision,
        form,
        randomUUID(),
        session,
      );
    } else await insert(owner, form, session, old._id);
  });
}
export async function saveVersion(
  owner,
  id,
  expected,
  form,
  mutationId,
  session,
) {
  const same = await ResumeVersion.findOne({ owner, resume: id, mutationId })
    .session(session)
    .lean();
  if (same) {
    assert(
      same.contentHash === digest(fields(form)) &&
        same.revision === expected + 1,
      409,
      "This save identifier was used for a different edit.",
    );
    return { ...fields(same), _id: id, revision: same.revision };
  }
  const legacy =
    form.legacyText !== undefined
      ? { $set: { ...fields(form), legacyText: form.legacyText } }
      : { $set: fields(form), $unset: { legacyText: 1 } };
  const doc = await Resume.findOneAndUpdate(
    { _id: id, owner, revision: expected },
    { ...legacy, $inc: { revision: 1 } },
    { session, new: true },
  );
  if (!doc) {
    await owned(owner, id, session);
    const error = new ApiError(
      409,
      "A newer revision was saved. Compare your draft with the saved version.",
    );
    error.apiCode = "VERSION_CONFLICT";
    throw error;
  }
  await snapshot(doc, session, mutationId);
  if (await Preferences.exists({ owner, primary: id }).session(session))
    await mirrorPrimary(owner, doc, session);
  return doc;
}
export const resumeRoutes = Router();
resumeRoutes.param("id", (req, res, next) => validateIds(req, res, next));
resumeRoutes.get(
  "/resumes",
  a(async (req, res) => {
    const { q, after, limit } = parseQuery(
      z.object({
        q: z.string().max(100).default(""),
        after: objectId.optional(),
        limit: z.coerce.number().int().min(1).max(100).default(30),
      }),
      req,
    );
    const owner = req.user._id;
    await migrateLegacy(owner);
    const query = {
      owner,
      ...(q ? { title: new RegExp(literalSearch(q), "i") } : {}),
      ...(after ? { _id: { $lt: after } } : {}),
    };
    const [rows, pref] = await Promise.all([
      Resume.find(query)
        .select("title revision layout.template updatedAt content")
        .sort({ _id: -1 })
        .limit(limit + 1)
        .lean(),
      Preferences.findOne({ owner }).lean(),
    ]);
    res.json({
      items: rows.slice(0, limit).map(({ content, ...row }) => ({
        ...row,
        score: analyzeResume(content).score,
      })),
      next: rows.length > limit ? rows[limit - 1]._id : null,
      primary: pref?.primary || null,
    });
  }),
);
const createSchema = resumeSchema.partial().extend({
  sourceId: objectId.optional(),
  sourceRevision: revision.optional(),
  taskId: objectId.optional(),
});
resumeRoutes.post(
  "/resumes",
  validate(createSchema),
  a(async (req, res) => {
    const owner = req.user._id,
      b = req.body;
    await migrateLegacy(owner);
    const result = await transaction(async (session) => {
      const source = b.sourceId
        ? b.sourceRevision
          ? await versionOf(owner, b.sourceId, b.sourceRevision, session)
          : await owned(owner, b.sourceId, session)
        : null;
      const task =
        b.taskId &&
        (await CareerTask.findOne({
          owner,
          _id: b.taskId,
          kind: { $in: ["import", "analysis"] },
          status: "completed",
          expiresAt: { $gt: new Date() },
        })
          .session(session)
          .lean());
      // An expired task must not prevent saving a draft still open in the browser.
      if (task?.resume) return owned(owner, task.resume, session);
      const doc = await insert(
        owner,
        {
          title:
            b.title ||
            (source
              ? source.title.slice(0, 153) + " (copy)"
              : "Untitled resume"),
          content: b.content || source?.content || blankContent(),
          layout: b.layout || source?.layout || defaultLayout(),
          ...(task?.result?.gemini &&
          b.content &&
          digest(task.result.document.content) === digest(b.content)
            ? { gemini: { ...task.result.gemini, hash: digest(b.content) } }
            : {}),
        },
        session,
      );
      if (task) {
        await CareerTask.updateOne(
          { _id: task._id, owner },
          {
            $set: {
              resume: doc._id,
              revision: 1,
              result: {
                title: doc.title,
                analysis: { score: analyzeResume(doc.content).score },
              },
            },
          },
          { session },
        );
      }
      return doc;
    });
    res.status(201).json({ resume: result });
  }),
);
resumeRoutes.get(
  "/resumes/:id",
  a(async (req, res) => {
    const row = await Resume.findOne({ owner: req.user._id, _id: req.params.id })
      .select("+gemini")
      .lean();
    assert(row, 404, "Resume unavailable.");
    const { gemini, ...doc } = row;
    const role =
      (
        await GuidanceProfile.findOne({ student: req.user._id })
          .select("targetRole")
          .lean()
      )?.targetRole || "";
    const key = {
      owner: req.user._id,
      resume: doc._id,
      revision: doc.revision,
      rubric: "readiness-1",
      role,
    };
    const cached = await ResumeAnalysis.findOne(key).lean();
    const analysis = cached?.result || readiness(doc.content, role);
    if (!cached)
      await transaction(async (session) => {
        await preferences(req.user._id, session);
        await owned(req.user._id, doc._id, session);
        await ResumeAnalysis.updateOne(
          key,
          { $setOnInsert: { ...key, result: analysis } },
          { upsert: true, session },
        );
      });
    res.set("Cache-Control", "no-store").json({
      resume: doc,
      analysis,
      ...(gemini?.hash === digest(doc.content) && { gemini }),
    });
  }),
);
resumeRoutes.patch(
  "/resumes/:id",
  validate(
    resumeSchema
      .partial()
      .extend({ expectedRevision: revision, mutationId: z.uuid() }),
  ),
  a(async (req, res) => {
    const { expectedRevision, mutationId, ...patch } = req.body;
    const doc = await transaction(async (session) => {
      const base = await ResumeVersion.findOne({
        owner: req.user._id,
        resume: req.params.id,
        revision: expectedRevision,
      })
        .session(session)
        .lean();
      if (!base) {
        await owned(req.user._id, req.params.id, session);
        const e = new ApiError(
          409,
          "Reopen the latest revision before saving.",
        );
        e.apiCode = "VERSION_CONFLICT";
        throw e;
      }
      return saveVersion(
        req.user._id,
        req.params.id,
        expectedRevision,
        { ...fields(base), ...patch },
        mutationId,
        session,
      );
    });
    res.json({ resume: doc });
  }),
);
resumeRoutes.put(
  "/preferences/primary-resume",
  validate(z.strictObject({ resumeId: objectId })),
  a(async (req, res) => {
    await transaction(async (session) => {
      const pref = await preferences(req.user._id, session);
      const doc = await owned(req.user._id, req.body.resumeId, session);
      pref.primary = req.body.resumeId;
      await pref.save({ session });
      await mirrorPrimary(req.user._id, doc, session);
    });
    res.sendStatus(204);
  }),
);
resumeRoutes.delete(
  "/resumes/:id",
  a(async (req, res) => {
    const owner = req.user._id,
      id = req.params.id;
    await transaction(async (session) => {
      const pref = await preferences(owner, session);
      const row = await Resume.findOneAndDelete(
        { _id: id, owner },
        { session },
      );
      assert(row, 404, "Resume unavailable.");
      const audits = await ProfileAudit.find({ owner, resume: id })
        .distinct("_id")
        .session(session);
      await Entry.deleteMany(
        {
          student: owner,
          kind: "career-chat",
          $or: [
            { "data.resumeId": id },
            { "data.auditId": { $in: audits.map(String) } },
          ],
        },
        { session },
      );
      for (const model of [
        ResumeVersion,
        CareerTask,
        ProfileAudit,
        JobMatch,
        ResumeAnalysis,
      ])
        await model.deleteMany({ owner, resume: id }, { session });
      await Vector.deleteMany(
        { owner, key: new RegExp("^resume/" + id + "/") },
        { session },
      );
      if (String(pref.primary) === id) {
        const replacement = await Resume.findOne({ owner })
          .sort({ _id: -1 })
          .session(session);
        pref.primary = replacement?._id || null;
        await pref.save({ session });
        await mirrorPrimary(owner, replacement, session);
      }
    });
    res.sendStatus(204);
  }),
);
export async function legacyRead(req, res) {
  const owner = req.user._id;
  await migrateLegacy(owner);
  const p = await Preferences.findOne({ owner }).lean();
  const r =
    p?.primary && (await Resume.findOne({ _id: p.primary, owner }).lean());
  res.json({ items: r ? [{ _id: r._id, data: legacyFields(r) }] : [] });
}
export async function legacyWrite(req, res) {
  const owner = req.user._id;
  await migrateLegacy(owner);
  const result = await transaction(async (session) => {
    const pref = await preferences(owner, session);
    const form = {
      title: req.body.title,
      content: parseText(req.body.text),
      layout: defaultLayout(),
    };
    if (req.body.template === "Compact")
      form.layout.template = "Compact Technical";
    if (!pref.primary)
      return insert(owner, { ...form, legacyText: req.body.text }, session);
    const prev = await owned(owner, pref.primary, session);
    return saveVersion(
      owner,
      prev._id,
      prev.revision,
      { ...form, legacyText: req.body.text },
      randomUUID(),
      session,
    );
  });
  res.json({ item: { _id: result._id, data: req.body } });
}
