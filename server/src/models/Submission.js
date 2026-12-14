import { define, ref, text, availability, file } from "./shared.js";
export const Submission = define(
  "Submission",
  {
    assignment: ref("Assignment"),
    course: ref("Course"),
    student: ref("User"),
    text: text(10000, false),
    file: { type: file, required: false },
    submittedAt: { type: Date, default: Date.now },
    late: { type: Boolean, default: false },
    revision: { type: Number, default: 0, select: false },
  },
  [[{ assignment: 1, student: 1 }, { unique: true }]],
);
