// Disposable real MongoDB replica set; never uses Atlas or deletes user data.
import { MongoMemoryReplSet } from "mongodb-memory-server";
import crypto from "node:crypto";
process.env.NODE_ENV = "development";
process.env.CLIENT_ORIGINS =
  process.env.CLIENT_ORIGINS ||
  "http://localhost:4000,http://127.0.0.1:4000,http://localhost:5173";
process.env.APP_URL = process.env.APP_URL || "http://localhost:4000";
process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.QR_SECRET = crypto.randomBytes(48).toString("hex");
process.env.STORAGE_DRIVER = "local";
process.env.DEV_EMAIL_OUTBOX = "true";
const repl = await MongoMemoryReplSet.create({
  replSet: {
    count: 1,
    storageEngine: "wiredTiger",
    args: process.platform === "win32" ? [] : ["--nounixsocket"],
  },
});
process.env.MONGODB_URI = repl.getUri("smartclassroom_demo");
const { connectDatabase } = await import("../server/src/config/db.js");
const { ensureIndexes } = await import("../server/src/models/index.js");
const { seedDemo } = await import("../server/src/scripts/seed-data.js");
const { createApp } = await import("../server/src/app.js");
await connectDatabase();
await ensureIndexes();
await seedDemo("ClassroomDemo2026!");
const { startCareerWorker } = await import("../server/src/guidance/market.js");
const stopCareerWorker = startCareerWorker();
const { startDocumentWorker } = await import("../server/src/career/tasks.js");
const stopDocuments = await startDocumentWorker();
const server = createApp().listen(
  Number(process.env.PORT || 4000),
  "0.0.0.0",
  () =>
    console.log(
      "Disposable demo API ready. Accounts: admin@smartclassroom.demo, teacher@smartclassroom.demo, student@smartclassroom.demo. Password: ClassroomDemo2026!",
    ),
);
async function stop() {
  stopCareerWorker();
  await stopDocuments();
  server.close();
  const mongoose = await import("mongoose");
  await mongoose.default.disconnect();
  await repl.stop();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
