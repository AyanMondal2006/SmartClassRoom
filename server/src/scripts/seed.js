import { connectDatabase } from "../config/db.js";
import { ensureIndexes } from "../models/index.js";
import { seedDemo } from "./seed-data.js";
import mongoose from "mongoose";
try {
  await connectDatabase();
  await ensureIndexes();
  await seedDemo(process.env.DEMO_PASSWORD);
  console.log(
    "Demo created. Accounts: admin@smartclassroom.demo, teacher@smartclassroom.demo, student@smartclassroom.demo. Use your DEMO_PASSWORD.",
  );
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
