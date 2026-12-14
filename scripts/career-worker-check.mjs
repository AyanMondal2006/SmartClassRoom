import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";

Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: randomUUID(),
  QR_SECRET: randomUUID(),
  STORAGE_DRIVER: "local",
  AI_ENABLED: "false",
  REDIS_URL: "",
  OPENAI_API_KEY: "",
  GEMINI_API_KEY: "",
});
const { createApp } = await import("../server/src/app.js"),
  { ensureIndexes } = await import("../server/src/models/index.js"),
  { CareerTask } = await import("../server/src/career/models.js");
const repl = await MongoMemoryReplSet.create({
  replSet: {
    count: 1,
    args: process.platform === "win32" ? [] : ["--nounixsocket"],
  },
});
const uri = repl.getUri("career_worker_restart"),
  entry = fileURLToPath(
    new URL("../server/src/career/worker.js", import.meta.url),
  );
let child;
function launch() {
  const processHandle = spawn(process.execPath, [entry], {
    env: { ...process.env, MONGODB_URI: uri },
    stdio: "ignore",
    windowsHide: true,
  });
  const stopped = new Promise((resolve, reject) => {
    processHandle.once("exit", resolve);
    processHandle.once("error", reject);
  });
  return { processHandle, stopped };
}
async function stop() {
  if (!child) return;
  const c = child;
  child = null;
  if (c.processHandle.exitCode === null && c.processHandle.signalCode === null)
    c.processHandle.kill("SIGKILL");
  await c.stopped;
}
async function waitForTask(id, status, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const row = await CareerTask.findById(id).lean();
    assert(row);
    if (row.status === status) return row;
    assert.notEqual(row.status, "failed", row.error);
    await delay(status === "running" ? 20 : 450);
  }
  throw Error("Worker did not reach " + status + " within " + timeout + " ms");
}
try {
  await mongoose.connect(uri);
  await ensureIndexes();
  const agent = request.agent(createApp());
  const login = await agent
    .post("/api/auth/register")
    .send({
      name: "Worker fixture",
      email: "worker@example.test",
      password: randomUUID() + "A1",
    })
    .expect(201);
  const key = randomUUID(),
    pdf = await readFile(
      new URL("../server/tests/fixtures/two-column.pdf", import.meta.url),
    );
  const submit = () =>
    agent
      .post("/api/career/resume-imports")
      .set("x-csrf-token", login.body.csrfToken)
      .set("Idempotency-Key", key)
      .attach("file", pdf, "student.pdf");
  const task = (await submit().expect(202)).body.taskId;
  child = launch();
  const claimed = await waitForTask(task, "running", 25000);
  assert.equal(claimed.attempts, 1);
  await stop();
  const abandoned = await CareerTask.findById(task).lean();
  assert.equal(abandoned.status, "running");
  assert.equal(abandoned.lease, claimed.lease);
  assert.equal((await submit().expect(202)).body.taskId, task);
  console.log(
    "First worker stopped during PDF extraction. Replacement is waiting for the persisted lease to expire.",
  );
  child = launch();
  const start = Date.now(),
    done = await waitForTask(task, "completed", 115000);
  const result = (await agent.get("/api/career/tasks/" + task).expect(200))
    .body;
  assert.equal(done.attempts, 2);
  assert.equal(result.result.content.personal.name, "Rowan Lee");
  assert.equal(await CareerTask.countDocuments({ key }), 1);
  console.log(
    "Replacement worker recovered the original import after " +
      Math.round((Date.now() - start) / 1000) +
      " seconds. Two claims, one task and one completed result.",
  );
} finally {
  await stop();
  await mongoose.disconnect();
  await repl.stop();
}
