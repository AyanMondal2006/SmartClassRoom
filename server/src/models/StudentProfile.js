import { define, ref, text, availability, file } from "./shared.js";
export const StudentProfile = define(
  "StudentProfile",
  {
    user: ref("User"),
    rollNumber: text(40),
    department: ref("Department", false),
    semester: { type: Number, min: 1, max: 12, default: 1 },
  },
  [
    [{ user: 1 }, { unique: true }],
    [{ rollNumber: 1 }, { unique: true }],
  ],
);
