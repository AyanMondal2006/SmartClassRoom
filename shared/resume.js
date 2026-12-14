import { z } from "zod";

export const sectionNames = {
  summary: "Summary",
  education: "Education",
  experience: "Experience",
  projects: "Projects",
  skills: "Skills",
  certifications: "Certifications",
  achievements: "Achievements",
  custom: "Custom section",
};
export const templates = [
  "Spacious Student",
  "Balanced Professional",
  "Compact Technical",
  "Campus Academic",
  "Classic Software",
];
export const densities = ["Spacious", "Balanced", "Compact"];
const short = z.string().max(240);
const key = z.string().regex(/^[\w-]{1,64}$/);
const link = z.union([
  z.literal(""),
  z.url({ protocol: /^https?$/ }).max(1500),
]);
const bullet = z.strictObject({ id: key, text: z.string().max(4000) });
const entry = z.strictObject({
  id: key,
  label: short,
  organization: short,
  location: short,
  start: short,
  end: short,
  url: link,
  bullets: z.array(bullet).max(80),
});
export const contentSchema = z
  .strictObject({
    personal: z.strictObject({
      name: short,
      headline: short,
      email: short,
      phone: short,
      location: short,
      links: z.array(z.strictObject({ label: short, url: link })).max(12),
    }),
    sections: z
      .array(
        z.strictObject({
          id: key,
          type: z.enum(Object.keys(sectionNames)),
          title: z.string().min(1).max(120),
          visible: z.boolean(),
          entries: z.array(entry).max(80),
        }),
      )
      .max(30),
    unassigned: z.string().max(32000),
  })
  .refine((content) => {
    const ids = content.sections.flatMap((s) => [
      s.id,
      ...s.entries.flatMap((e) => [e.id, ...e.bullets.map((b) => b.id)]),
    ]);
    return (
      new Set(ids).size === ids.length &&
      JSON.stringify(content).length <= 80000
    );
  }, "Keep IDs unique and the document under 80,000 characters.");
export const layoutSchema = z.strictObject({
  template: z.enum(templates),
  density: z.enum(densities),
  font: z.enum(["Liberation Sans", "Arial", "Georgia", "Times New Roman"]),
  accent: z.enum(["#18334d", "#1e40af", "#14532d", "#27272a"]),
  size: z.number().min(10).max(12),
  margin: z.number().min(12).max(25),
  gap: z.number().min(6).max(18),
  leading: z.number().min(1.1).max(1.45),
  verticalMargin: z.number().min(10).max(25).optional(),
  itemGap: z.number().min(3).max(12).optional(),
  indent: z.number().min(10).max(22).optional(),
  nameSize: z.number().min(22).max(32).optional(),
  headingSize: z.number().min(11).max(14).optional(),
  roleSize: z.number().min(10.5).max(12.5).optional(),
  headingStyle: z
    .enum(["Template", "Divider", "Shaded", "Uppercase"])
    .optional(),
  dates: z.enum(["Inline", "Right"]).optional(),
  links: z.enum(["Underline", "Plain"]).optional(),
});
export const resumeSchema = z.strictObject({
  title: z.string().trim().min(1).max(160),
  content: contentSchema,
  layout: layoutSchema,
});
export const uid = () => globalThis.crypto.randomUUID();
export const newBullet = (text = "") => ({ id: uid(), text });
export const newEntry = () => ({
  id: uid(),
  label: "",
  organization: "",
  location: "",
  start: "",
  end: "",
  url: "",
  bullets: [],
});
export const newSection = (type) => ({
  id: uid(),
  type,
  title: sectionNames[type],
  visible: true,
  entries: [],
});
export function blankContent() {
  return {
    personal: {
      name: "",
      headline: "",
      email: "",
      phone: "",
      location: "",
      links: [],
    },
    sections: ["education", "experience", "projects", "skills"].map(newSection),
    unassigned: "",
  };
}
export function preset(density = "Balanced") {
  const i = densities.indexOf(density);
  return {
    density,
    size: [12, 11, 10][i],
    margin: [22, 17, 12][i],
    gap: [18, 12, 6][i],
    leading: [1.45, 1.28, 1.1][i],
  };
}
export const defaultLayout = () => ({
  template: templates[1],
  font: "Liberation Sans",
  accent: "#18334d",
  ...preset(),
});
const headings = new Map(
  Object.entries(sectionNames).map(([k, v]) => [v.toLowerCase(), k]),
);
for (const [s, k] of [
  ["work experience", "experience"],
  ["professional experience", "experience"],
  ["internships", "experience"],
  ["internship experience", "experience"],
  ["academic qualifications", "education"],
  ["education details", "education"],
  ["personal projects", "projects"],
  ["selected projects", "projects"],
  ["skills and tools", "skills"],
  ["technical expertise", "skills"],
  ["objective", "summary"],
  ["career objective", "summary"],
  ["technical skills", "skills"],
  ["professional summary", "summary"],
  ["academic projects", "projects"],
  ["employment", "experience"],
  ["certificates", "certifications"],
])
  headings.set(s, k);
