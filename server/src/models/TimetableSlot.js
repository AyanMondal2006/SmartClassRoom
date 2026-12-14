import { define, ref, text, availability, file } from "./shared.js";
export const TimetableSlot = define(
  "TimetableSlot",
  {
    course: ref("Course"),
    teacher: ref("User"),
    classroom: ref("Classroom"),
    day: { type: Number, min: 0, max: 6, required: true },
    startMinute: { type: Number, min: 0, max: 1439, required: true },
    endMinute: { type: Number, min: 1, max: 1440, required: true },
    validFrom: { type: String, required: true },
    validTo: { type: String, required: true },
  },
  [
    [{ classroom: 1, day: 1, startMinute: 1, validFrom: 1 }, { unique: true }],
    [{ teacher: 1, day: 1 }, {}],
    [{ course: 1, day: 1 }, {}],
  ],
);
