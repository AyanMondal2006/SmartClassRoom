// Exercises the built frontend against disposable accounts and a local replica set.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, unlink, rmdir, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import puppeteer from "puppeteer-core";
await access(new URL("../client/dist/index.html", import.meta.url));
Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: randomUUID(),
  QR_SECRET: randomUUID(),
  STORAGE_DRIVER: "local",
  OPENAI_API_KEY: "",
  GEMINI_API_KEY: "",
  AI_ENABLED: "false",
  YOUTUBE_API_KEY: "",
  GITHUB_TOKEN: "",
  REDIS_URL: "",
  CAREER_FEEDS_ENABLED: "false",
});
const { createApp } = await import("../server/src/app.js");
const { chromePath } = await import("../server/src/career/documents.js");
const { startDocumentWorker } = await import("../server/src/career/tasks.js");
const { ensureIndexes, User, GuidanceProfile, CareerItem } =
  await import("../server/src/models/index.js");
const repl = await MongoMemoryReplSet.create({
  replSet: {
    count: 1,
    storageEngine: "wiredTiger",
    args: process.platform === "win32" ? [] : ["--nounixsocket"],
  },
});
const dir = await mkdtemp(path.join(tmpdir(), "smartclassroom-browser-")),
  file = path.join(dir, "student.txt");
