import { connectDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { ensureIndexes } from "./models/index.js";
import { createApp } from "./app.js";
import mongoose from "mongoose";
import { startCareerWorker } from "./guidance/market.js";
import { startDocumentWorker } from "./career/tasks.js";
await connectDatabase();
// Await unique index creation before accepting any writes.
await ensureIndexes();
const stopCareerWorker = startCareerWorker();
const stopDocuments = process.env.CAREER_SEPARATE_WORKER === "true" ? async () => {} : await startDocumentWorker();
const server = createApp().listen(env.port, "0.0.0.0", () =>
  console.log(`SmartClassroom API listening on ${env.port}`),
);
async function shutdown() {
  stopCareerWorker();
  await stopDocuments();
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
