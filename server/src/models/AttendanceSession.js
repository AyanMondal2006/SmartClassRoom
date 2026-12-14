import { define, ref, text, availability, file } from "./shared.js";
export const AttendanceSession = define(
  "AttendanceSession",
  {
    course: ref("Course"),
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
    createdBy: ref("User"),
    roster: [ref("User")],
    closed: { type: Boolean, default: false },
    revision: { type: Number, default: 0, select: false },
    qrNonceHash: { type: String, select: false },
    qrExpires: { type: Date, select: false },
  },
  [[{ course: 1, date: 1 }, { unique: true }]],
);