let browser, server, stopWorkers;
try {
  await mongoose.connect(repl.getUri("career_browser"));
  await ensureIndexes();
  const pass = randomUUID(),
    passwordHash = await bcrypt.hash(pass, 8);
  const users = await User.create(
    ["student", "teacher", "admin"].map((role) => ({
      role,
      name: "Browser " + role,
      email: role + "@example.test",
      passwordHash,
    })),
  );
  await GuidanceProfile.create({
    student: users[0]._id,
    field: "engineering",
    branch: "computing",
    year: 2,
    goal: "internship",
    interests: ["software"],
    familiar: [],
    weeklyHours: 4,
    days: [1, 4],
    priority: "Career preparation",
    intakeVersion: 2,
    targetRole: "Backend engineer",
  });
  await CareerItem.create({
    kind: "internship",
    source: "gh-browser",
    publisher: "Example Studio",
    externalId: "sample",
    title: "Backend intern",
    url: "https://example.test/intern",
    topics: ["software"],
    description: "Build projects using React and SQL.",
    skills: ["React", "SQL"],
    active: true,
    firstSeenAt: new Date(),
    lastSeenAt: new Date(),
  });
  stopWorkers = await startDocumentWorker();
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: true,
    args: ["--disable-background-networking"],
  });
  const context = await browser.createBrowserContext(),
    page = await context.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(20000);
  await page.setViewport({ width: 1440, height: 960 });
  const go = async (route) =>
    page.goto(base + route, { waitUntil: "domcontentloaded" });
  const text = async (s) =>
    page.waitForFunction((str) => document.body.innerText.includes(str), {}, s);
  async function click(label, tag = "button") {
    await page.waitForFunction(
      (name, tag) =>
        Array.from(document.querySelectorAll(tag)).some(
          (el) =>
            el.textContent.trim() === name &&
            el.getClientRects().length &&
            !el.disabled,
        ),
      {},
      label,
      tag,
    );
    await page.evaluate(
      (name, tag) =>
        Array.from(document.querySelectorAll(tag))
          .find(
            (el) =>
              el.textContent.trim() === name &&
              el.getClientRects().length &&
              !el.disabled,
          )
          .click(),
      label,
      tag,
    );
  }
  async function field(label, value) {
    const selector = await page.waitForFunction(
      (s) => {
        const el = [...document.querySelectorAll("label")].find(
          (l) =>
            l.firstChild?.textContent.trim() === s && l.getClientRects().length,
        );
        return el?.querySelector("input,textarea");
      },
      {},
      label,
    );
    await selector.asElement().focus();
    await page.keyboard.down("Control");
    await page.keyboard.press("a");
    await page.keyboard.up("Control");
    await page.keyboard.press("Backspace");
    await page.keyboard.type(value);
    assert.equal(
      await selector.asElement().evaluate((el) => el.value),
      value,
      "Edited field " + label,
    );
  }
  async function select(label, value) {
    const handle = await page.waitForFunction(
      (s) =>
        [...document.querySelectorAll("label")]
          .find(
            (l) =>
              l.firstChild?.textContent.trim() === s &&
              l.getClientRects().length,
          )
          ?.querySelector("select"),
      {},
      label,
    );
    await handle.asElement().select(value);
  }
  await go("/");
  await text("Check your resume");
  await field("Or paste resume text", "Mira Rao\nProjects\nBuilt a planner.");
  await click("Check my resume");
  await text("Document readiness");
  await go("/dashboard/resumes");
  await page.waitForSelector('input[type="email"]');
  await page.type('input[type="email"]', users[0].email);
  await page.type('input[type="password"]', pass);
  await page.click('button[type="submit"]');
  await text("My resumes");
  await click("New resume");
  await field("Resume title", "Engineering CV");
  await writeFile(
    file,
    "Mira Rao\nmira@example.test\nProjects\nI made a React planner.\nSkills\nReact",
  );
  await (await page.waitForSelector('input[type="file"]')).uploadFile(file);
  await text("Confirm and save resume");
  await field("Full name", "Mira R.");
  await click("Confirm and save resume");
  await text("Resume editor");
  await field("Resume title", "Backend CV");
  await text("Saved · revision 2");
  const editorUrl = page.url();
  await page.reload({ waitUntil: "domcontentloaded" });
  await text("Resume editor");
  assert.equal(
    await page
      .locator('label:has(input[maxlength="160"]) input')
      .map((el) => el.value)
      .wait(),
    "Backend CV",
    "Saved title after reload",
  );
  await click("Design");
  await text("Body size (pt)");
  await click("Fit to one page");
  await text("fits on one page");
  await click("Export PDF");
  await text("PDF downloaded for revision");
  await go("/dashboard/jobs");
  await text("Backend intern");
  await page.locator(".job-card").click();
  await text("Missing evidence");
  await text("50%");
  await click("Tailor my resume", "a");
  await text("Tailor for Backend intern");
  await click("Review tailored order");
  await text("Save tailored copy");
  await click("Save tailored copy");
  await page.waitForFunction(
    (old) =>
      location.href !== old &&
      !location.search &&
      /\/editor\//.test(location.pathname),
    {},
    editorUrl,
  );
  await go("/dashboard/resumes");
  await text("Backend CV · Example Studio");
  await text("Backend CV");
  await go("/dashboard/jobs");
  await text("Backend intern");
  await page.locator(".job-card").click();
  await click("Find a lesson", "a");
  await text("Plan a skill project");
  await click("Find courses");
  await text("Use in my four-week plan");
  await click("Use in my four-week plan");
  await text("Record completed exercise");
  await field(
    "What did you build, test or learn?",
    "I wrote SQL joins and tested them on a synthetic scheduling dataset.",
  );
  await click("Record completed exercise");
  await text("Add evidence in the resume editor");
  await go(new URL(editorUrl).pathname);
  await click("Review");
  await text("Add completed work");
  await select("Evidence", "0");
  await click("Add to projects");
  await text("Saved · revision 3");
  await go("/dashboard/jobs");
  await text("Backend intern");
  await page.locator(".job-card").click();
  await text("100%");
  await go("/dashboard/career-intelligence");
  await select("Profile source", "linkedin");
  await field("Target role", "Backend developer");
  await select(
    "Compare with resume",
    new URL(editorUrl).pathname.split("/").at(-1),
  );
  await field(
    "Review profile text",
    "Headline: Backend developer\nAbout: I wrote SQL joins and tested them on a scheduling dataset.",
  );
  await click("Run audit");
  await text("Audit evidence");
  await text("Resume revision 3");
  await go(new URL(editorUrl).pathname);
  await text("Resume editor");
  const summary = await page.waitForFunction(() =>
    [...document.querySelectorAll("summary[draggable]")].find(
      (s) => s.textContent.trim() === "Projects",
    ),
  );
  const previousOrder = await page.$$eval("summary[draggable]", (els) =>
    els.map((e) => e.textContent).join("/"),
  );
  await summary.asElement().focus();
  await page.keyboard.press("Enter");
  const move = await page.waitForSelector(
    'button[aria-label^="Move Projects "]:not(:disabled)',
    { visible: true },
  );
  await move.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    (before) =>
      [...document.querySelectorAll("summary[draggable]")]
        .map((e) => e.textContent)
        .join("/") !== before,
    {},
    previousOrder,
  );
  await text("Saved · revision 4");
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  await go("/dashboard/jobs");
  await text("Backend intern");
  await page.locator(".job-card").click();
  await text("Application tracker");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 2,
    ),
    "Phone job detail must fit the viewport",
  );
  await click("Close opening");
  await text("Filter openings");
  await go("/classroom");
  await text("Mission control");
  for (const role of ["teacher", "admin"]) {
    const other = await browser.createBrowserContext(),
      p = await other.newPage();
    await p.goto(base + "/login");
    await p.type('input[type="email"]', role + "@example.test");
    await p.type('input[type="password"]', pass);
    await p.click('button[type="submit"]');
    await p.waitForFunction(() => location.pathname === "/classroom");
    await p.goto(base + "/dashboard/resumes");
    await p.waitForFunction(() => location.pathname === "/classroom");
    await other.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Browser checks passed: guest check, sign-in, import review, autosave/reopen, A4 export, 50% fit, tailored copy, completed SQL exercise, 100% fit after adding evidence, versioned profile audit, keyboard section ordering, phone detail and role isolation.",
  );
} finally {
  await browser?.close();
  await stopWorkers?.();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await repl.stop();
  await unlink(file).catch(() => {});
  await rmdir(dir);
}
