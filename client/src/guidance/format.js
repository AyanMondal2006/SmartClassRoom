export function shortDate(value) {
  return new Date(value + "T12:00:00Z").toLocaleDateString(undefined, {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
export const timeText = (n) =>
  [
    Math.floor(n / 60) > 0 ? Math.floor(n / 60) + "h" : "",
    n % 60 ? (n % 60) + "m" : "",
  ]
    .filter(Boolean)
    .join(" ") || "0m";
