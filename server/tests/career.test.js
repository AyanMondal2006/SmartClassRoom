import { fileURLToPath } from "node:url";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import JSZip from "jszip";
Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: "career-test-only-session-secret-over-32",
  QR_SECRET: "career-test-only-qr-secret-over-32",
  AI_BASE_URL: "https://api.openai.com/v1",
  AI_MODEL: "gpt-4.1-mini",
  AI_ENABLED: "false",
  GEMINI_API_KEY: "",
  OPENAI_API_KEY: "",
  YOUTUBE_API_KEY: "",
  GITHUB_TOKEN: "",
  REDIS_URL: "",
  STORAGE_DRIVER: "local",
});
const { createApp } = await import("../src/app.js");
const { ensureIndexes, User, CareerItem } =
  await import("../src/models/index.js");
const { CareerTask, ResumeVersion } = await import("../src/career/models.js");
const { Entry } = await import("../src/workspace/models.js");
const { processTask } = await import("../src/career/tasks.js");
const { extractDocument, exportPdf, chromePath } =
  await import("../src/career/documents.js");
const {
  parseText,
  defaultLayout,
  blankContent,
  newBullet,
  newEntry,
  templates,
} = await import("../../shared/resume.js");
const { githubAudit } = await import("../src/career/audits.js");
const { recommendations } = await import("../src/career/learning.js");
const { fetchSource } = await import("../src/guidance/feeds.js");
const app = createApp(),
  pass = "Test-Workspace-2026!";
let mongo, one, two, admin;
const uri = "/api/career";
async function account(name, role = "student") {
  const agent = request.agent(app),
    email = name + "@example.test";
  const r = await agent
    .post("/api/auth/register")
    .send({ email, name, password: pass })
    .expect(201);
  if (role !== "student")
    await User.updateOne({ _id: r.body.user._id }, { $set: { role } });
  return { agent, id: r.body.user._id, csrf: r.body.csrfToken };
}
const write = (who, method, path, payload) =>
  who.agent[method](uri + path)
    .set("x-csrf-token", who.csrf)
    .send(payload ?? {});