export function parseText(source) {
  const content = blankContent(),
    unknown = [];
  let current,
    active,
    lines = source
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((s) => s.trim())
      .flatMap((line) => {
        const colon = line.indexOf(":");
        if (
          colon > 0 &&
          headings.has(line.slice(0, colon).trim().toLowerCase())
        )
          return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
        return [line];
      })
      .filter(Boolean);
  if (/^(resume|curriculum vitae|cv)$/i.test(lines[0]))
    unknown.push(lines.shift());
  const first = lines[0] || "";
  if (
    /^[\p{L}\p{M}][\p{L}\p{M} .'’-]{1,100}$/u.test(first) &&
    !headings.has(first.toLowerCase())
  )
    content.personal.name = lines.shift();
  for (const line of lines) {
    const type = headings.get(line.replace(/:$/, "").toLowerCase());
    if (type) {
      current = content.sections.find((s) => s.type === type);
      if (!current) {
        current = newSection(type);
        content.sections.push(current);
      }
      active = null;
    } else if (
      !current &&
      !content.personal.email &&
      line.includes("@") &&
      !/^https?:\/\//i.test(line)
    ) {
      const address = line.match(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
      if (!address || address.length > 240) unknown.push(line);
      else {
        content.personal.email = address;
        const rest = line
          .replace(address, "")
          .replace(/^e-?mail\s*:\s*/i, "")
          .replace(/^[\s|•,;]+|[\s|•,;]+$/g, "");
        if (rest) unknown.push(rest);
      }
    } else if (
      !current &&
      /^(?:email|phone|location|headline|name)\s*:/i.test(line)
    ) {
      const [, field, value] = line.match(
        /^(email|phone|location|headline|name)\s*:\s*(.*)$/i,
      );
      if (
        value &&
        value.length <= 240 &&
        !content.personal[field.toLowerCase()]
      )
        content.personal[field.toLowerCase()] = value;
      else unknown.push(line);
    } else if (
      !current &&
      /^https?:\/\/\S+$/i.test(line) &&
      link.safeParse(line).success &&
      content.personal.links.length < 12
    ) {
      content.personal.links.push({ label: "", url: line });
    } else if (current && line.length <= 4000) {
      const named = line.match(
        /^(role|title|project|degree|employer|company|organization|institution|university|location|start|end|url|dates)\s*:\s*(.+)$/i,
      );
      const fields = {
        role: "label",
        title: "label",
        project: "label",
        degree: "label",
        employer: "organization",
        company: "organization",
        organization: "organization",
        institution: "organization",
        university: "organization",
        location: "location",
        start: "start",
        end: "end",
        url: "url",
      };
      const field = named && fields[named[1].toLowerCase()];
      if (
        !active ||
        (field && active[field] && ["label", "organization"].includes(field))
      ) {
        if (current.entries.length >= 80) {
          unknown.push(line);
          continue;
        }
        active = newEntry();
        current.entries.push(active);
      }
      if (
        field &&
        named[2].length <= (field === "url" ? 1500 : 240) &&
        (field !== "url" || link.safeParse(named[2]).success) &&
        !active[field]
      )
        active[field] = named[2];
      else if (
        named?.[1].toLowerCase() === "dates" &&
        !active.start &&
        /^.{1,100}\s+[–—-]\s+.{1,100}$/.test(named[2])
      )
        [active.start, active.end] = named[2].split(/\s+[–—-]\s+/, 2);
      else if (active.bullets.length < 80)
        active.bullets.push(newBullet(line.replace(/^[-•▪]\s+/, "")));
      else unknown.push(line);
    } else unknown.push(line);
  }
  content.unassigned = unknown.join("\n");
  return content;
}
export function evidence(content) {
  return content.sections
    .filter((s) => s.visible)
    .flatMap((s) =>
      s.entries.flatMap((e) =>
        [
          {
            id: e.id,
            section: s.type,
            text: [e.label, e.organization, e.location, e.start, e.end, e.url]
              .filter(Boolean)
              .join(" · "),
          },
          ...e.bullets.map((b) => ({ ...b, section: s.type })),
        ].filter((row) => row.text.trim()),
      ),
    );
}
export function visibleText(content) {
  const p = content.personal;
  return [
    p.name,
    p.headline,
    p.email,
    p.phone,
    p.location,
    ...p.links.map((l) => l.url),
    ...content.sections
      .filter((s) => s.visible && s.entries.length)
      .flatMap((s) => [
        s.title,
        ...evidence({ ...content, sections: [s] }).map((e) => e.text),
      ]),
  ]
    .filter(Boolean)
    .join("\n");
}
export function readiness(content, targetRole = "") {
  const p = content.personal,
    rows = evidence(content),
    text = rows
      .map((r) => r.text)
      .join(" ")
      .toLowerCase();
  const roleWords =
    targetRole.toLowerCase().match(/[\p{L}\p{N}+#]{2,}/gu) || [];
  const checks = [
    [
      25,
      "Structure",
      rows.length > 0 &&
        content.sections.some(
          (s) => s.visible && s.type !== "custom" && s.entries.length,
        ),
      "Add a conventional section with content.",
    ],
    [10, "Contact", Boolean(p.name.trim()), "Add your name."],
    [
      10,
      "Contact",
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email),
      "Add a usable contact email.",
    ],
    [
      20,
      "Role relevance",
      roleWords.length ? roleWords.some((w) => text.includes(w)) : null,
      "Review the evidence for your target role.",
    ],
    [
      15,
      "Evidence",
      rows.some((r) => ["experience", "projects"].includes(r.section)),
      "Describe a project or experience.",
    ],
    [
      10,
      "Clarity",
      /\b(built|made|tested|implemented|created|designed|developed|analyzed|analysed|led)\b/i.test(
        text,
      ),
      "Describe one action you took.",
    ],
    [
      10,
      "Readability",
      rows.length > 0 &&
        rows.every((r) => r.text.length <= 350) &&
        new Set(rows.map((r) => r.text.toLowerCase())).size === rows.length,
      "Review long or repeated entries.",
    ],
  ].map(([weight, category, passed, tip]) => ({
    weight,
    category,
    passed,
    tip,
  }));
  const possible = checks
    .filter((c) => c.passed !== null)
    .reduce((n, c) => n + c.weight, 0);
  const issues = content.sections
    .filter((s) => s.visible)
    .flatMap((s) =>
      s.entries
        .filter(
          (e) =>
            /^\d{4}(-\d{2})?$/.test(e.start) &&
            /^\d{4}(-\d{2})?$/.test(e.end) &&
            e.start > e.end,
        )
        .map((e) => ({
          id: e.id,
          message: "The end date precedes the start. Review both dates.",
        })),
    );
  return {
    rubric: "readiness-1",
    score: Math.round(
      (checks.reduce((n, c) => n + (c.passed ? c.weight : 0), 0) * 100) /
        possible,
    ),
    possible,
    checks,
    issues,
  };
}
