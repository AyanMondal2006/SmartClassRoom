import { define, ref, text, availability, file } from "./shared.js";
export const SystemLock = define(
  "SystemLock",
  { key: text(50), revision: { type: Number, default: 0 } },
  [[{ key: 1 }, { unique: true }]],
);
