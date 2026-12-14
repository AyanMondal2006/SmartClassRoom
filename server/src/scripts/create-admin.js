import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { User, ensureIndexes } from "../models/index.js";
import { password } from "../validation/schemas.js";
try {
  await connectDatabase();
  await ensureIndexes();
  const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;
  password.parse(ADMIN_PASSWORD);
  if (!ADMIN_EMAIL || !ADMIN_NAME)
    throw new Error("Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD.");
  if (await User.exists({ email: ADMIN_EMAIL.toLowerCase().trim() }))
    throw new Error(
      "Email already exists. This command never promotes an existing account.",
    );
  await User.create({
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
    role: "admin",
  });
  console.log(
    "Administrator created. Remove ADMIN_PASSWORD from your environment.",
  );
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
