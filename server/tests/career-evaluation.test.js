import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseText } from "../../shared/resume.js";
Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: "synthetic-eval-session-secret-over-32",
  QR_SECRET: "synthetic-eval-checkin-secret-over-32",
  AI_ENABLED: "false",
  STORAGE_DRIVER: "local",
});
const { rewriteChoices } = await import("../src/career/assistant.js");
const { matchResume } = await import("../src/career/matching.js");
const { linkedinAudit } = await import("../src/career/audits.js");
const { redactSnapshot } = await import("../src/career/community.js");
const cases = JSON.parse(
  await readFile(
    new URL("./fixtures/career-evaluation.json", import.meta.url),
    "utf8",
  ),
);
const suites = {
  parse: ([text, ...expected]) => {
    const c = parseText(text),
      e = c.sections.flatMap((s) => s.entries)[0];
    assert.deepEqual(
      [c.personal.email, e.label, e.organization, e.start, e.end],
      expected,
    );
  },
  rewrite: ([source, expected]) =>
    assert.equal(rewriteChoices(source)[0], expected),
  match: ([text, skills, expected]) =>
    assert.equal(
      matchResume(
        {
          _id: "synthetic",
          revision: 1,
          content: parseText("Student Name\nProjects\n" + text),
        },
        { skills, title: "Fixture", description: "Fixture" },
      ).score,
      expected,
    ),
  audit: ([text, expected]) =>
    assert.equal(linkedinAudit(text, "").coverage, expected),
  redact: ([text, removed]) => {
    const c = parseText(
        "Private Name\nprivate@example.test\nProjects\n" + text,
      ),
      b = c.sections.find((s) => s.type === "projects").entries[0].bullets[0];
    assert.equal(redactSnapshot(c, [b.id]).includes(removed), false);
  },
};
for (const [kind, run] of Object.entries(suites))
  test("Synthetic career evaluation · " + kind, () =>
    cases[kind].forEach((fixture, index) => {
      try {
        run(fixture);
      } catch (e) {
        e.message = kind + " case " + (index + 1) + ": " + e.message;
        throw e;
      }
    }),
  );
