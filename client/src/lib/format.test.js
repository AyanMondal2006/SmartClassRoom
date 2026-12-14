import { describe, it, expect } from "vitest";
import {
  time,
  minutes,
  matches,
  options,
  initials,
  localInput,
} from "./format";
describe("data formatting", () => {
  it("round trips timetable times including single digit hours", () => {
    expect(minutes("09:30")).toBe(570);
    expect(time(570)).toBe("09:30");
    expect(time(0)).toBe("00:00");
  });
  it("search matches multiple displayed fields case insensitively", () => {
    expect(matches("ECE-203", "Digital Design", "ECE-203")).toBe(true);
    expect(matches("signals", "Networks")).toBe(false);
  });
  it("maps record identifiers rather than labels to form values", () => {
    expect(options([{ _id: "123", name: "Room A" }])).toEqual([
      { value: "123", label: "Room A" },
    ]);
    expect(initials("Ayan Mondal")).toBe("AM");
  });
  it("formats datetime-local without changing the chosen local wall time", () => {
    const value = localInput(new Date(2026, 10, 18, 14, 30));
    expect(value).toBe("2026-11-18T14:30");
  });
});
