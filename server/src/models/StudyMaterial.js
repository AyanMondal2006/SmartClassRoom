import { define, ref, text, availability, file } from "./shared.js";
export const StudyMaterial = define(
  "StudyMaterial",
  {
    course: ref("Course"),
    title: text(160),
    description: text(2000, false),
    textContent: text(30000, false),
    file: { type: file, required: false },
    uploadedBy: ref("User"),
  },
  [
    [{ course: 1, createdAt: -1 }, {}],
    [{ title: "text", description: "text" }, {}],
  ],
);
