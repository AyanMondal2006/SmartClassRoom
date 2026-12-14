import { decodeHTML } from "entities";
import { createHash } from "node:crypto";
// A shared direct ATS requisition is stronger evidence than a matching title.
// An aggregator's own redirect is left ungrouped unless it exposes this identity.
export function vacancyIdentity(item) {
  let u;
  try {
    u = new URL(item.url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const gh =
    ["job-boards.greenhouse.io", "boards.greenhouse.io"].includes(u.hostname) &&
    /^\/([^/]+)\/jobs\/(\d+)\/?$/i.exec(u.pathname);
  const lever =
    u.hostname === "jobs.lever.co" &&
    /^\/([^/]+)\/([0-9a-f-]{36})(?:\/apply)?\/?$/i.exec(u.pathname);
  const requisition = gh || lever;
  if (!requisition) return null;
  const normalize = (s) =>
    String(s || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const identity = [
    gh ? "greenhouse" : "lever",
    requisition[1].toLowerCase(),
    requisition[2].toLowerCase(),
    ...["publisher", "title", "location"].map((k) => normalize(item[k])),
  ];
  return createHash("sha256").update(JSON.stringify(identity)).digest("hex");
}
import { evidence } from "../../../shared/resume.js";
export const cleanDescription = (text) =>
  decodeHTML(decodeHTML(String(text || "")))
    .replace(/<\/?(?:p|div|li|br|h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]{0,2000}>/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, 32000);
const aliases = {
  React: ["React.js", "ReactJS"],
  PostgreSQL: ["Postgres"],
  "Node.js": ["NodeJS", "Node.js"],
  JavaScript: ["ECMAScript"],
  "C++": ["C++"],
  "C#": ["C#"],
  "Machine learning": ["ML"],
  Testing: ["unit tests", "unit testing", "pytest", "jest"],
  SQL: ["SQL"],
  Git: ["Git"],
  Python: ["Python"],
};
export const keywords = [
  ...new Set([
    ...Object.keys(aliases),
    "Java",
    "TypeScript",
    "Docker",
    "MongoDB",
    "CSS",
    "HTML",
    "Figma",
    "Excel",
    "Verilog",
    "MATLAB",
    "AutoCAD",
    "Linux",
    "Kubernetes",
    "REST",
    "TensorFlow",
    "PyTorch",
    "AWS",
  ]),
];
const norm = (s) =>
  " " +
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim() +
  " ";
export const hasSkill = (text, skill) =>
  [skill, ...(aliases[skill] || [])].some((k) => norm(text).includes(norm(k)));
export const jobHash = (j) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        j.title,
        j.publisher,
        j.location,
        j.description || "",
        j.skills || [],
        j.workMode || null,
        j.experience || null,
        j.salary || null,
        j.url,
      ]),
    )
    .digest("hex");
export const statuses = [
  "Not applied",
  "Saved",
  "Applied",
  "Interviewing",
  "Offer",
  "Rejected",
  "Withdrawn",
];
export function requirementEvidence(description, skills) {
  let section = "Listed";
  const excerpts = new Map();
  for (const raw of (description || "").split(/\n|(?<=[.!?])\s+/)) {
    const line = raw.trim();
    if (!line) continue;
    if (
      /^(?:(?:minimum|required|essential|mandatory)(?:\s+(?:skills|qualifications|requirements))?|requirements|must[- ]haves?)\s*[:–-]?\s*$/i.test(
        line,
      )
    ) {
      section = "Required";
      continue;
    }
    if (
      /^(?:(?:preferred|desirable|bonus)(?:\s+(?:skills|qualifications|requirements))?|nice[- ]to[- ]haves?)\s*[:–-]?\s*$/i.test(
        line,
      )
    ) {
      section = "Preferred";
      continue;
    }
    if (
      /^(?:about us|responsibilities|benefits|what we offer)\s*[:–-]?\s*$/i.test(
        line,
      )
    ) {
      section = "Listed";
      continue;
    }
    const label = /\b(?:preferred|nice[- ]to[- ]have|desirable|bonus)\b/i.test(
      line,
    )
      ? "Preferred"
      : /\b(?:required|must have|mandatory|essential)\b/i.test(line)
        ? "Required"
        : section;
    for (const skill of skills)
      if (
        hasSkill(line, skill) &&
        (!excerpts.has(skill) || label === "Required")
      )
        excerpts.set(skill, { skill, label, quote: line.slice(0, 450) });
  }
  return skills.map(
    (skill) => excerpts.get(skill) || { skill, label: "Listed", quote: null },
  );
}
export const fitRubric = "listed-skills-3";
export const fitTier = (score) =>
  score === null
    ? "Insufficient evidence"
    : score >= 90
      ? "Strong match"
      : score >= 75
        ? "Good match"
        : score >= 50
          ? "Fair match"
          : score > 0
            ? "Low match"
            : "No skill overlap";
export function resumeSkillLookup(doc) {
  const rows = [
    doc.content.personal.headline,
    ...evidence(doc.content).map((e) => e.text),
  ].filter(Boolean);
  const cache = new Map();
  return (skill) => {
    if (!cache.has(skill))
      cache.set(
        skill,
        rows.some((text) => hasSkill(text, skill)),
      );
    return cache.get(skill);
  };
}
export function matchResume(doc, job) {
  if (!doc) return null;
  const rows = evidence(doc.content);
  if (doc.content.personal.headline)
    rows.push({
      id: "headline",
      section: "headline",
      text: doc.content.personal.headline,
    });
  const matched = [],
    missing = [];
  for (const skill of job.skills || []) {
    const found = rows.filter((r) => hasSkill(r.text, skill));
    if (found.length) matched.push({ skill, evidence: found.slice(0, 3) });
    else missing.push(skill);
  }
  const total = matched.length + missing.length,
    score = total ? Math.round((100 * matched.length) / total) : null;
  return {
    rubric: fitRubric,
    revision: doc.revision,
    resumeId: doc._id,
    jobHash: job.contentHash || jobHash(job),
    score,
    tier: fitTier(score),
    matched,
    missing,
    requirements: requirementEvidence(job.description, job.skills || []),
    coverage:
      job.descriptionCoverage ||
      (job.description ? "employer description" : "listing metadata only"),
  };
}
