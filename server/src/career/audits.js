import { Router } from "express";
import { z } from "zod";
import { ProfileAudit, CareerTask } from "./models.js";
import {
  owned,
  revision,
  objectId,
  digest,
  transaction,
  preferences,
} from "./resumes.js";
import { evidence } from "../../../shared/resume.js";
import { asyncHandler as a, assert } from "../utils/errors.js";
import { validate, validateIds } from "../middleware/validate.js";
const labels = {
  headline: "Headline",
  about: "About",
  experience: "Experience",
  education: "Education",
  skills: "Skills",
};
const weights = {
  headline: 25,
  about: 25,
  experience: 30,
  education: 10,
  skills: 10,
};
export function linkedinAudit(text, role) {
  const fields = Object.fromEntries(Object.keys(labels).map((k) => [k, ""]));
  const observed = new Set();
  let key = "headline";
  for (const line of text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)) {
    const heading = line.match(
      /^(headline|about|summary|experience|education|skills|top skills)\s*(?::\s*(.*)|$)/i,
    );
    if (heading) {
      key = heading[1]
        .toLowerCase()
        .replace("summary", "about")
        .replace("top skills", "skills");
      observed.add(key);
      if (heading[2]) fields[key] += (fields[key] ? "\n" : "") + heading[2];
    } else {
      observed.add(key);
      fields[key] += (fields[key] ? "\n" : "") + line;
    }
  }
  const sections = Object.entries(fields).map(([id, value]) => ({
    id,
    title: labels[id],
    excerpt: value,
    available: Boolean(value),
    presence: value ? "Supplied" : observed.has(id) ? "Empty" : "Unavailable",
  }));
  const supplied = sections.filter((s) => s.available);
  const possible = supplied.reduce((n, s) => n + weights[s.id], 0);
  const checks = {
    headline: fields.headline.length >= 8,
    about: fields.about.split(/\s+/).length >= 10,
    experience:
      /\b(built|led|designed|tested|created|managed|developed|implemented)\b/i.test(
        fields.experience,
      ),
    education: Boolean(fields.education),
    skills: Boolean(fields.skills),
  };
  const score = possible
    ? Math.round(
        (100 *
          supplied.reduce(
            (n, s) => n + (checks[s.id] ? weights[s.id] : 0),
            0,
          )) /
          possible,
      )
    : null;
  return {
    status: possible === 100 ? "complete" : "partial",
    coverage: supplied.length + "/5 supplied sections",
    scope: supplied.map((s) => s.id).join(","),
    score,
    sections,
    suggestions: {
      headline: [
        fields.headline.split("\n")[0],
        role && !fields.headline.toLowerCase().includes(role.toLowerCase())
          ? "Interested in " + role
          : "",
      ]
        .filter(Boolean)
        .join(" | "),
      about: [fields.about, fields.experience.split("\n")[0]]
        .filter(Boolean)
        .join("\n\n"),
    },
    findings: sections
      .filter((s) => !checks[s.id])
      .map((s) => ({
        source: s.title,
        evidence: s.excerpt || "Section unavailable in the supplied snapshot.",
        action: s.available
          ? "Add a specific example to " + s.title + "."
          : "Supply the " + s.title + " section for review.",
        impact: s.id === "experience" ? "High" : "Medium",
        minutes: 15,
      })),
    targetTerms: (
      role.toLowerCase().match(/[\p{L}\p{N}+#]{2,}/gu) || []
    ).filter((w) => text.toLowerCase().includes(w)),
  };
}
export function profileName(url, kind) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.search ||
    u.hash
  )
    return null;
  if (kind === "github" && u.hostname === "github.com")
    return /^\/([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)\/?$/i.exec(u.pathname)?.[1];
  if (
    kind === "linkedin" &&
    ["linkedin.com", "www.linkedin.com"].includes(u.hostname)
  )
    return /^\/in\/([\w%-]+)\/?$/.exec(u.pathname)?.[1];
  return null;
}
export async function githubAudit(name, request = fetch) {
  let retryAt = null,
    stopped = false,
    partial = false;
  const deadline = Date.now() + 22000;
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "SmartClassroom-career",
  };
  if (process.env.GITHUB_TOKEN)
    headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  async function get(path, body) {
    if (stopped || Date.now() >= deadline) {
      partial = true;
      return null;
    }
    try {
      const r = await request("https://api.github.com" + path, {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(
          Math.max(1, Math.min(deadline - Date.now(), 4500)),
        ),
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      });
      if (!r.ok) {
        if (r.status === 403 || r.status === 429) {
          stopped = true;
          const epoch = Number(r.headers.get("x-ratelimit-reset"));
          if (epoch > 0 && epoch < 1e11)
            retryAt = new Date(epoch * 1000).toISOString();
        }
        partial = true;
        return null;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of r.body) {
        size += chunk.length;
        if (size > 1800000) throw Error("Response too large");
        chunks.push(chunk);
      }
      return JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      partial = true;
      return null;
    }
  }
  const user = await get("/users/" + name);
  let pinned = [],
    contributions = null;
  if (user && process.env.GITHUB_TOKEN) {
    const data = await get("/graphql", {
      query:
        "query CareerPublic($login:String!){user(login:$login){pinnedItems(first:6,types:REPOSITORY){nodes{... on Repository{name isPrivate isFork isArchived owner{login}}}} contributionsCollection{startedAt endedAt contributionCalendar{totalContributions}}}}",
      variables: { login: user.login },
    });
    const info = data?.data?.user;
    if (info) {
      pinned = (info.pinnedItems?.nodes || [])
        .filter(
          (r) =>
            !r.isPrivate &&
            !r.isFork &&
            !r.isArchived &&
            r.owner.login === user.login,
        )
        .map((r) => r.name);
      const c = info.contributionsCollection;
      if (c)
        contributions = {
          from: c.startedAt,
          to: c.endedAt,
          visibleCount: c.contributionCalendar?.totalContributions,
        };
    } else partial = true;
  }
  const repos = [];
  if (user)
    for (let page = 1; page <= 2; page++) {
      const items = await get(
        "/users/" +
          name +
          "/repos?type=owner&sort=pushed&per_page=30&page=" +
          page,
      );
      if (!Array.isArray(items)) break;
      repos.push(...items.filter((r) => r.private === false));
      if (items.length < 30) break;
      if (page === 2) partial = true;
    }
  const eligible = repos
    .filter(
      (r) =>
        !r.fork &&
        !r.archived &&
        /^[\w.-]+$/.test(r.name) &&
        r.owner?.login?.toLowerCase() === (user?.login || name).toLowerCase(),
    )
    .sort(
      (a, b) =>
        Number(pinned.includes(b.name)) - Number(pinned.includes(a.name)),
    );
  const inspected = [],
    findings = [];
  for (const repo of eligible.slice(0, 6)) {
    if (stopped) break;
    const prefix =
      "/repos/" +
      encodeURIComponent(user.login) +
      "/" +
      encodeURIComponent(repo.name);
    const rev = await get(
      prefix + "/commits/" + encodeURIComponent(repo.default_branch),
    );
    if (!rev?.commit?.tree?.sha) continue;
    const tree = await get(
      prefix +
        "/git/trees/" +
        encodeURIComponent(rev.commit.tree.sha) +
        "?recursive=1",
    );
    if (!Array.isArray(tree?.tree)) continue;
    if (tree.truncated) partial = true;
    const paths = tree.tree.filter((x) => x.type === "blob").map((x) => x.path),
      readme = paths.find((p) => /^readme(?:\.\w+)?$/i.test(p));
    const tests = paths.find((p) =>
      /(?:^|\/)(tests?\/|spec\/)|\.(test|spec)\./i.test(p),
    );
    let readmeText = "";
    if (readme) {
      const file = await get(
        prefix + "/readme?ref=" + encodeURIComponent(rev.sha),
      );
      if (file?.encoding === "base64")
        readmeText = Buffer.from(file.content, "base64")
          .toString()
          .slice(0, 6000);
    }
    const url =
      "https://github.com/" +
      encodeURIComponent(user.login) +
      "/" +
      encodeURIComponent(repo.name) +
      "/tree/" +
      encodeURIComponent(rev.sha);
    inspected.push({
      name: repo.name,
      url,
      commit: rev.sha,
      pinned: pinned.includes(repo.name),
      readme: readme || null,
      tests: tests || null,
      language: repo.language || null,
      manifest:
        paths.find((p) =>
          /^(package\.json|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml)$/i.test(
            p,
          ),
        ) || null,
      setup: /install|getting started|quickstart|setup/i.test(readmeText),
      activity: repo.pushed_at,
      description: String(repo.description || "").slice(0, 300),
      truncated: Boolean(tree.truncated),
    });
    if (!tests || !readme)
      findings.push({
        source: repo.name,
        evidence:
          "Inspected " +
          rev.sha.slice(0, 10) +
          (tree.truncated ? " (partial tree)" : ""),
        url,
        action: !readme
          ? "Document setup and one successful run."
          : "Add a repeatable test and its run command.",
        impact: "High",
        minutes: 30,
      });
  }
  const score = inspected.length
    ? Math.round(
        inspected.reduce(
          (s, r) =>
            s +
            25 * Number(!!r.tests) +
            25 * Number(!!r.readme) +
            25 * Number(r.setup) +
            25 * Number(!!r.description),
          0,
        ) / inspected.length,
      )
    : null;
  return {
    status: !user
      ? "unavailable"
      : partial || eligible.length > inspected.length
        ? "partial"
        : "complete",
    scope:
      "public owned non-archived repositories; up to 60 listed and 6 inspected",
    coverage:
      inspected.length +
      " inspected / " +
      repos.length +
      " public repositories listed",
    score,
    inspected,
    findings,
    retryAt,
    contributions,
  };
}
const auditSchema = z.strictObject({
  kind: z.enum(["github", "linkedin"]),
  url: z.string().max(500).default(""),
  text: z.string().max(32000).default(""),
  role: z.string().trim().max(120).default(""),
  resumeId: objectId.optional(),
  revision: revision.optional(),
  fresh: z.boolean().default(false),
});
export const auditRoutes = Router();
auditRoutes.param("id", (req, res, next) => validateIds(req, res, next));
auditRoutes.get(
  "/audits",
  a(async (req, res) =>
    res.json({
      items: await ProfileAudit.find({ owner: req.user._id })
        .sort({ _id: -1 })
        .limit(60)
        .select(
          "role rubric kind source revision createdAt result.score result.scope result.coverage result.status",
        )
        .lean(),
    }),
  ),
);
auditRoutes.get(
  "/audits/:id",
  a(async (req, res) => {
    const audit = await ProfileAudit.findOne({
      owner: req.user._id,
      _id: req.params.id,
    }).lean();
    assert(audit, 404, "Audit unavailable.");
    res.json({ audit });
  }),
);
auditRoutes.delete(
  "/audits/:id",
  a(async (req, res) => {
    const { Entry } = await import("../workspace/models.js");
    await transaction(async (session) => {
      const owner = req.user._id;
      await ProfileAudit.deleteOne({ owner, _id: req.params.id }, { session });
      await CareerTask.deleteMany(
        { owner, "payload.auditId": req.params.id },
        { session },
      );
      await ProfileAudit.updateMany(
        { owner, "result.crossProfile.otherAudit": req.params.id },
        { $unset: { "result.crossProfile": 1 } },
        { session },
      );
      await Entry.deleteMany(
        { student: owner, kind: "career-chat", "data.auditId": req.params.id },
        { session },
      );
    });
    res.sendStatus(204);
  }),
);
auditRoutes.post(
  "/audits",
  validate(auditSchema),
  a(async (req, res) => {
    const b = req.body,
      owner = req.user._id,
      name = profileName(b.url, b.kind);
    assert(
      b.kind === "github" ? name : !b.url || name,
      422,
      "Enter a canonical profile URL for the selected service.",
    );
    if (b.kind === "linkedin")
      assert(
        b.text.trim().length >= 20,
        422,
        "Paste your profile sections or import and review your LinkedIn PDF.",
      );
    const doc = b.resumeId ? await owned(owner, b.resumeId) : null;
    if (b.revision)
      assert(
        doc?.revision === b.revision,
        409,
        "Select the current resume revision.",
      );
    const rubric = "profile-1",
      inputHash = digest([
        rubric,
        b.kind,
        b.url,
        b.text,
        b.role,
        doc?._id,
        doc?.revision,
      ]);
    if (!b.fresh) {
      const old = await ProfileAudit.findOne({
        owner,
        inputHash,
        ...(b.kind === "github"
          ? {
              createdAt: { $gte: new Date(Date.now() - 3600000) },
              "result.status": "complete",
            }
          : {}),
      }).sort({ _id: -1 });
      if (old) return res.json({ audit: old });
    }
    const result =
      b.kind === "linkedin"
        ? linkedinAudit(b.text, b.role)
        : await githubAudit(name);
    if (doc) {
      const rows = evidence(doc.content),
        source =
          b.kind === "linkedin"
            ? b.text
            : result.inspected
                .map((r) => [r.name, r.description, r.language].join(" "))
                .join("\n");
      result.alignment = rows
        .filter((r) => ["projects", "experience"].includes(r.section))
        .slice(0, 12)
        .map((r) => ({
          entryId: r.id,
          excerpt: r.text,
          observation: source.toLowerCase().includes(r.text.toLowerCase())
            ? "Exact text found in snapshot"
            : "Review this claim against the snapshot",
        }));
      result.additionalProjects = (result.inspected || [])
        .filter(
          (repo) =>
            !rows.some((r) =>
              r.text.toLowerCase().includes(repo.name.toLowerCase()),
            ),
        )
        .map((r) => ({ name: r.name, url: r.url }));
      const other = await ProfileAudit.findOne({
        owner,
        kind: b.kind === "linkedin" ? "github" : "linkedin",
        role: b.role,
        resume: doc._id,
        revision: doc.revision,
      })
        .sort({ _id: -1 })
        .lean();
      if (other) {
        const linked = b.kind === "linkedin" ? result : other.result,
          git = b.kind === "github" ? result : other.result;
        const linkedinText = linked.sections
          .map((s) => s.excerpt)
          .join("\n")
          .toLowerCase();
        result.crossProfile = {
          otherKind: other.kind,
          otherAudit: String(other._id),
          otherCaptured: other.createdAt,
          revision: doc.revision,
          projects: git.inspected.map((r) => ({
            name: r.name,
            url: r.url,
            inResume: rows.some((e) =>
              e.text.toLowerCase().includes(r.name.toLowerCase()),
            ),
            inLinkedIn: linkedinText.includes(r.name.toLowerCase()),
          })),
        };
      }
      if (b.kind === "linkedin") {
        const experience =
          result.sections.find((s) => s.id === "experience")?.excerpt || "";
        for (const s of doc.content.sections.filter(
          (s) => s.visible && s.type === "experience",
        ))
          for (const e of s.entries) {
            if (!e.organization || !experience) continue;
            const lines = experience.split("\n"),
              idx = lines.findIndex((l) =>
                l.toLowerCase().includes(e.organization.toLowerCase()),
              );
            if (idx < 0) continue;
            const excerpt = lines
                .slice(Math.max(0, idx - 1), idx + 3)
                .join(" "),
              years = excerpt.match(/\b(?:19|20)\d{2}\b/g) || [],
              expected =
                [e.start, e.end].join(" ").match(/\b(?:19|20)\d{2}\b/g) || [];
            if (years.length && expected.some((y) => !years.includes(y)))
              result.findings.push({
                source: e.organization,
                evidence:
                  "Resume " +
                  [e.start, e.end].join(" – ") +
                  " / supplied profile: " +
                  excerpt,
                entryId: e.id,
                action: "Compare these dates and confirm the current record.",
                impact: "High",
                minutes: 10,
              });
          }
      }
    }
    const audit = await transaction(async (session) => {
      await preferences(owner, session);
      if (doc) await owned(owner, doc._id, session);
      const [record] = await ProfileAudit.create(
        [
          {
            owner,
            kind: b.kind,
            source: b.url,
            role: b.role,
            resume: doc?._id,
            revision: doc?.revision,
            inputHash,
            rubric,
            result,
          },
        ],
        { session },
      );
      return record;
    });
    res.status(201).json({ audit });
  }),
);
