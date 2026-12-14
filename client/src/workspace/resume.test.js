import { describe, it, expect } from "vitest";
import { matchSkills, readiness } from "./resume";
import { scheduleTopics } from "./Mentor";
describe("student workspace", () => {
  it("marks exact skill terms and reports missing terms", () => {
    expect(
      matchSkills("Used JavaScript and SQL", ["Java", "JavaScript", "SQL"]),
    ).toEqual({
      matched: ["JavaScript", "SQL"],
      missing: ["Java"],
      percent: 67,
    });
  });
  it("gives actionable format and keyword fixes for a sparse resume", () => {
    const result = readiness("Student", ["Python"]);
    expect(result.percent).toBe(0);
    expect(result.fixes.join(" ")).toContain("Python");
  });
  it("schedules distinct syllabus topics on the learner's chosen dates", () => {
    const result = scheduleTopics(
      "DSA\nCircuits\nDSA",
      { days: [1, 3], sessionMinutes: 25, weeklyHours: 1 },
      "2026-11-26",
    );
    expect(result.map((r) => [r.title, r.due, r.minutes])).toEqual([
      ["DSA", "2026-11-30", 25],
      ["Circuits", "2026-12-02", 25],
    ]);
  });
});