const get = (who, path) => who.agent.get(uri + path);
async function create(who, content = blankContent(), title = "Campus resume") {
  return (
    await write(who, "post", "/resumes", {
      title,
      content,
      layout: defaultLayout(),
    }).expect(201)
  ).body.resume;
}
async function opening(extra = {}) {
  return CareerItem.create({
    source: "gh-fixture",
    publisher: "Example employer",
    externalId: randomUUID(),
    kind: "internship",
    title: "Backend intern",
    url: "https://jobs.example.test/1",
    topics: ["software"],
    description: "Build services using React.js and SQL.",
    skills: ["React", "SQL"],
    location: "Kolkata",
    experience: "Internship",
    firstSeenAt: new Date(),
    lastSeenAt: new Date(),
    active: true,
    ...extra,
  });
}
before(
  async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: {
        count: 1,
        storageEngine: "wiredTiger",
        args: process.platform === "win32" ? [] : ["--nounixsocket"],
      },
    });
    await mongoose.connect(mongo.getUri("career_test"));
    await ensureIndexes();
    [one, two, admin] = await Promise.all([
      account("First"),
      account("Second"),
      account("Moderator", "admin"),
    ]);
  },
  { timeout: 150000 },
);
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
test("public check discards input and never creates a private document or task", async () => {
  const count = await CareerTask.countDocuments();
  const r = await request(app)
    .post("/api/public/resume-check")
    .field("text", "Zoë Li\nzoe@example.test\nProjects\nBuilt a planner.")
    .expect(200);
  assert.equal(r.body.analysis.rubric, "readiness-1");
  assert.equal(r.body.analysis.possible, 80);
  assert.equal(JSON.stringify(r.body).includes("zoe@example"), false);
  assert.equal(await CareerTask.countDocuments(), count);
  await request(app)
    .get(uri + "/resumes")
    .expect(401);
  await one.agent
    .post(uri + "/resumes")
    .send({})
    .expect(403);
  await get(admin, "/resumes").expect(403);
});
test("legacy text migrates once; copies, primary selection and deletion are owner scoped", async () => {
  const text = "Legacy Name\n\nEducation\nProjects\nBuilt a tool.";
  const old = await Entry.create({
    student: one.id,
    kind: "resume",
    data: { title: "Old", template: "Compact", text },
  });
  const [a, b] = await Promise.all([
    get(one, "/resumes").expect(200),
    get(one, "/resumes").expect(200),
  ]);
  for (const r of [a, b]) assert.equal(r.body.primary, String(old._id));
  assert.equal(
    (await one.agent.get("/api/workspace/entries/resume")).body.items[0].data
      .text,
    text,
  );
  const copy = (
    await write(one, "post", "/resumes", {
      sourceId: String(old._id),
      sourceRevision: 1,
    }).expect(201)
  ).body.resume;
  await write(two, "post", "/resumes", { sourceId: copy._id }).expect(404);
  await write(two, "put", "/preferences/primary-resume", {
    resumeId: copy._id,
  }).expect(404);
  await write(one, "put", "/preferences/primary-resume", {
    resumeId: copy._id,
  }).expect(204);
  await write(two, "delete", "/resumes/" + copy._id).expect(404);
  await write(one, "delete", "/resumes/" + copy._id).expect(204);
  assert.equal((await get(one, "/resumes")).body.primary, String(old._id));
  assert.equal(await ResumeVersion.countDocuments({ resume: copy._id }), 0);
});
test("an older release sees the current primary and its edits become a new immutable revision on upgrade", async () => {
  const who = await account("Migration");
  const original = await create(
    who,
    parseText(
      "Robin Ray\nrobin@example.test\nProjects\nBuilt a small planner.",
    ),
  );
  await write(who, "patch", "/resumes/" + original._id, {
    title: "Updated title",
    expectedRevision: 1,
    mutationId: randomUUID(),
  }).expect(200);
  const oldRecord = await Entry.findOne({
    student: who.id,
    kind: "resume",
  }).lean();
  assert.equal(oldRecord.data.title, "Updated title");
  assert(oldRecord.data.text.includes("planner"));
  assert.equal(oldRecord.mirrorRevision, 2);
  await Entry.updateOne(
    { _id: oldRecord._id },
    {
      $set: {
        "data.text":
          "Robin Ray\nrobin@example.test\nProjects\nAdded an export while using the older release.",
      },
    },
  );
  const list = (await get(who, "/resumes").expect(200)).body;
  assert.equal(list.items.length, 1);
  assert.equal(list.primary, original._id);
  assert.equal(list.items[0].revision, 3);
  assert(
    (await get(who, "/resumes/" + original._id)).body.resume.content.sections
      .flatMap((s) => s.entries.flatMap((e) => e.bullets))
      .some((b) => b.text.includes("older release")),
  );
  await get(who, "/resumes").expect(200);
  assert.equal(await ResumeVersion.countDocuments({ resume: original._id }), 3);
});
test("simultaneous saves keep one winner, retries are idempotent and stale work reports conflict", async () => {
  const d = await create(one),
    url = "/resumes/" + d._id;
  const inputs = ["First tab", "Second tab"].map((title) => ({
    title,
    expectedRevision: 1,
    mutationId: randomUUID(),
  }));
  const results = await Promise.all(
    inputs.map((p) => write(one, "patch", url, p)),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const index = results.findIndex((r) => r.status === 200);
  assert.equal(
    (await write(one, "patch", url, inputs[index]).expect(200)).body.resume
      .revision,
    2,
  );
  assert.equal(results[1 - index].body.error.code, "VERSION_CONFLICT");
  assert.equal((await get(one, url)).body.resume.title, inputs[index].title);
  await get(two, url).expect(404);
  await write(two, "patch", url, inputs[index]).expect(404);
  assert.equal(await ResumeVersion.countDocuments({ resume: d._id }), 2);
});
test("job filters, evidence changes, exact-description tailoring and the submitted revision survive closure", async () => {
  const content = parseText(
      "Student Name\nProjects\nI made a React.js planner.",
    ),
    d = await create(two, content),
    j = await opening();
  const url = "/jobs/" + j._id,
    ctx = "?resumeId=" + d._id;
  const detail = (await get(two, url + ctx).expect(200)).body;
  assert.equal(detail.fit.score, 50);
  assert.equal(detail.fit.matched[0].skill, "React");
  await get(one, url + ctx).expect(404);
  assert(
    !(await get(two, "/jobs" + ctx + "&days=1")).body.items.some(
      (x) => x._id === String(j._id),
    ),
  );
  assert(
    (await get(two, "/jobs" + ctx + "&q=React&minFit=50")).body.items.some(
      (x) => x._id === String(j._id),
    ),
  );
  const payload = {
    kind: "tailor",
    resumeId: d._id,
    baseRevision: 1,
    jobId: String(j._id),
    jobHash: detail.job.contentHash,
  };
  assert.equal(
    (await write(two, "post", "/ai/actions", payload).expect(200)).body
      .description,
    j.description,
  );
  const transition = {
    status: "Applied",
    resumeId: d._id,
    revision: 1,
    jobHash: detail.job.contentHash,
  };
  await write(two, "put", url + "/application", transition).expect(200);
  const repeat = await write(
    two,
    "put",
    url + "/application",
    transition,
  ).expect(200);
  assert.equal(repeat.body.application.history.length, 1);
  content.sections.find(
    (s) => s.type === "projects",
  ).entries[0].bullets[0].text = "Built a SQL planner in React.";
  await write(two, "patch", "/resumes/" + d._id, {
    content,
    expectedRevision: 1,
    mutationId: randomUUID(),
  }).expect(200);
  assert.equal((await get(two, url + ctx)).body.fit.score, 100);
  await write(two, "post", "/ai/actions", payload).expect(409);
  await CareerItem.updateOne(
    { _id: j._id },
    { $set: { active: false, description: "Revised description." } },
  );
  const closed = (await get(two, url + ctx).expect(200)).body;
  assert.equal(closed.job.active, false);
  assert.equal(closed.job.description, j.description);
  assert.equal(closed.application.appliedRevision, 1);
  await get(one, url).expect(404);
});
test("queued import is owner-only, idempotent, and resumes an abandoned lease", async () => {
  const key = randomUUID(),
    send = (text) =>
      one.agent
        .post(uri + "/resume-imports")
        .set("x-csrf-token", one.csrf)
        .set("Idempotency-Key", key)
        .attach("file", Buffer.from(text), "resume.txt");
  const txt = "Mira Roy\nProjects\nBuilt a budget calculator.";
  const t = (await send(txt).expect(202)).body.taskId;
  assert.equal((await send(txt)).body.taskId, t);
  await send(txt + " extra").expect(409);
  await get(two, "/tasks/" + t).expect(404);
  await CareerTask.updateOne(
    { _id: t },
    {
      $set: {
        status: "running",
        lease: "old-process",
        leaseUntil: new Date(0),
      },
    },
  );
  assert(await processTask(t));
  const result = (await get(one, "/tasks/" + t)).body;
  assert.equal(result.result.content.personal.name, "Mira Roy");
  assert.equal(result.result.source, txt);
  assert.equal(
    (await CareerTask.findById(t).select("+bytes")).bytes,
    undefined,
  );
  await write(one, "delete", "/tasks/" + t).expect(204);
  await get(one, "/tasks/" + t).expect(404);
});
test("job bookmarks persist across searches without replacing application progress or notes", async () => {
  const job = await opening({
    kind: "job",
    title: "Frontend developer",
    employmentType: "Full Time",
    experience: "Entry level",
  });
  const route = "/jobs/" + job._id + "/application";
  const toggle = (bookmarked) =>
    write(one, "put", route, { bookmarked }).expect(200);
  await toggle(true);
  const saved = "/jobs?saved=true&type=Full-time&q=Frontend";
  const list = (await get(one, saved).expect(200)).body.items;
  assert.equal(list.length, 1);
  assert.equal(list[0].bookmarked, true);
  assert.match(list[0].preview, /React/);
  assert.equal((await get(two, saved)).body.items.length, 0);
  assert.equal(
    (await get(one, "/jobs?saved=true&type=internship&q=Frontend")).body.items
      .length,
    0,
  );
  await write(one, "put", route, {
    status: "Interviewing",
    notes: "Prepare demo",
  }).expect(200);
  await toggle(true);
  const result = (await toggle(false)).body.application;
  assert.equal(result.status, "Interviewing");
  assert.equal(result.notes, "Prepare demo");
  assert.equal((await get(one, saved)).body.items.length, 0);
  await get(one, "/jobs?type=invalid").expect(400);
});
test("direct ATS checks in watch mode return editable results without saving a task and flag specific gaps", async (t) => {
  // Reproduce the worker dependency reports sent under node --watch.
  const previous = process.env.WATCH_REPORT_DEPENDENCIES;
  process.env.WATCH_REPORT_DEPENDENCIES = "1";
  t.after(() => {
    if (previous === undefined) delete process.env.WATCH_REPORT_DEPENDENCIES;
    else process.env.WATCH_REPORT_DEPENDENCIES = previous;
  });
  const count = await CareerTask.countDocuments();
  const route = uri + "/resume-analysis";
  await request(app).post(route).expect(401);
  const upload = (name) =>
    one.agent
      .post(route)
      .set("x-csrf-token", one.csrf)
      .attach(
        "file",
        fileURLToPath(new URL("./fixtures/" + name, import.meta.url)),
      );
  const report = (await upload("two-column.pdf").expect(200)).body;
  assert.equal(report.document.pages, 1);
  assert.equal(report.document.content.personal.name, "Rowan Lee");
  assert.equal(report.analysis.score, 85);
  assert.match(report.analysis.suggestions.join(" "), /Skills/);
  assert.match(report.analysis.suggestions.join(" "), /impact/);
  await upload("image-only.pdf").expect(422);
  const improved = await write(one, "post", "/resume-analysis", {
    text: "Mira Rao\nmira@example.test | Kolkata\nEducation\nExample College\nProjects\nBuilt a dashboard for 25 users\nTechnical skills: React, SQL",
  }).expect(200);
  assert.equal(improved.body.analysis.score, 100);
  assert.equal(
    improved.body.document.content.personal.email,
    "mira@example.test",
  );
  assert.equal(await CareerTask.countDocuments(), count);
});
test("PDF analysis and validation still work during a history write failure", async (t) => {
  t.mock.method(CareerTask, "create", async () => {
    throw new Error("test storage outage");
  });
  const check = (name) =>
    one.agent
      .post(uri + "/resume-analysis")
      .set("x-csrf-token", one.csrf)
      .field("history", "true")
      .attach(
        "file",
        fileURLToPath(new URL("./fixtures/" + name, import.meta.url)),
      );
  const result = await check("two-column.pdf").expect(200);
  assert.equal(result.body.analysis.score, 85);
  assert.equal(result.body.taskId, null);
  await check("encrypted.pdf").expect(422);
});
test("Gemini resume review requires consent, matches jobs and filters invented quotes", async (t) => {
  const { env } = await import("../src/config/env.js");
  const previous = env.aiEnabled;
  const oldKey = process.env.GEMINI_API_KEY;
  t.after(() => {
    env.aiEnabled = previous;
    process.env.GEMINI_API_KEY = oldKey;
  });
  const route = "/resume-analysis/gemini";
  const resume = "Projects\nI made a React planner.";
  const jobDescription = "Build dashboards in React and SQL.";
  const send = (options) =>
    write(one, "post", route, { resume, consent: true, ...options });
  const edit = {
    original: "I made a React planner.",
    suggested: "Built a planner with React.",
    reason: "Use a direct action verb.",
  };
  const report = {
    feedback: ["Explain the planner's purpose."],
    rewrites: [edit, { ...edit, original: "Founded a company." }],
    grammar: [],
    skillGaps: ["Practice SQL joins."],
    careerSteps: ["Extend the planner with a database."],
    jobMatch: {
      summary: "Partial fit",
      matches: ["React planner"],
      gaps: ["SQL"],
    },
  };
  const provider = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(options.headers["x-goog-api-key"], "test-gemini");
    const body = JSON.parse(options.body);
    const input = JSON.parse(body.contents[0].parts[0].text);
    assert.deepEqual(input, {
      resume,
      jobDescription: input.jobDescription ? jobDescription : "",
    });
    assert.equal(
      Boolean(body.generationConfig.responseJsonSchema.properties.jobMatch),
      Boolean(input.jobDescription),
    );
    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(report) }] } }],
    });
  });
  await request(app)
    .post(uri + route)
    .expect(401);
  await send({ consent: false }).expect(400);
  await send({ jobDescription: "x".repeat(8001) }).expect(400);
  env.aiEnabled = true;
  await send().expect(503);
  assert.equal(provider.mock.callCount(), 0);
  process.env.GEMINI_API_KEY = "test-gemini";
  const targeted = await send({ jobDescription }).expect(200);
  assert.deepEqual(targeted.body.review.jobMatch, report.jobMatch);
  assert.deepEqual(targeted.body.review.rewrites, [edit]);
  assert.equal(targeted.body.review.score, undefined);
  const general = await send().expect(200);
  assert.equal(general.body.review.jobMatch, undefined);
  const upload = await one.agent
    .post(uri + "/resume-analysis")
    .set("x-csrf-token", one.csrf)
    .field("history", "true")
    .attach("file", Buffer.from(resume), "Developer.txt")
    .expect(200);
  const { taskId, document, analysis } = upload.body;
  assert.ok(taskId);
  await get(two, "/tasks/" + taskId).expect(404);
  const savedReview = await send({
    destination: { taskId },
    jobDescription,
  }).expect(200);
  assert.equal(savedReview.body.stored, true);
  const task = (await get(one, "/tasks/" + taskId).expect(200)).body;
  assert.equal(task.result.document.source, resume);
  assert.deepEqual(task.result.gemini.review.jobMatch, report.jobMatch);
  const summary = (await get(one, "/tasks")).body.items.find(
    (t) => t._id === taskId,
  );
  assert.equal(summary.result.analysis.score, analysis.score);
  assert.equal(summary.result.document, undefined);
  assert.equal(summary.result.gemini.review, undefined);
  const save = () =>
    write(one, "post", "/resumes", {
      taskId,
      title: "History test",
      content: document.content,
    }).expect(201);
  const { _id } = (await save()).body.resume;
  assert.equal((await save()).body.resume._id, _id);
  const saved = (await get(one, "/resumes/" + _id)).body;
  assert.deepEqual(saved.gemini.review.jobMatch, report.jobMatch);
  const linked = (await get(one, "/tasks/" + taskId)).body;
  assert.equal(linked.resume, _id);
  assert.equal(linked.result.document, undefined);
  await write(one, "delete", "/tasks/" + taskId).expect(204);
  await get(one, "/resumes/" + _id).expect(200);
  const reviewAgain = await send({
    destination: { resumeId: _id, revision: 1 },
  }).expect(200);
  assert.equal(reviewAgain.body.stored, true);
  await write(one, "patch", "/resumes/" + _id, {
    expectedRevision: 1,
    mutationId: randomUUID(),
    content: blankContent(),
  }).expect(200);
  assert.equal((await get(one, "/resumes/" + _id)).body.gemini, undefined);
  await write(one, "delete", "/resumes/" + _id).expect(204);
  provider.mock.mockImplementation(async () =>
    Response.json({
      candidates: [
        { content: { parts: [{ text: "private malformed response" }] } },
      ],
    }),
  );
  const error = await send().expect(502);
  assert.doesNotMatch(error.text, /private malformed response/);
  provider.mock.mockImplementation(async () =>
    Response.json({}, { status: 429 }),
  );
  await send().expect(429);
});
test("queued PDF import reads a large stored buffer and clears prior errors", async () => {
  const pdf = await readFile(
    new URL("./fixtures/two-column.pdf", import.meta.url),
  );
  const upload = await one.agent
    .post(uri + "/resume-imports")
    .set("x-csrf-token", one.csrf)
    .attach(
      "file",
      Buffer.concat([pdf, Buffer.alloc(256000, 32)]),
      "resume.pdf",
    )
    .expect(202);
  const id = upload.body.taskId;
  await CareerTask.updateOne(
    { _id: id },
    { $set: { error: "previous attempt failed" } },
  );
  await processTask(id);
  const task = (await get(one, "/tasks/" + id).expect(200)).body;
  assert.equal(task.status, "completed", task.error);
  assert.equal(task.error, undefined);
  assert.match(task.result.source, /Rowan Lee/);
});
test("DOCX paragraphs import; malformed archives and mismatched files return recoverable errors", async () => {
  const z = new JSZip();
  z.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  z.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Renée Roy</w:t></w:r></w:p></w:body></w:document>',
  );
  const parsed = await extractDocument(
    await z.generateAsync({ type: "nodebuffer" }),
    "docx",
  );
  assert.equal(parsed.content.personal.name, "Renée Roy");
  await assert.rejects(() => extractDocument(Buffer.from("not a PDF"), "pdf"));
  await assert.rejects(() => extractDocument(Buffer.from("PK broken"), "docx"));
});
test("two-column imports retain both columns and image-only, encrypted, overlong and oversized files have recovery paths", async () => {
  const fixture = (name) =>
    readFile(new URL("./fixtures/" + name, import.meta.url));
  const result = await extractDocument(await fixture("two-column.pdf"), "pdf");
  for (const expected of [
    "Rowan Lee",
    "rowan@example.test",
    "Example College",
    "Built a scheduling tool.",
  ])
    assert(result.source.includes(expected));
  assert.equal(result.pages, 1);
  for (const [name, reason] of [
    ["image-only.pdf", /readable text/i],
    ["encrypted.pdf", /unlocked PDF/i],
    ["eleven-pages.pdf", /at most 10 pages/i],
  ]) {
    const bytes = await fixture(name);
    await assert.rejects(() => extractDocument(bytes, "pdf"), reason);
  }
  await request(app)
    .post("/api/public/resume-check")
    .attach("file", Buffer.alloc(5 * 1024 * 1024 + 1), "large.txt")
    .expect(400);
});
test(
  "each template exports long content on readable A4 pages including the final bullet",
  { skip: !chromePath(), timeout: 120000 },
  async () => {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const content = parseText(
      "Rowan Lee\nrowan@example.test\nProjects\nBuilt a planner.",
    );
    const section = content.sections.find((s) => s.type === "projects");
    section.entries = [
      {
        ...newEntry(),
        label: "Capstone study",
        bullets: Array.from({ length: 40 }, (_, i) =>
          newBullet(
            "Exercise " +
              (i + 1) +
              ". " +
              "Measured the results of a synthetic classroom scheduling exercise. ".repeat(
                4,
              ),
          ),
        ),
      },
    ];
    section.entries[0].bullets.push(newBullet("Final pagination checkpoint."));
    for (const template of templates) {
      const bytes = await exportPdf({
        content,
        layout: { ...defaultLayout(), template },
      });
      const loading = getDocument({
        data: new Uint8Array(bytes),
        useSystemFonts: false,
      });
      try {
        const pdf = await loading.promise;
        assert(pdf.numPages >= 2, template);
        const text = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          assert(
            Math.abs(page.view[2] - 595.28) < 2 &&
              Math.abs(page.view[3] - 841.89) < 2,
            template,
          );
          text.push(
            (await page.getTextContent()).items.map((x) => x.str).join(" "),
          );
        }
        const joined = text.join(" ");
        for (let i = 1; i <= 40; i++)
          assert(
            joined.includes("Exercise " + i + "."),
            template + " exercise " + i,
          );
        assert(text.at(-1).includes("Final pagination checkpoint."), template);
      } finally {
        await loading.destroy();
      }
    }
  },
);
test(
  "private PDF export pins an old revision and preserves A4, selectable text and working links",
  { skip: !chromePath() },
  async () => {
    const content = parseText(
        "Zoë Roy\nzoe@example.test\nProjects\nBuilt an accessible library.",
      ),
      layout = defaultLayout();
    content.personal.links.push({
      label: "Portfolio",
      url: "https://example.test/portfolio",
    });
    const hidden = content.sections.find((s) => s.type === "education");
    hidden.visible = false;
    hidden.entries = [
      { ...newEntry(), bullets: [newBullet("Hidden evidence")] },
    ];
    const d = await create(one, content);
    const task = (
      await write(one, "post", "/resumes/" + d._id + "/exports", {
        revision: 1,
      }).expect(202)
    ).body.taskId;
    content.personal.name = "Newer Name";
    await write(one, "patch", "/resumes/" + d._id, {
      content,
      layout,
      expectedRevision: 1,
      mutationId: randomUUID(),
    }).expect(200);
    await processTask(task);
    const t = (await get(one, "/tasks/" + task)).body;
    assert.equal(t.status, "completed", t.error);
    const url = "/tasks/" + task + "/download";
    await get(two, url).expect(404);
    const pdf = (await get(one, url).responseType("blob").expect(200)).body;
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loading = getDocument({
      data: new Uint8Array(pdf),
      useSystemFonts: false,
    });
    const doc = await loading.promise;
    try {
      assert.equal(doc.numPages, 1);
      const page = await doc.getPage(1),
        words = (await page.getTextContent()).items.map((w) => w.str).join(" ");
      assert(Math.abs(page.view[2] - 595.28) < 2);
      assert(Math.abs(page.view[3] - 841.89) < 2);
      assert(
        words.indexOf("Zoë Roy") >= 0 &&
          words.indexOf("Projects") <
            words.indexOf("Built an accessible library."),
      );
      assert(!words.includes("Newer Name"));
      assert(!words.includes("Hidden evidence"));
      assert(
        (await page.getAnnotations()).some(
          (a) => a.url === "https://example.test/portfolio",
        ),
      );
    } finally {
      await loading.destroy();
    }
    assert((await extractDocument(pdf, "pdf")).source.includes("Zoë Roy"));
    await CareerTask.updateOne(
      { _id: task },
      { $set: { expiresAt: new Date(0) } },
    );
    await get(one, url).expect(404);
  },
);
test("LinkedIn history records supplied scope, owner and revision; missing sections remain unknown", async () => {
  await write(one, "post", "/audits", {
    kind: "linkedin",
    url: "https://www.linkedin.com/in/example",
  }).expect(422);
  const input = {
    kind: "linkedin",
    text: "Headline: Software student\nAbout: I build case studies for class and document each result.",
    role: "Backend developer",
  };
  const r = (await write(one, "post", "/audits", input).expect(201)).body.audit;
  assert.equal(r.result.coverage, "2/5 supplied sections");
  assert.equal(r.result.status, "partial");
  assert.equal(
    (await write(one, "post", "/audits", input).expect(200)).body.audit._id,
    r._id,
  );
  const next = (
    await write(one, "post", "/audits", { ...input, fresh: true }).expect(201)
  ).body.audit;
  assert.notEqual(next._id, r._id);
  await get(two, "/audits/" + r._id).expect(404);
  await write(one, "delete", "/audits/" + r._id).expect(204);
  await get(one, "/audits/" + r._id).expect(404);
});
test("public GitHub rate limiting and truncated visibility never invent a zero score", async () => {
  const r = await githubAudit(
    "example",
    async () =>
      new Response("Limit", {
        status: 403,
        headers: { "x-ratelimit-reset": "1800000000" },
      }),
  );
  assert.equal(r.status, "unavailable");
  assert.equal(r.score, null);
  assert(r.retryAt);
  const paths = [],
    reply = async (url) => {
      paths.push(url);
      const endpoint = new URL(url).pathname;
      return Response.json(
        endpoint.endsWith("/repos")
          ? [
              {
                name: "clock",
                owner: { login: "student" },
                private: false,
                default_branch: "main",
                description: "Example",
                language: "JavaScript",
              },
            ]
          : endpoint.includes("/commits/")
            ? { sha: "abc", commit: { tree: { sha: "def" } } }
            : endpoint.includes("/trees/")
              ? {
                  tree: [
                    { path: "README.md", type: "blob" },
                    { path: "tests/basic.js", type: "blob" },
                  ],
                }
              : endpoint.endsWith("/readme")
                ? {
                    encoding: "base64",
                    content: Buffer.from("Installation and usage").toString(
                      "base64",
                    ),
                  }
                : { login: "student" },
      );
    };
  const audit = await githubAudit("student", reply);
  assert.equal(audit.inspected[0].commit, "abc");
  assert(audit.inspected[0].setup);
  assert(paths.every((p) => p.startsWith("https://api.github.com/")));
});
test("community sharing previews a detached redacted copy, limits reply nesting and enforces moderation", async () => {
  const content = parseText(
    "Private Name\nprivate@example.test\nProjects\nBuilt a SQL tool. Private Name at https://example.test/private.",
  );
  const d = await create(one, content),
    bid = content.sections.find((s) => s.type === "projects").entries[0]
      .bullets[0].id;
  const preview = (
    await write(one, "post", "/snapshots", {
      resumeId: d._id,
      revision: 1,
      bulletIds: [bid],
    }).expect(201)
  ).body;
  assert.doesNotMatch(preview.text, /Private Name|example.test/);
  const payload = {
    title: "Review my work",
    category: "Resume Reviews",
    body: "Feedback welcome.",
    snapshotId: preview.snapshotId,
  };
  await write(two, "post", "/posts", payload).expect(404);
  const id = (await write(one, "post", "/posts", payload).expect(201)).body.id,
    url = "/posts/" + id;
  const other = (
    await write(two, "post", "/posts", {
      title: "Study",
      category: "Career Advice",
      body: "Study together",
    })
  ).body.id;
  const shared = (await get(two, url)).body.post;
  assert.equal(shared.snapshot, preview.text);
  assert(!JSON.stringify(shared).includes(d._id));
  await write(two, "put", url + "/vote").expect(204);
  await write(two, "put", url + "/vote").expect(204);
  await write(two, "put", url + "/bookmark").expect(204);
  assert.equal(
    (await get(two, "/posts?sort=Bookmarked")).body.items[0].voteCount,
    1,
  );
  await write(two, "post", url + "/comments", {
    body: "Happy to review.",
  }).expect(201);
  let parent = (await get(one, url)).body.comments[0]._id;
  await write(one, "post", "/posts/" + other + "/comments", {
    body: "Reply",
    parent,
  }).expect(422);
  for (let depth = 2; depth <= 3; depth++) {
    await write(one, "post", url + "/comments", {
      body: "Reply",
      parent,
    }).expect(201);
    parent = (await get(one, url)).body.comments.at(-1)._id;
  }
  await write(one, "post", url + "/comments", { body: "Reply", parent }).expect(
    422,
  );
  await write(two, "post", url + "/reports", {
    reason: "Please review.",
  }).expect(201);
  await get(one, "/reports").expect(403);
  const report = (await get(admin, "/reports")).body.items[0];
  await write(admin, "put", "/reports/" + report._id, {
    outcome: "Removed",
  }).expect(204);
  await get(two, url).expect(404);
  assert(
    !(await two.agent.get("/api/workspace/community")).body.items.some(
      (p) => p._id === id,
    ),
  );
});
test("learning choices verify resource IDs, preserve completed evidence and constrain the weekly budget", async () => {
  const base = { topic: "AI/ML", level: "Beginner", language: "hi", hours: 4 };
  const rows = await recommendations(base, async () => {
    throw Error("quota");
  });
  assert.match(rows.availability, /unavailable/);
  assert(rows.items.every((i) => i.language === "hi"));
  const choice = { ...base, resourceId: rows.items[0].id };
  await write(one, "post", "/learning/plans", {
    ...choice,
    resourceId: "invented",
  }).expect(422);
  const plan = (await write(one, "post", "/learning/plans", choice).expect(201))
    .body.plan;
  assert.equal(
    plan.weeks[0].learn + plan.weeks[0].practice + plan.weeks[0].review,
    240,
  );
  const url = "/learning/plans/" + plan._id + "/evidence",
    log = {
      version: 1,
      week: 0,
      note: "Cleaned and documented a synthetic dataset.",
      url: "https://example.test/notebook",
    };
  await write(two, "put", url, log).expect(409);
  await write(one, "put", url, { ...log, week: 1 }).expect(409);
  await write(one, "put", url, log).expect(200);
  const next = (
    await write(one, "post", "/learning/plans", { ...choice, hours: 2 }).expect(
      201,
    )
  ).body.plan;
  assert.equal(next.weeks[0].note, log.note);
  assert.equal(next.weeks[1].practice, 60);
  assert.equal(next.history.length, 1);
});
test("assistant uses only owned references, and wording proposals preserve numbers and source IDs", async () => {
  const content = parseText(
      "Casey Roy\nProjects\nI made a planner for 12 users.",
    ),
    d = await create(one, content),
    b = content.sections.find((s) => s.type === "projects").entries[0]
      .bullets[0];
  await write(two, "post", "/chat/messages", {
    question: "Summarize this project.",
    resumeId: d._id,
  }).expect(404);
  const answer = (
    await write(one, "post", "/chat/messages", {
      question: "Summarize this project.",
      resumeId: d._id,
    }).expect(200)
  ).body;
  assert.equal(answer.sources[0].id, "resume");
  assert.match(answer.answer, /12 users/);
  const p = (
    await write(one, "post", "/ai/actions", {
      kind: "rewrite",
      resumeId: d._id,
      baseRevision: 1,
      bulletId: b.id,
    }).expect(200)
  ).body;
  assert.deepEqual(p.evidenceIds, [b.id]);
  assert.equal(p.suggestedText, "Built a planner for 12 users.");
  assert.equal((await get(one, "/resumes/" + d._id)).body.resume.revision, 1);
});
test("matching alerts require consent, use the primary revision, and are delivered once on retry", async () => {
  const { deliverCareerAlerts } = await import("../src/guidance/market.js"),
    { Notification } = await import("../src/models/Notification.js");
  const who = await account("AlertConsent"),
    resume = await create(
      who,
      parseText(
        "Robin Lee\nProjects\nBuilt an application with React and SQL.",
      ),
    );
  await write(who, "put", "/preferences/primary-resume", {
    resumeId: resume._id,
  }).expect(204);
  const check = (await get(who, "/preferences/alerts")).body;
  assert.equal(check.enabled, false);
  await write(who, "put", "/preferences/alerts", { enabled: true }).expect(204);
  const now = new Date(Date.now() + 1500);
  const job = await opening({ alertAt: now }),
    old = await opening({ alertAt: new Date(+now - 86400000) });
  await deliverCareerAlerts(now);
  await deliverCareerAlerts(now);
  const notices = await Notification.find({
    user: who.id,
    careerKey: /^match\//,
  }).lean();
  assert.equal(notices.length, 1);
  assert(notices[0].careerKey.includes(String(job._id)));
  assert(!notices[0].careerKey.includes(String(old._id)));
  assert.equal(
    await Notification.countDocuments({
      user: two.id,
      careerKey: notices[0].careerKey,
    }),
    0,
  );
  await write(who, "put", "/preferences/alerts", { enabled: false }).expect(
    204,
  );
  await opening({ alertAt: now });
  await deliverCareerAlerts(now);
  assert.equal(
    await Notification.countDocuments({ user: who.id, careerKey: /^match\// }),
    1,
  );
});
test("career erasure cancels pending work, removes private chat and preserves other users' records", async () => {
  const who = await account("CareerErasure"),
    d = await create(who),
    other = await create(two);
  const task = (
    await write(who, "post", "/resumes/" + d._id + "/exports", {
      revision: 1,
    }).expect(202)
  ).body.taskId;
  await write(who, "post", "/chat/messages", {
    question: "What evidence is saved?",
    resumeId: d._id,
  }).expect(200);
  await get(who, "/operations").expect(403);
  await get(admin, "/operations").expect(200);
  await write(who, "delete", "/my-data").expect(204);
  assert.equal(await processTask(task), false);
  await get(who, "/tasks/" + task).expect(404);
  assert.equal((await get(who, "/chat/messages")).body.items.length, 0);
  assert.equal((await get(who, "/resumes")).body.items.length, 0);
  await get(two, "/resumes/" + other._id).expect(200);
});
test("retrying a paid chat request reuses the response and records one history entry", async () => {
  const { env } = await import("../src/config/env.js"),
    oldFetch = globalThis.fetch,
    oldAI = env.aiEnabled,
    oldKey = process.env.OPENAI_API_KEY;
  const who = await account("ChatRetry"),
    d = await create(who),
    key = randomUUID();
  let count = 0;
  try {
    env.aiEnabled = true;
    process.env.OPENAI_API_KEY = "synthetic-fixture-key";
    globalThis.fetch = async () => {
      count++;
      return Response.json({
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  answer: "This resume has no recorded project evidence.",
                  sources: ["resume"],
                }),
              },
            ],
          },
        ],
        usage: { total_tokens: 12 },
      });
    };
    const send = (question) =>
      who.agent
        .post(uri + "/chat/messages")
        .set("x-csrf-token", who.csrf)
        .set("Idempotency-Key", key)
        .send({ question, resumeId: d._id });
    const a = await send("What evidence is present?").expect(200),
      b = await send("What evidence is present?").expect(200);
    assert.deepEqual(a.body, b.body);
    assert.equal(count, 1);
    await send("A different request").expect(409);
    assert.equal(count, 1);
    assert.equal((await get(who, "/chat/messages")).body.items.length, 1);
  } finally {
    globalThis.fetch = oldFetch;
    env.aiEnabled = oldAI;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
  }
});
test("the public search tool sends only the question and accepts citations present in the retrieved sources", async () => {
  const { env } = await import("../src/config/env.js"),
    oldAI = env.aiEnabled,
    oldFetch = globalThis.fetch,
    oldKey = process.env.OPENAI_API_KEY,
    oldFlag = process.env.CAREER_WEB_SEARCH_ENABLED;
  const who = await account("PublicSearch"),
    d = await create(who),
    question = "What is the current employer application deadline?";
  const send = (body) =>
    write(who, "post", "/chat/messages", {
      publicWeb: true,
      question,
      ...body,
    });
  let cited = "https://employer.example.test/careers";
  const url = cited;
  let calls = 0;
  try {
    env.aiEnabled = true;
    process.env.OPENAI_API_KEY = "synthetic-fixture-key";
    process.env.CAREER_WEB_SEARCH_ENABLED = "true";
    globalThis.fetch = async (_, opts) => {
      calls++;
      const payload = JSON.parse(opts.body);
      assert.equal(payload.input, question);
      assert.equal(payload.max_tool_calls, 1);
      assert.equal(payload.tools[0].type, "web_search");
      assert.equal(payload.store, false);
      assert(!opts.body.includes(d._id));
      return Response.json({
        status: "completed",
        output: [
          { type: "web_search_call", action: { sources: [{ url }] } },
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: "See the posting [1].",
                annotations: [
                  {
                    type: "url_citation",
                    url: cited,
                    title: "Employer",
                    start_index: 16,
                    end_index: 19,
                  },
                ],
              },
            ],
          },
        ],
      });
    };
    await send({ resumeId: d._id }).expect(422);
    assert.equal(calls, 0);
    const r = (await send({}).expect(200)).body;
    assert.equal(r.source, "Public web search");
    assert.equal(r.sources[0].url, url);
    assert.equal(r.citations[0].id, r.sources[0].id);
    cited = "https://unretrieved.example.test/";
    await send({}).expect(502);
    assert.equal(calls, 2);
    assert.equal((await get(who, "/chat/messages")).body.items.length, 1);
  } finally {
    globalThis.fetch = oldFetch;
    env.aiEnabled = oldAI;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
    if (oldFlag === undefined) delete process.env.CAREER_WEB_SEARCH_ENABLED;
    else process.env.CAREER_WEB_SEARCH_ENABLED = oldFlag;
  }
});
test("semantic comparison sends skill names only and caches results for the same model and inputs", async () => {
  const { env } = await import("../src/config/env.js"),
    oldAI = env.aiEnabled,
    oldFetch = globalThis.fetch;
  const names = [
      "OPENAI_API_KEY",
      "AI_EMBEDDINGS_ENABLED",
      "AI_EMBEDDING_DIMENSIONS",
    ],
    saved = Object.fromEntries(names.map((k) => [k, process.env[k]]));
  const who = await account("VectorCheck"),
    d = await create(
      who,
      parseText(
        "Private Name\nprivate@example.test\nProjects\nBuilt a React planner.",
      ),
    ),
    j = await opening();
  const input = { resumeId: d._id, revision: 1, jobIds: [String(j._id)] };
  const seen = [];
  try {
    env.aiEnabled = true;
    Object.assign(process.env, {
      OPENAI_API_KEY: "synthetic-fixture-key",
      AI_EMBEDDINGS_ENABLED: "true",
      AI_EMBEDDING_DIMENSIONS: "64",
    });
    globalThis.fetch = async (url, opts) => {
      assert.equal(String(url), "https://api.openai.com/v1/embeddings");
      const body = JSON.parse(opts.body);
      seen.push(body.input);
      assert.equal(body.dimensions, 64);
      return Response.json({
        data: [{ embedding: Array(64).fill(0.125) }],
        usage: { total_tokens: 4 },
      });
    };
    await write(two, "post", "/jobs/semantic", input).expect(404);
    assert.equal(seen.length, 0);
    const a = await write(who, "post", "/jobs/semantic", input).expect(200);
    assert.equal(a.body.items[0].fit.score, 50);
    assert.equal(seen[0], "React");
    assert.equal(seen.length, 2);
    await write(who, "post", "/jobs/semantic", input).expect(200);
    assert.equal(seen.length, 2);
    assert(!seen.join(" ").includes("private@example.test"));
    await write(who, "patch", "/resumes/" + d._id, {
      expectedRevision: 1,
      mutationId: randomUUID(),
      content: parseText(
        "Private Name\nProjects\nBuilt a React planner using SQL.",
      ),
    }).expect(200);
    await write(who, "post", "/jobs/semantic", input).expect(409);
    const next = await write(who, "post", "/jobs/semantic", {
      ...input,
      revision: 2,
    }).expect(200);
    assert.equal(next.body.items[0].fit.score, 100);
    assert.equal(seen.length, 3);
  } finally {
    globalThis.fetch = oldFetch;
    env.aiEnabled = oldAI;
    for (const key of names) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});
test("unrecognized provider citations and out-of-budget requests cannot create chat answers", async () => {
  const { env } = await import("../src/config/env.js"),
    oldFetch = globalThis.fetch,
    oldAI = env.aiEnabled,
    oldLimit = process.env.CAREER_DAILY_TOKEN_LIMIT,
    oldKey = process.env.OPENAI_API_KEY;
  const who = await account("CitationCheck"),
    d = await create(who);
  let count = 0;
  try {
    env.aiEnabled = true;
    process.env.OPENAI_API_KEY = "synthetic-fixture-key";
    process.env.CAREER_DAILY_TOKEN_LIMIT = "60000";
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), "https://api.openai.com/v1/responses");
      count++;
      const payload = JSON.parse(options.body);
      assert.equal(payload.store, false);
      assert.equal(payload.text.format.strict, true);
      return Response.json({
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  answer: "Review the source.",
                  sources: ["unretrieved"],
                }),
              },
            ],
          },
        ],
      });
    };
    const ask = () =>
      write(who, "post", "/chat/messages", {
        question: "Summarize the evidence.",
        resumeId: d._id,
      });
    await ask().expect(502);
    assert.equal(count, 1);
    process.env.CAREER_DAILY_TOKEN_LIMIT = "1";
    await ask().expect(429);
    assert.equal(count, 1);
    assert.equal((await get(who, "/chat/messages")).body.items.length, 0);
  } finally {
    globalThis.fetch = oldFetch;
    env.aiEnabled = oldAI;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
    if (oldLimit === undefined) delete process.env.CAREER_DAILY_TOKEN_LIMIT;
    else process.env.CAREER_DAILY_TOKEN_LIMIT = oldLimit;
  }
});
test("cross-provider reconciliation groups the same verified requisition and keeps different IDs distinct", async () => {
  const { refreshSource } = await import("../src/guidance/market.js"),
    { jobItems } = await import("../src/guidance/feeds.js");
  const direct = { key: "gh-proof", label: "Example employer", type: "jobs" },
    aggregate = {
      key: "adzuna-proof",
      label: "Aggregator",
      type: "jobs",
      provider: "adzuna",
    };
  const job = (id, reference) => ({
    id,
    company: "Example employer",
    title: "Portfolio intern",
    location: { name: "Kolkata" },
    absolute_url: "https://job-boards.greenhouse.io/example/jobs/" + reference,
    content: "Build SQL dashboards for a synthetic employer.",
  });
  const now = new Date(),
    from = (src, items) => async () => jobItems(src, { jobs: items }, true);
  await refreshSource(aggregate, now, from(aggregate, [job(8001, 9001)]));
  await refreshSource(
    direct,
    new Date(+now + 100),
    from(direct, [job(9001, 9001), job(9002, 9002)]),
  );
  let list = (await get(one, "/jobs?q=Portfolio%20intern").expect(200)).body
    .items;
  assert.equal(list.length, 2);
  assert(list.every((j) => j.source === direct.key));
  const representative = list.find((j) => j.externalId === "9001"),
    details = (await get(one, "/jobs/" + representative._id)).body;
  assert.equal(details.observations.length, 2);
  assert.deepEqual(
    new Set(details.observations.map((o) => o.source)),
    new Set([direct.key, aggregate.key]),
  );
  await refreshSource(direct, new Date(+now + 200), from(direct, []));
  list = (await get(one, "/jobs?q=Portfolio%20intern").expect(200)).body.items;
  assert.equal(list.length, 1);
  assert.equal(list[0].source, aggregate.key);
  const remaining = (await get(one, "/jobs/" + list[0]._id)).body.observations;
  assert.equal(remaining.length, 2);
  assert.equal(remaining.filter((o) => o.active).length, 1);
});
test("Lever refuses an interrupted multi-page snapshot; distinct requisitions and unknown dates survive", async () => {
  const src = {
    type: "jobs",
    provider: "lever",
    key: "lever-sample",
    label: "Sample",
    url: "https://api.lever.co/v0/postings/sample",
  };
  const fixture = (i) => ({
    id: String(i),
    text: "Software Engineer",
    hostedUrl: "https://jobs.lever.co/sample/" + i,
    categories: { location: "India" },
    descriptionPlain: "Use PostgreSQL.",
  });
  const rows = await fetchSource(src, new Date(), async () =>
    Response.json([fixture(1), fixture(2)]),
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].publishedAt, null);
  assert.equal(rows[0].description, "Use PostgreSQL.");
  assert(rows[0].skills.includes("PostgreSQL"));
  await assert.rejects(
    () =>
      fetchSource(src, new Date(), async (url) =>
        new URL(url).searchParams.get("skip") === "0"
          ? Response.json(Array.from({ length: 100 }, (_, i) => fixture(i)))
          : new Response("", { status: 503 }),
      ),
    /503/,
  );
});
