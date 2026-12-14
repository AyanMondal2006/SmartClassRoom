import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { ensureIndexes } from "../models/index.js";
try {
  await connectDatabase();
  await ensureIndexes();
  console.log("Indexes and scheduling guard are ready.");
} finally {
  await mongoose.disconnect();
}
