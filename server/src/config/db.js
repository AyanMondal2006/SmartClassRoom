import mongoose from "mongoose";
import { env } from "./env.js";
mongoose.set("strictQuery", true);
mongoose.set("bufferCommands", false);
export async function connectDatabase(uri = env.mongoUri, options = {}) {
  if (!uri) throw new Error("MONGODB_URI is required; configure server/.env");
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: !env.production,
    ...options,
  });
  return mongoose.connection;
}
