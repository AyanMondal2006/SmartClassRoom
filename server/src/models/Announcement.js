import { define, ref, text, availability, file } from "./shared.js";
export const Announcement = define(
  "Announcement",
  {
    title: text(160),
    body: text(6000),
    scope: { type: String, enum: ["global", "course"], required: true },
    course: ref("Course", false),
    roles: {
      type: [String],
      enum: ["admin", "teacher", "student"],
      default: ["student", "teacher", "admin"],
    },
    createdBy: ref("User"),
  },
  [[{ course: 1, createdAt: -1 }, {}]],
);
