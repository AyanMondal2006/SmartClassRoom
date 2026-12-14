import { SaxesParser } from "saxes";
import { createHash } from "node:crypto";
import { tracks } from "./curriculum.js";
import { safeHttps } from "./validation.js";
import {
  cleanDescription,
  hasSkill,
  keywords,
  jobHash,
  vacancyIdentity,
} from "../career/matching.js";
export const dayMs = 86400000;
const publishers = [
  ...["education", "careers"].map((topic) => ({
    key: "mit-" + topic,
    label:
      topic === "education" ? "MIT News · Education" : "MIT News · Careers",
    url: "https://news.mit.edu/topic/mit" + topic + "-rss.xml",
    hosts: ["news.mit.edu"],
  })),
  {
    key: "mit",
    label: "MIT News · Engineering",
    url: "https://news.mit.edu/rss/school/engineering",
    hosts: ["news.mit.edu"],
  },
  {
    key: "google-india",
    label: "Google India · Company news",
    url: "https://blog.google/intl/en-in/rss/",
    hosts: ["blog.google", "blog.google.com"],
  },
  {
    key: "eia",
    label: "U.S. Energy Information Administration",
    url: "https://www.eia.gov/rss/todayinenergy.xml",
    hosts: ["eia.gov", "www.eia.gov"],
    fallback: ["power"],
  },
];
const defaultBoards = "canonical,graphcore,cloudflare,lunarenergy,dlrgroup";
const companyNames = {
  canonical: "Canonical",
  graphcore: "Graphcore",
  cloudflare: "Cloudflare",
  lunarenergy: "Lunar Energy",
  dlrgroup: "DLR Group",
};
export function feedSources(
  value = process.env.CAREER_JOB_BOARDS?.trim() || defaultBoards,
) {
  const boards = [
    ...new Set(
      value
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (boards.length > 20 || boards.some((b) => !/^[a-z0-9_-]{1,60}$/.test(b)))
    throw new Error(
      "CAREER_JOB_BOARDS accepts up to 20 comma-separated Greenhouse board tokens.",
    );
  const lever = (process.env.CAREER_LEVER_BOARDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (lever.length > 20 || lever.some((b) => !/^[a-z0-9_-]{1,60}$/i.test(b)))
    throw new Error("Invalid Lever board token.");
  const country = process.env.ADZUNA_COUNTRY || "in";
  if (!/^[a-z]{2}$/.test(country)) throw new Error("Invalid Adzuna country.");
  return [
    ...publishers.map((p) => ({ ...p, type: "news" })),
    ...lever.map((b) => ({
      key: "lever-" + b,
      label: b,
      type: "jobs",
      provider: "lever",
      url: "https://api.lever.co/v0/postings/" + b,
    })),
    ...(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY
      ? [
          {
            key: "adzuna-" + country,
            label: "Adzuna",
            type: "jobs",
            provider: "adzuna",
            url: "https://api.adzuna.com/v1/api/jobs/" + country + "/search/1",
          },
        ]
      : []),
    ...boards.map((b) => ({
      key: "gh-" + b,
      label: companyNames[b] || b,
      url: "https://boards-api.greenhouse.io/v1/boards/" + b + "/jobs",
      type: "jobs",
    })),
  ];
}
const normalized = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const topicWords = Object.entries(tracks).map(([id, t]) => [
  id,
  t.terms.map(normalized),
]);
export function matchTopics(value) {
  const words = " " + normalized(value) + " ";
  return topicWords
    .filter(([, terms]) =>
      terms.some((term) => words.includes(" " + term + " ")),
    )
    .map(([id]) => id);
}
const regionalGroups = {
  india: [
    "india",
    "bengaluru",
    "bangalore",
    "hyderabad",
    "pune",
    "mumbai",
    "kolkata",
    "chennai",
    "gurugram",
    "gurgaon",
    "noida",
    "new delhi",
    "ahmedabad",
    "west bengal",
    "karnataka",
    "delhi",
    "coimbatore",
    "trivandrum",
    "kochi",
  ],
  bengaluru: ["bangalore", "bengaluru"],
  kolkata: ["kolkata", "calcutta"],
  "west bengal": ["west bengal", "kolkata", "calcutta"],
  usa: ["united states", "usa", "us"],
  uk: ["united kingdom", "uk"],
  worldwide: ["worldwide", "global remote", "anywhere in the world"],
};
export function matchesRegion(region, location) {
  const area = normalized(region),
    place = " " + normalized(location) + " ";
  if (!area) return true;
  const synonyms = regionalGroups[area] ||
    Object.values(regionalGroups).find(
      (v) => v.length === 2 && v.includes(area),
    ) || [area];
  return [...synonyms, ...regionalGroups.worldwide].some((s) =>
    place.includes(" " + s + " "),
  );
}
const clean = (s, n) =>
  typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "";
const dateOf = (s) =>
  s && Number.isFinite(Date.parse(s)) ? new Date(s) : null;
export function jobItems(source, payload, allRoles = false) {
  if (
    !Array.isArray(payload?.jobs) ||
    (payload.meta?.total != null && payload.meta.total > payload.jobs.length)
  )
    throw new Error("Incomplete employer snapshot");
  const out = [];
  for (const j of payload.jobs) {
    if (!j || !j.id || typeof j.title !== "string")
      throw new Error("Invalid employer record");
    const title = clean(j.title, 400),
      loc = clean(j.location?.name, 250);
    if (!safeHttps(j.absolute_url)) continue;
    const senior =
      /\b(senior|sr\.?|staff|principal|director|lead|head|manager|vice president)\b/i.test(
        title,
      );
    const intern =
      /\b(intern(s|ship|ships)?|co[- ]?op|apprentice(ship)?|placement (student|year))\b/i.test(
        title,
      );
    const junior =
      /\b(junior|jr|graduate|new grad|entry[- ]level|trainee|early career|associate|engineer (i|1)|engineer[, -]+graduate)\b/i.test(
        title,
      );
    if (!allRoles && ((!intern && !junior) || senior)) continue;
    const topics = matchTopics(
      title + " " + (j.departments || []).map((d) => d.name).join(" "),
    );
    if (!allRoles && !topics.length) continue;
    const skillWords = [
      ...new Set([
        "Python",
        "SQL",
        "React",
        "JavaScript",
        "Java",
        "C++",
        "Figma",
        "Excel",
        "Git",
        "Verilog",
        "MATLAB",
        "AutoCAD",
        ...topics.flatMap((id) => tracks[id].skills),
      ]),
    ];
    const skillText = (s) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}+#]+/gu, " ")
        .trim();
    const description =
      " " +
      skillText(
        [
          title,
          j.content || "",
          ...(j.departments || []).map((d) => d.name),
        ].join(" "),
      ) +
      " ";
    const skills = skillWords.filter((skill) =>
      description.includes(" " + skillText(skill) + " "),
    );
    const body = cleanDescription(j.content);
    const row = {
      kind: intern ? "internship" : "job",
      source: source.key,
      publisher: clean(j.company || source.label, 100),
      externalId: String(j.id),
      title,
      location: loc,
      skills: [
        ...new Set([
          ...skills,
          ...keywords.filter((s) => hasSkill(title + " " + body, s)),
        ]),
      ],
      description: body,
      descriptionCoverage:
        j.coverage || (body ? "employer description" : "listing metadata only"),
      experience: senior
        ? "Senior"
        : intern
          ? "Internship"
          : junior
            ? "Entry level"
            : null,
      workMode:
        j.workMode ||
        (/\bhybrid\b/i.test(loc)
          ? "Hybrid"
          : /\bremote\b/i.test(loc)
            ? "Remote"
            : null),
      employmentType: j.employmentType || null,
      salary: j.salary || undefined,
      guidanceEligible: !senior && (intern || junior) && topics.length > 0,
      url: j.absolute_url,
      topics,
      publishedAt: dateOf(j.first_published),
    };
    row.contentHash = jobHash(row);
    row.identityKey = vacancyIdentity(row);
    out.push(row);
  }
  return out;
}
export function newsItems(source, xml, now = new Date()) {
  const parser = new SaxesParser(),
    rows = [],
    stack = [];
  let item = null,
    field = "",
    value = "",
    root = "";
  parser.on("doctype", () => {
    throw new Error("Unexpected feed document type");
  });
  parser.on("opentag", (tag) => {
    const name = tag.name.toLowerCase();
    if (!root) root = name;
    stack.push(name);
    if (name === "item") {
      item = {};
      return;
    }
    if (
      item &&
      stack.at(-2) === "item" &&
      [
        "title",
        "link",
        "pubdate",
        "dc:date",
        "category",
        "description",
      ].includes(name)
    ) {
      field = name;
      value = "";
    }
  });
  const addText = (s) => {
    if (field && value.length < 7000) value += s.slice(0, 7000 - value.length);
  };
  parser.on("text", addText);
  parser.on("cdata", addText);
  parser.on("closetag", (tag) => {
    const name = tag.name.toLowerCase();
    if (item && name === field) {
      item[field] = ((item[field] || "") + " " + value).trim();
      field = "";
    }
    if (name === "item" && item) {
      rows.push(item);
      item = null;
    }
    stack.pop();
  });
  parser.write(xml).close();
  if (!["rss", "rdf:rdf"].includes(root))
    throw new Error("Unexpected news feed format");
  return rows.flatMap((row) => {
    const title = clean(row.title, 400),
      publishedAt = dateOf(row.pubdate || row["dc:date"]);
    if (
      !title ||
      !publishedAt ||
      publishedAt < now - 45 * dayMs ||
      +publishedAt > +now + 3600000
    )
      return [];
    let url;
    try {
      url = new URL(row.link);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        !source.hosts.includes(url.hostname)
      )
        return [];
      url.protocol = "https:";
    } catch {
      return [];
    }
    if (!safeHttps(url.href)) return [];
    const topics = [
      ...new Set([
        ...(source.fallback || []),
        ...matchTopics(
          [
            title,
            row.category,
            (row.description || "").replace(/<[^>]*>/g, " ").slice(0, 900),
          ].join(" "),
        ),
      ]),
    ];
    if (!topics.length) return [];
    return [
      {
        kind: "news",
        source: source.key,
        publisher: source.label,
        externalId: createHash("sha256").update(url.href).digest("hex"),
        title,
        url: url.href,
        topics,
        publishedAt,
      },
    ];
  });
}
export async function fetchSource(source, now = new Date(), request = fetch) {
  if (source.provider === "lever") {
    const jobs = [];
    for (let skip = 0; skip < 4000; skip += 100) {
      const url = new URL(source.url);
      url.search = new URLSearchParams({
        mode: "json",
        limit: "100",
        skip: String(skip),
      });
      const page = JSON.parse(
        await readFeed(source, url.href, request, 5000000),
      );
      if (!Array.isArray(page)) throw new Error("Incomplete Lever snapshot");
      jobs.push(
        ...page.map((j) => ({
          id: j.id,
          title: j.text,
          absolute_url: j.hostedUrl || j.applyUrl,
          location: { name: j.categories?.location },
          content: [
            j.descriptionPlain,
            ...(j.lists || []).flatMap((l) => [l.text, l.content]),
            j.additionalPlain,
          ]
            .filter(Boolean)
            .join("\n"),
          employmentType: j.categories?.commitment,
          workMode: {
            remote: "Remote",
            hybrid: "Hybrid",
            "on-site": "On-site",
          }[j.workplaceType],
          salary: j.salaryRange
            ? {
                min: j.salaryRange.min,
                max: j.salaryRange.max,
                currency: j.salaryRange.currency,
                period: j.salaryRange.interval,
              }
            : null,
        })),
      );
      if (page.length < 100) return jobItems(source, { jobs }, true);
    }
    throw new Error("Lever snapshot exceeds pagination limit");
  }
  if (source.provider === "adzuna") {
    const url = new URL(source.url);
    url.search = new URLSearchParams({
      app_id: process.env.ADZUNA_APP_ID,
      app_key: process.env.ADZUNA_APP_KEY,
      results_per_page: "50",
      sort_by: "date",
    });
    const payload = JSON.parse(
      await readFeed(source, url.href, request, 3000000),
    );
    if (!Array.isArray(payload.results))
      throw new Error("Invalid aggregator results");
    return jobItems(
      source,
      {
        jobs: payload.results.map((j) => ({
          id: j.id,
          title: j.title,
          company: j.company?.display_name,
          absolute_url: j.redirect_url,
          location: { name: j.location?.display_name },
          content: j.description,
          coverage: "aggregator excerpt",
          first_published: j.created,
          employmentType: j.contract_type,
        })),
      },
      true,
    );
  }
  if (source.type === "jobs") {
    const url = new URL(source.url);
    url.searchParams.set("content", "true");
    try {
      return jobItems(
        source,
        JSON.parse(await readFeed(source, url.href, request, 12_000_000)),
        true,
      );
    } catch (error) {
      if (error.message !== "Feed exceeds size limit") throw error;
      return jobItems(
        source,
        JSON.parse(await readFeed(source, source.url, request, 5_000_000)),
        true,
      );
    }
  }
  return newsItems(
    source,
    await readFeed(source, source.url, request, 5_000_000),
    now,
  );
}
async function readFeed(source, url, request, maxBytes) {
  const response = await request(url, {
    signal: AbortSignal.timeout(12000),
    headers: {
      "User-Agent": "SmartClassroom/1.1 (college learning feeds)",
      Accept:
        source.type === "jobs"
          ? "application/json"
          : "application/rss+xml, application/xml, text/xml",
    },
  });
  if (!response.ok)
    throw new Error("Upstream returned HTTP " + response.status);
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > maxBytes) throw new Error("Feed exceeds size limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
