const asDate = (value) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(...value.split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0)))
    : new Date(value);
export const date = (d, options = {}) =>
  d
    ? new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        ...options,
      }).format(asDate(d))
    : "—";
export const datetime = (d) => date(d, { hour: "numeric", minute: "2-digit" });
export const time = (m) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const minutes = (s) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};
export const initials = (name) =>
  (name || "?")
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
export const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export const localInput = (d) => {
  const date = new Date(d);
  return new Date(date - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
export const matches = (q, ...values) =>
  values.join(" ").toLowerCase().includes(q.toLowerCase());
export const options = (items, label = "name") =>
  (items || []).map((i) => ({
    value: i._id,
    label: typeof label === "function" ? label(i) : i[label],
  }));
