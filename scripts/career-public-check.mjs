import { randomUUID } from "node:crypto";
// This read-only smoke uses public endpoints and never connects to the application's database.
Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: randomUUID(),
  QR_SECRET: randomUUID(),
  GITHUB_TOKEN: "",
  YOUTUBE_API_KEY: "",
  OPENAI_API_KEY: "",
  GEMINI_API_KEY: "",
  ADZUNA_APP_ID: "",
  ADZUNA_APP_KEY: "",
});
const { githubAudit } = await import("../server/src/career/audits.js");
const { fetchSource } = await import("../server/src/guidance/feeds.js");
const { recommendations } = await import("../server/src/career/learning.js");
const { tracks } = await import("../server/src/guidance/curriculum.js");
const checks = [
  [
    "Greenhouse",
    async () => {
      const jobs = await fetchSource({
        key: "gh-graphcore",
        label: "Graphcore",
        type: "jobs",
        url: "https://boards-api.greenhouse.io/v1/boards/graphcore/jobs",
      });
      return (
        jobs.length +
        " listings, " +
        jobs.filter((j) => j.description).length +
        " with description"
      );
    },
  ],
  [
    "Lever",
    async () => {
      const jobs = await fetchSource({
        key: "lever-palantir",
        label: "Palantir",
        type: "jobs",
        provider: "lever",
        url: "https://api.lever.co/v0/postings/palantir",
      });
      return (
        jobs.length +
        " listings, " +
        jobs.filter((j) => j.description).length +
        " with description"
      );
    },
  ],
  [
    "GitHub",
    async () => {
      const a = await githubAudit("octocat");
      if (a.status === "unavailable")
        throw Error(
          "Public API unavailable" + (a.retryAt ? " until " + a.retryAt : ""),
        );
      return a.status + " · " + a.coverage;
    },
  ],
  [
    "YouTube",
    async () => {
      const resources = new Map();
      for (const topic of ["AI/ML", "SQL", ...Object.keys(tracks)]) {
        const r = await recommendations({
          topic,
          level: "Beginner",
          language: "any",
          hours: 3,
        });
        for (const item of r.items) resources.set(item.id, item);
      }
      let ok = 0;
      const failed = [];
      for (const entry of resources.values()) {
        const url = new URL("https://www.youtube.com/oembed");
        url.search = new URLSearchParams({ url: entry.url, format: "json" });
        const response = await fetch(url, {
          signal: AbortSignal.timeout(6500),
        });
        if (response.ok && (await response.json()).title) ok++;
        else failed.push(entry.id + " HTTP " + response.status);
      }
      if (failed.length)
        throw Error(
          ok +
            "/" +
            resources.size +
            " public entries resolved · " +
            failed.join(", "),
        );
      return (
        ok +
        "/" +
        resources.size +
        " curated public links resolved through oEmbed"
      );
    },
  ],
];
for (const [label, check] of checks) {
  try {
    console.log(label + " · " + (await check()));
  } catch (error) {
    process.exitCode = 1;
    console.error(label + " · " + error.message);
  }
}
