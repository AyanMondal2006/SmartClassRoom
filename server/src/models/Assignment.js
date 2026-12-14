import { define, ref, text, availability, file } from "./shared.js";
export const Assignment = define(
  "Assignment",
  {
    course: ref("Course"),
    title: text(160),
    description: text(10000),
    dueAt: { type: Date, required: true },
    revision: { type: Number, default: 0, select: false },
    maxPoints: { type: Number, min: 1, max: 1000, default: 100 },
    createdBy: ref("User"),
  },
  [[{ course: 1, dueAt: 1 }, {}]],
);
