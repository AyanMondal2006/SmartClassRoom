import { define, ref, text, availability, file } from "./shared.js";
export const Enrollment = define(
  "Enrollment",
  {
    course: ref("Course"),
    student: ref("User"),
    enrolledAt: { type: Date, default: Date.now },
  },
  [
    [{ course: 1, student: 1 }, { unique: true }],
    [{ student: 1 }, {}],
  ],
);
