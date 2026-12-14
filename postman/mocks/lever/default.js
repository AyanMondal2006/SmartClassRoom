const http = require("node:http");
// Synthetic public-board fixtures for complete and interrupted provider snapshots.
http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    res.setHeader("Content-Type", "application/json");
    if (
      req.method !== "GET" ||
      !["/v0/postings/example", "/v0/postings/interrupted"].includes(
        url.pathname,
      )
    ) {
      res.writeHead(501);
      return res.end(JSON.stringify({ error: "Unmodeled route" }));
    }
    const interrupted = url.pathname.endsWith("/interrupted");
    if (interrupted && url.searchParams.get("skip") !== "0") {
      res.writeHead(503);
      return res.end(JSON.stringify({ error: "Synthetic provider outage" }));
    }
    const items = Array.from({ length: interrupted ? 100 : 2 }, (_, i) => ({
      id: "sample-" + i,
      text: "Software Intern",
      hostedUrl: "https://jobs.lever.co/example/sample-" + i,
      categories: { location: "Kolkata, India", commitment: "Internship" },
      descriptionPlain:
        "Write Python and SQL for a synthetic reporting service.",
      workplaceType: "hybrid",
    }));
    res.end(JSON.stringify(items));
  })
  .listen(process.env.PORT || 4500);
