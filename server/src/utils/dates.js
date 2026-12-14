import { env } from "../config/env.js";
export function campusToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: env.campusTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
