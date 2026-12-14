import { evidence, readiness } from "./resume.js";

// The base rubric allocates 80 points without a target role. Add 20
// for student-specific checks. Job keyword coverage is shown separately.
export function analyzeResume(content) {
  const base = readiness(content);
  const rows = evidence(content);
  const work = rows.filter((r) =>
    ["experience", "projects"].includes(r.section),
  );
  const has = (section) => rows.some((r) => r.section === section);
  const impact = work.some((r) =>
    /\d+(?:[.,]\d+)?\s*(?:%|(?:users|hours|minutes|students|teams|requests|records|tests|customers|people|days|ms|seconds|clients|projects)\b)/i.test(
      r.text,
    ),
  );
  const checks = base.checks
    .filter((c) => c.passed !== null)
    .map((c) => ({ ...c }));
  const labels = {
    Structure: "Section structure",
    Evidence: "Projects or experience",
    Clarity: "Action verbs",
  };
  for (const check of checks)
    check.label =
      check.category === "Contact"
        ? check.tip.includes("email")
          ? "Contact email"
          : "Full name"
        : labels[check.category] || check.category;
  checks.push(
    {
      label: "Education",
      weight: 5,
      passed: has("education"),
      tip: "Add an Education section with your degree, institution and graduation year.",
    },
    {
      label: "Skills",
      weight: 5,
      passed: has("skills"),
      tip: "List relevant languages, tools and techniques under a Skills heading.",
    },
    {
      label: "Measurable results",
      weight: 10,
      passed: impact,
      tip: "Give a real measure of impact in a project or experience bullet, such as users served, tests written or time saved.",
    },
  );
  const tips = {
    Structure:
      "Use standard headings such as Education, Projects and Skills. Put each heading on a separate line.",
    Evidence:
      "Describe one project or internship. Explain your contribution, the tools you used and the result.",
    Clarity:
      "Start a project bullet with a specific action verb such as Built, Tested or Designed.",
    Readability: rows.length
      ? "Remove repeated entries and split entries longer than 350 characters into shorter bullets."
      : "Add concise, distinct bullets under your section headings.",
  };
  const suggestions = checks
    .filter((c) => !c.passed)
    .sort((a, b) => b.weight - a.weight)
    .map((c) => tips[c.category] || c.tip);
  if (content.unassigned.trim())
    suggestions.unshift(
      "Review the text that could not be assigned to a section. Move relevant lines into the correct fields before saving.",
    );
  for (const issue of base.issues) suggestions.push(issue.message);
  const seen = new Set();
  for (const row of rows) {
    const key = row.text.toLowerCase();
    if (seen.has(key) || row.text.length > 350) {
      suggestions.push(
        (seen.has(key) ? "Repeated entry" : "Long entry") +
          " — “" +
          row.text.slice(0, 85) +
          (row.text.length > 85 ? "…" : "") +
          "”",
      );
      break;
    }
    seen.add(key);
  }
  return {
    score: checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0),
    checks,
    suggestions,
  };
}
