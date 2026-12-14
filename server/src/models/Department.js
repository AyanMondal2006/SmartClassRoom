import { define, ref, text, availability, file } from "./shared.js";
export const Department = define(
  "Department",
  { name: text(100), code: { ...text(20), uppercase: true } },
  [
    [{ code: 1 }, { unique: true }],
    [{ name: 1 }, { unique: true }],
  ],
);
