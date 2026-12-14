import { Router } from "express";
import rateLimit from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CareerTask } from "./models.js";
import { User } from "../models/User.js";
import {
  documentUpload,
  uploadInfo,
  extractDocument,
  exportPdf,
} from "./documents.js";
import { objectId, versionOf, revision, digest } from "./resumes.js";
import { asyncHandler as a, assert, ApiError } from "../utils/errors.js";
import { validate } from "../middleware/validate.js";
import { parseText, readiness } from "../../../shared/resume.js";
import { analyzeResume } from "../../../shared/resume-analysis.js";
import { classifyImport } from "./assistant.js";
const day = 86400000;
export const taskRoutes = Router(),
  guestRoutes = Router();
const future = () => ({ $gt: new Date() });
let checksRunning = 0;
// Only authenticated requests that ask for history retain extracted text.
function checkDocument(includeDocument) {
  return a(async (req, res) => {
    assert(checksRunning < 2, 429, "The checker is busy. Try again shortly.");
    checksRunning++;
    const remember = includeDocument && req.body?.history === "true";
    const title =
      req.file?.originalname
        ?.replace(/\.[^.]+$/, "")
        .trim()
        .slice(0, 160) || "Pasted resume";
    async function record(result, error) {
      if (!remember || res.destroyed) return;
      const task = await CareerTask.create({
        owner: req.user._id,
        kind: "analysis",
        key: randomUUID(),
        fingerprint: digest(result?.document.source || title),
        status: error ? "failed" : "completed",
        result: { title, ...result },
        error,
        expiresAt: new Date(Date.now() + day),
      });
      return task._id;
    }
    try {
      let document;
      if (req.file) {
        const { bytes, ext } = uploadInfo(req.file);
        document = await extractDocument(bytes, ext);
      } else {
        const text = z
          .string()
          .trim()
          .min(6)
          .max(32000)
          .safeParse(req.body?.text);
        assert(
          text.success,
          422,
          "Upload a document or paste 6–32,000 characters.",
        );
        document = { content: parseText(text.data), source: text.data };
      }
      if (!includeDocument)
        return res.json({ analysis: readiness(document.content) });
      const report = { document, analysis: analyzeResume(document.content) };
      // A history write is optional. A storage outage should not discard a
      // successful parse or turn a useful validation error into a 500.
      const taskId = await record(report).catch((error) => {
        console.warn("Resume history unavailable", error.name, error.code);
        return null;
      });
      res.set("Cache-Control", "no-store").json({ ...report, title, taskId });
    } catch (err) {
      if (err instanceof ApiError && err.status === 422)
        await record(null, err.message).catch((error) => {
          console.warn("Failed to record resume error", error.name, error.code);
        });
      throw err;
    } finally {
      checksRunning--;
    }
  });
}
guestRoutes.post(
  "/resume-check",
  rateLimit({ limit: 8, windowMs: 600000 }),
  documentUpload,
  checkDocument(false),
);
taskRoutes.post(
  "/resume-analysis",
  rateLimit({
    limit: 20,
    windowMs: 600000,
    keyGenerator: (req) => String(req.user._id),
  }),
  documentUpload,
  checkDocument(true),
);
let dispatch, poll;
async function submit(req, res, kind, fields, fingerprint) {
  const key = req.get("Idempotency-Key") || req.body?.requestId || randomUUID();
  assert(
    typeof key === "string" && /^[\w-]{1,90}$/.test(key),
    400,
    "Invalid task identifier.",
  );
  const owner = req.user._id;
  const data = {
    owner,
    key,
    kind,
    fingerprint,
    ...fields,
    status: "queued",
    expiresAt: new Date(Date.now() + day),
    nextAt: new Date(),
  };
  let task;
  try {
    task = await CareerTask.findOneAndUpdate(
      { owner, key },
      { $setOnInsert: data },
      { upsert: true, new: true },
    );
  } catch (e) {
    if (e.code !== 11000) throw e;
    task = await CareerTask.findOne({ owner, key });
  }
  assert(
    task.fingerprint === fingerprint && task.kind === kind,
    409,
    "This request key belongs to different input.",
  );
  assert(
    task.expiresAt > new Date(),
    410,
    "The task expired. Start a new request.",
  );
  if (dispatch) void dispatch(String(task._id)).catch(() => {});
  else if (poll) void poll();
  res.status(202).json({ taskId: task._id, status: task.status });
}
taskRoutes.post(
  "/resume-imports",
  documentUpload,
  a(async (req, res) => {
    const { bytes, ext } = uploadInfo(req.file);
    const useAi = req.body?.useAi === "true";
    await submit(
      req,
      res,
      "import",
      { bytes, payload: { ext, useAi } },
      digest([ext, useAi, digest(bytes)]),
    );
  }),
);
taskRoutes.post(
  "/resumes/:id/exports",
  validate(z.strictObject({ revision })),
  a(async (req, res) => {
    assert(
      objectId.safeParse(req.params.id).success,
      400,
      "Invalid resume identifier.",
    );
    await versionOf(req.user._id, req.params.id, req.body.revision);
    await submit(
      req,
      res,
      "export",
      { resume: req.params.id, revision: req.body.revision },
      digest([req.params.id, req.body.revision]),
    );
  }),
);
taskRoutes.get(
  "/tasks/:id",
  a(async (req, res) => {
    assert(
      objectId.safeParse(req.params.id).success,
      400,
      "Invalid task identifier.",
    );
    const task = await CareerTask.findOne({
      _id: req.params.id,
      owner: req.user._id,
      kind: { $in: ["import", "export", "analysis"] },
      expiresAt: future(),
    })
      .select("status kind result error resume revision expiresAt")
      .lean();
    assert(task, 404, "Task unavailable or expired.");
    res.set("Cache-Control", "no-store").json(task);
  }),
);
taskRoutes.get(
  "/tasks",
  a(async (req, res) => {
    const items = await CareerTask.find({
      owner: req.user._id,
      kind: { $in: ["import", "export", "analysis"] },
      expiresAt: future(),
    })
      .select(
        "kind status error resume revision expiresAt createdAt result.title result.analysis.score result.gemini.model",
      )
      .sort({ _id: -1 })
      .limit(30)
      .lean();
    res.set("Cache-Control", "no-store").json({ items });
  }),
);
taskRoutes.delete(
  "/tasks/:id",
  a(async (req, res) => {
    assert(
      objectId.safeParse(req.params.id).success,
      400,
      "Invalid task identifier.",
    );
    await CareerTask.deleteOne({
      _id: req.params.id,
      owner: req.user._id,
      kind: { $in: ["import", "export", "analysis"] },
    });
    res.sendStatus(204);
  }),
);
taskRoutes.get(
  "/tasks/:id/download",
  a(async (req, res) => {
    assert(
      objectId.safeParse(req.params.id).success,
      400,
      "Invalid task identifier.",
    );
    const t = await CareerTask.findOne({
      _id: req.params.id,
      owner: req.user._id,
      status: "completed",
      kind: "export",
      expiresAt: future(),
    }).select("+bytes");
    assert(t, 404, "Download unavailable or expired. Request a fresh export.");
    await versionOf(req.user._id, t.resume, t.revision);
    res.attachment("resume-r" + t.revision + ".pdf").send(t.bytes);
  }),
);
const claimable = () => ({
  kind: { $in: ["import", "export"] },
  expiresAt: future(),
  $or: [
    { status: "queued", nextAt: { $lte: new Date() } },
    { status: "running", leaseUntil: { $lte: new Date() } },
  ],
});
export async function processTask(id) {
  const lease = randomUUID();
  const t = await CareerTask.findOneAndUpdate(
    { ...claimable(), ...(id ? { _id: id } : {}) },
    {
      $set: {
        status: "running",
        lease,
        leaseUntil: new Date(Date.now() + 90000),
      },
      $inc: { attempts: 1 },
    },
    { new: true, sort: { createdAt: 1 } },
  ).select("+bytes");
  if (!t) return false;
  const filter = { _id: t._id, lease, expiresAt: future() };
  let stage = "account";
  try {
    assert(
      await User.exists({ _id: t.owner, active: true }),
      404,
      "Account unavailable.",
    );
    let result, bytes;
    if (t.kind === "import") {
      stage = "read";
      assert(
        t.bytes?.length && t.payload?.ext,
        422,
        "Import data is missing. Upload the original file again.",
      );
      result = await extractDocument(t.bytes, t.payload.ext);
      if (t.payload.useAi)
        try {
          Object.assign(result, await classifyImport(t.owner, result.content));
        } catch {
          result.classification =
            "AI classification was unavailable. All extracted text is available for manual review.";
        }
    } else {
      stage = "export";
      const doc = await versionOf(t.owner, t.resume, t.revision);
      bytes = await exportPdf(doc);
      result = { revision: t.revision, title: doc.title };
    }
    stage = "save";
    assert(
      await User.exists({ _id: t.owner, active: true }),
      404,
      "Account unavailable.",
    );
    await CareerTask.updateOne(filter, {
      $set: { status: "completed", result, ...(bytes ? { bytes } : {}) },
      $unset: {
        lease: 1,
        leaseUntil: 1,
        error: 1,
        payload: 1,
        ...(bytes ? {} : { bytes: 1 }),
      },
    });
  } catch (e) {
    if (!(e instanceof ApiError))
      console.warn("Document task failed", {
        kind: t.kind,
        stage,
        attempt: t.attempts,
        type: e.name,
        code: e.code,
      });
    const retry = t.attempts < 3 && (!e.status || e.status >= 500);
    await CareerTask.updateOne(filter, {
      $set: {
        status: retry ? "queued" : "failed",
        error:
          e instanceof ApiError
            ? e.message
            : {
                read: "Could not read the stored file. Try Upload & analyze or paste the resume text.",
                save: "Could not save the processed document. Retry after the database reconnects.",
                account: "Could not verify the account. Please retry.",
                export:
                  "Could not generate the PDF. Retry the export or check the server’s Chrome installation.",
              }[stage],
        nextAt: new Date(Date.now() + 2000 * t.attempts ** 2),
      },
      $unset: { lease: 1, ...(retry ? {} : { bytes: 1, payload: 1 }) },
    });
  }
  return true;
}
export async function startDocumentWorker() {
  let busy = false,
    stopped = false,
    queue,
    worker;
  let finished = Promise.resolve(),
    settle;
  if (process.env.REDIS_URL) {
    const { Queue, Worker } = await import("bullmq");
    const u = new URL(process.env.REDIS_URL);
    const connection = {
      host: u.hostname,
      port: Number(u.port || 6379),
      username: decodeURIComponent(u.username) || undefined,
      password: decodeURIComponent(u.password) || undefined,
      db: Number(u.pathname.slice(1) || 0),
      ...(u.protocol === "rediss:" ? { tls: {} } : {}),
    };
    queue = new Queue("career-documents", { connection });
    dispatch = (id) =>
      queue.add(
        "document",
        { id },
        { jobId: id, removeOnComplete: true, removeOnFail: true },
      );
    worker = new Worker("career-documents", (job) => processTask(job.data.id), {
      connection,
      concurrency: 2,
    });
    for (const client of [queue, worker]) client.on("error", () => {});
  }
  async function tick() {
    if (stopped || busy) return;
    busy = true;
    finished = new Promise((resolve) => {
      settle = resolve;
    });
    try {
      if (queue) {
        for (const t of await CareerTask.find(claimable())
          .select("_id")
          .limit(32)
          .lean())
          await dispatch(String(t._id));
      } else {
        for (let i = 0; i < 8 && !stopped; i++)
          if (!(await processTask())) break;
      }
    } catch {
      console.warn("Document queue temporarily unavailable.");
    } finally {
      busy = false;
      settle();
    }
  }
  poll = tick;
  void tick();
  const timer = setInterval(tick, 2000);
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await worker?.close();
    await queue?.close();
    await finished;
    dispatch = undefined;
    poll = undefined;
  };
}
