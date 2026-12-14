import { define, ref, text, availability, file } from "./shared.js";
export const AttendanceRecord = define(
  "AttendanceRecord",
  {
    session: ref("AttendanceSession"),
    course: ref("Course"),
    student: ref("User"),
    status: {
      type: String,
      enum: ["present", "absent", "late", "excused"],
      required: true,
    },
    source: { type: String, enum: ["manual", "qr"], default: "manual" },
    markedBy: ref("User"),
  },
  [
    [{ session: 1, student: 1 }, { unique: true }],
    [{ student: 1, course: 1 }, {}],
  ],
);
