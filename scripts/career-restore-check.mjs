import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";

const run = promisify(execFile);
const toolsDirectory = process.argv[2] || "";
const executable = (name) =>
  path.join(
    toolsDirectory,
    name + (process.platform === "win32" ? ".exe" : ""),
  );
Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: randomUUID(),
  QR_SECRET: randomUUID(),
  STORAGE_DRIVER: "local",
  AI_ENABLED: "false",
});
const { createApp } = await import("../server/src/app.js");
const { ensureIndexes } = await import("../server/src/models/index.js");
const { ResumeVersion } = await import("../server/src/career/models.js");
const { Entry } = await import("../server/src/workspace/models.js");
const { parseText } = await import("../shared/resume.js");
const repl = await MongoMemoryReplSet.create({
  replSet: {
    count: 1,
    args: process.platform === "win32" ? [] : ["--nounixsocket"],
  },
});
const directory = await mkdtemp(
  path.join(tmpdir(), "smartclassroom-synthetic-restore-"),
);
const archive = path.join(directory, "fixture.archive.gz");
try {
  await mongoose.connect(repl.getUri("career_before"));
  await ensureIndexes();
  const app = createApp();
  async function student(name) {
    const agent = request.agent(app);
    const login = await agent
      .post("/api/auth/register")
      .send({
        name,
        email: name + "@example.test",
        password: "Synthetic-" + randomUUID(),
      })
      .expect(201);
    return { agent, csrf: login.body.csrfToken };
  }
  const a = await student("RestoreOwner"),
    b = await student("RestorePeer");
  const pathBase = "/api/career/resumes";
  const created = await a.agent
    .post(pathBase)
    .set("x-csrf-token", a.csrf)
    .send({
      title: "Original copy",
      content: parseText("Taylor Doe\nProjects\nBuilt and tested a planner."),
    })
    .expect(201);
  const id = created.body.resume._id,
    url = pathBase + "/" + id;
  await a.agent
    .patch(url)
    .set("x-csrf-token", a.csrf)
    .send({
      expectedRevision: 1,
      mutationId: randomUUID(),
      title: "Saved before backup",
    })
    .expect(200);
  await run(executable("mongodump"), [
    "--uri",
    repl.getUri("career_before"),
    "--archive=" + archive,
    "--gzip",
  ]);
  await run(executable("mongorestore"), [
    "--uri",
    repl.getUri(),
    "--archive=" + archive,
    "--gzip",
    "--nsInclude=career_before.*",
    "--nsFrom=career_before.*",
    "--nsTo=career_restored.*",
    "--stopOnError",
  ]);
  await mongoose.disconnect();
  await mongoose.connect(repl.getUri("career_restored"));
  const stored = (await a.agent.get(url).expect(200)).body.resume;
  assert.equal(stored.title, "Saved before backup");
  assert.equal(stored.revision, 2);
  assert.equal(await ResumeVersion.countDocuments({ resume: id }), 2);
  assert(
    (await ResumeVersion.collection.indexes()).some(
      (i) => i.unique && i.key.resume === 1 && i.key.revision === 1,
    ),
  );
  await b.agent.get(url).expect(404);
  const legacy = await Entry.findOne({
    kind: "resume",
    mirrorResume: id,
  }).lean();
  assert.equal(legacy.data.title, stored.title);
  assert(legacy.data.text.includes("planner"));
  await Entry.updateOne(
    { _id: legacy._id },
    { $set: { "data.title": "Older client edit after restore" } },
  );
  await a.agent.get(pathBase).expect(200);
  const upgraded = (await a.agent.get(url).expect(200)).body.resume;
  assert.equal(upgraded.title, "Older client edit after restore");
  assert.equal(upgraded.revision, 3);
  await b.agent.get(url).expect(404);
  console.log(
    "Synthetic database restored into a separate namespace. Owner access, peer isolation, both revisions and the unique index survived. An older-format write produced revision 3 after upgrade.",
  );
} finally {
  await mongoose.disconnect();
  await repl.stop();
  await rm(archive, { force: true });
  await rmdir(directory);
}
