import { define, ref, text, availability, file } from "./shared.js";
export const TeacherProfile = define(
  "TeacherProfile",
  {
    user: ref("User"),
    employeeId: text(40),
    department: ref("Department", false),
    availability: { type: [availability], default: [] },
  },
  [
    [{ user: 1 }, { unique: true }],
    [{ employeeId: 1 }, { unique: true }],
  ],
);
