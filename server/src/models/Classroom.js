import { define, ref, text, availability, file } from "./shared.js";
export const Classroom = define(
  "Classroom",
  {
    name: text(80),
    building: text(80),
    capacity: { type: Number, min: 1, max: 1000, required: true },
    type: {
      type: String,
      enum: ["Lecture hall", "Laboratory", "Seminar room"],
      default: "Lecture hall",
    },
  },
  [[{ name: 1 }, { unique: true }]],
);
