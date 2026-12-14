import { define, ref, text, availability, file } from "./shared.js";
export const Notification = define(
  "Notification",
  {
    user: ref("User"),
    title: text(160),
    body: text(1000),
    link: text(200, false),
    careerKey: text(140, false),
    readAt: { type: Date, default: null },
  },
  [
    [{ user: 1, createdAt: -1 }, {}],
    [
      { user: 1, careerKey: 1 },
      {
        unique: true,
        partialFilterExpression: { careerKey: { $type: "string" } },
      },
    ],
  ],
);
