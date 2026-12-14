import { define, ref, text, availability, file } from "./shared.js";
export const Grade = define(
  "Grade",
  {
    submission: ref("Submission"),
    assignment: ref("Assignment"),
    course: ref("Course"),
    student: ref("User"),
    score: { type: Number, min: 0, max: 1000, required: true },
    feedback: text(4000, false),
    published: { type: Boolean, default: false },
    gradedBy: ref("User"),
  },
  [
    [{ submission: 1 }, { unique: true }],
    [{ student: 1, course: 1 }, {}],
  ],
);
