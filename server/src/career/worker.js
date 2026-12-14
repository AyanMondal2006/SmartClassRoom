import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { ensureIndexes } from "../models/index.js";
import { startDocumentWorker } from "./tasks.js";
await connectDatabase();
await ensureIndexes();
const stop = await startDocumentWorker();
async function shutdown() {
  await stop();
  await mongoose.disconnect();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
