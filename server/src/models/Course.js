import { define, ref, text, availability, file } from "./shared.js";
export const Course = define(
  "Course",
  {
    title: text(160),
    code: { ...text(30), uppercase: true },
    term: text(40),
    section: text(30),
    description: text(2000, false),
    department: ref("Department"),
    teacher: ref("User"),
    credits: { type: Number, min: 1, max: 10, default: 3 },
    color: {
      type: String,
      enum: ["violet", "blue", "amber", "teal"],
      default: "violet",
    },
    active: { type: Boolean, default: true },
  },
  [
    [{ code: 1, term: 1, section: 1 }, { unique: true }],
    [{ teacher: 1 }, {}],
  ],
);
