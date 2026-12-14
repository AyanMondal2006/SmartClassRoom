import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: randomUUID(),
  QR_SECRET: randomUUID(),
  STORAGE_DRIVER: "local",
});
const { refreshSource } = await import("../server/src/guidance/market.js");
const { CareerItem, FeedState, ensureIndexes } =
  await import("../server/src/models/index.js");
const repl = await MongoMemoryReplSet.create({
  replSet: {
    count: 1,
    args: process.platform === "win32" ? [] : ["--nounixsocket"],
  },
});
try {
  await mongoose.connect(repl.getUri("feed_simulation"));
  await ensureIndexes();
  const base = new URL(process.argv[2] || "http://127.0.0.1:17421/lever/");
  assert(
    ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname),
    "Use the local simulation address.",
  );
  const src = {
    key: "lever-simulation",
    label: "Example",
    type: "jobs",
    provider: "lever",
    url: new URL("v0/postings/example", base).href,
  };
  const first = new Date();
  await refreshSource(src, first);
  const rows = await CareerItem.find({ source: src.key, active: true }).lean();
  assert.equal(rows.length, 2);
  assert(
    rows.every(
      (j) => j.skills.includes("Python") && j.description.includes("synthetic"),
    ),
  );
  await refreshSource(
    { ...src, url: new URL("v0/postings/interrupted", base).href },
    new Date(+first + 1000),
  );
  const state = await FeedState.findOne({ key: src.key });
  assert.equal(state.status, "unavailable");
  assert.equal(+state.successAt, +first);
  const retained = await CareerItem.find({ source: src.key })
    .sort({ externalId: 1 })
    .lean();
  assert.equal(retained.length, 2);
  assert.deepEqual(
    retained.map((j) => String(j._id)).sort(),
    rows.map((j) => String(j._id)).sort(),
  );
  assert(retained.every((j) => j.active && +j.lastSeenAt === +first));
  console.log(
    "Two distinct listings ingested. A 503 on page two preserved both active jobs and the previous successful check.",
  );
} finally {
  await mongoose.disconnect();
  await repl.stop();
}
