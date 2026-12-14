import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: randomUUID(),
  QR_SECRET: randomUUID(),
  STORAGE_DRIVER: "local",
  AI_ENABLED: "false",
  GITHUB_TOKEN: "",
  YOUTUBE_API_KEY: "",
  OPENAI_API_KEY: "",
  REDIS_URL: "",
  CAREER_FEEDS_ENABLED: "false",
});
const { createApp } = await import("../server/src/app.js");
const { User, CareerItem, ensureIndexes } =
  await import("../server/src/models/index.js");
const { startDocumentWorker } = await import("../server/src/career/tasks.js");
const collection = JSON.parse(
  await readFile(
    new URL("../docs/SmartClassroom.postman_collection.json", import.meta.url),
    "utf8",
  ),
);
const repl = await MongoMemoryReplSet.create({
  replSet: {
    count: 1,
    args: process.platform === "win32" ? [] : ["--nounixsocket"],
  },
});
const dir = await mkdtemp(
    path.join(tmpdir(), "smartclassroom-local-collection-"),
  ),
  file = path.join(dir, "career.postman_collection.json");
let server, stop;
try {
  await mongoose.connect(repl.getUri("career_collection"));
  await ensureIndexes();
  const password = randomUUID() + "A1",
    email = "collection@example.test";
  await User.create({
    email,
    name: "Collection fixture",
    passwordHash: await bcrypt.hash(password, 8),
    role: "student",
  });
  await CareerItem.create({
    source: "gh-example",
    externalId: "example",
    publisher: "Example",
    title: "Developer internship",
    kind: "internship",
    url: "https://example.test/jobs/1",
    skills: ["SQL"],
    description: "SQL is required.",
    active: true,
    firstSeenAt: new Date(),
    lastSeenAt: new Date(),
  });
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  stop = await startDocumentWorker();
  const variables = {
    email,
    password,
    baseUrl: "http://127.0.0.1:" + server.address().port + "/api",
  };
  for (const v of collection.variable)
    if (v.key in variables) v.value = variables[v.key];
  const login = collection.item
    .find((f) => f.name === "Authentication")
    .item.find((r) => r.name === "Login");
  const career = collection.item.find((f) => f.name === "Career workspace");
  collection.item = [login, career];
  await writeFile(file, JSON.stringify(collection), { mode: 0o600 });
  const args = ["collection", "run", file, "--no-report-events"];
  const result = await promisify(execFile)(
    process.platform === "win32" ? "postman.exe" : "postman",
    args,
    { timeout: 120000, windowsHide: true },
  );
  console.log(result.stdout.split("\n").slice(-17).join("\n"));
} catch (error) {
  if (error.stdout)
    console.error(error.stdout.split("\n").slice(-35).join("\n"));
  if (error.stderr) console.error(error.stderr.slice(-700));
  process.exitCode = 1;
  if (!error.stdout && !error.stderr) console.error(error.message);
} finally {
  await stop?.();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await repl.stop();
  await unlink(file).catch(() => {});
  await rmdir(dir);
}
