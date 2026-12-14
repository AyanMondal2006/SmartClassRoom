import { define, text } from "./shared.js";
export const User = define(
  "User",
  {
    name: text(100),
    bio: text(360, false),
    photo: { type: String, maxlength: 68000, select: false },
    email: {
      ...text(254),
      lowercase: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ["admin", "teacher", "student"],
      default: "student",
      required: true,
    },
    active: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0, select: false },
    resetHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
  },
  [[{ email: 1 }, { unique: true }]],
);
