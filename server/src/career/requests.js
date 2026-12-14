import { randomUUID } from "node:crypto";
import { CareerTask, ProfileAudit } from "./models.js";
import { digest, transaction, owned, preferences } from "./resumes.js";
import { accessCourse } from "../services/access.js";
import { assert, ApiError } from "../utils/errors.js";

// The durable reservation is made before contacting a paid provider. A network retry
// with the same key reads the first result, including after an API process restarts.
export async function assistantRequest(req, kind, compute, persist) {
  const owner = req.user._id,
    key = req.get("Idempotency-Key") || randomUUID();
  assert(/^[\w-]{1,90}$/.test(key), 400, "Invalid request identifier.");
  const fingerprint = digest(req.body);
  let task;
  try {
    task = await CareerTask.create({
      owner,
      key,
      kind,
      fingerprint,
      resume: req.body.resumeId,
      revision: req.body.baseRevision,
      payload: { auditId: req.body.auditId },
      status: "running",
      expiresAt: new Date(Date.now() + 86400000),
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const prior = await CareerTask.findOne({ owner, key }).lean();
    assert(
      prior && prior.kind === kind && prior.fingerprint === fingerprint,
      409,
      "This request key belongs to different input.",
    );
    assert(
      prior.expiresAt > new Date(),
      410,
      "This request has expired. Send a new request.",
    );
    if (prior.status === "completed") return prior.result;
    if (prior.status === "failed")
      throw new ApiError(prior.result?.status || 503, prior.error);
    throw new ApiError(
      409,
      "An earlier copy of this request is still processing. Retry using the same key.",
    );
  }
  try {
    const result = await compute();
    await transaction(async (session) => {
      await preferences(owner, session);
      if (req.body.resumeId) await owned(owner, req.body.resumeId, session);
      if (req.body.courseId)
        await accessCourse(req.user, req.body.courseId, false, session);
      if (req.body.auditId)
        assert(
          await ProfileAudit.exists({ owner, _id: req.body.auditId }).session(
            session,
          ),
          410,
          "The source audit was removed.",
        );
      const updated = await CareerTask.updateOne(
        {
          _id: task._id,
          owner,
          status: "running",
          expiresAt: { $gt: new Date() },
        },
        { $set: { status: "completed", result } },
        { session },
      );
      assert(updated.modifiedCount, 410, "The request was removed or expired.");
      if (persist) await persist(result, session);
    });
    return result;
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 503,
      message =
        error instanceof ApiError
          ? error.message
          : "The assistant could not finish this request.";
    await CareerTask.updateOne(
      { _id: task._id, status: "running" },
      { $set: { status: "failed", error: message, result: { status } } },
    );
    throw error;
  }
}
