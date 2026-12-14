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
    location: "Kolkata, India",
    workMode: "Hybrid",
    skills: ["React", "SQL"],
    active: true,
    firstSeenAt: new Date(),
    lastSeenAt: new Date(),
  });
  for (const [index, [publisher, title, skills, location, description]] of [
    ["Northwind Labs", "Junior web developer", ["React"], "Bengaluru, India", "Build accessible interfaces for our data visualization tools in React."],
    ["Atlas Studio", "Product designer", ["Figma", "Sketch"], "Mumbai, India", "Prototype workflows and test designs with customers."],
    ["Coastal Systems", "Graduate software engineer", [], "Pune, India", "Work on software for clean energy projects with a team of experienced developers."],
  ].entries()) {
    await CareerItem.create({
      publisher, title, skills, location, description, kind: "job", source:"gh-browser",
      externalId:"extra-"+index, url:"https://example.test/extra-"+index,
      employmentType:"Full-time", experience:"Entry level", active:true,
      firstSeenAt:new Date(Date.now()-3600000*(index+1)),lastSeenAt:new Date(),
    });
  }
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
  await text("Readiness score");
  await text("Job skill match");
  await text("Bullet point feedback");
  await go("/dashboard/resumes");
  await page.waitForSelector('input[type="email"]');
  await page.type('input[type="email"]', users[0].email);
  await page.type('input[type="password"]', pass);
  await page.click('button[type="submit"]');
  await text("My resumes");
  // Exercise the student workflow without sending test activity to providers.
  const realFetch = globalThis.fetch;
  const mockPlayer = (req) => {
    const url = new URL(req.url());
    if (url.hostname === "www.youtube.com")
      return req.respond({
        contentType: "application/javascript",
        body: `window.YT = {PlayerState:{PLAYING:1,ENDED:0},Player:class {
          constructor(frame,{events}){setTimeout(()=>events.onStateChange({data:1}),10)}
          getCurrentTime(){return 75}
          destroy(){}
        }}; window.onYouTubeIframeAPIReady();`,
      });
    if (
      url.hostname === "www.youtube-nocookie.com" ||
      url.hostname === "i.ytimg.com"
    )
      return req.respond({ status: 200, body: "" });
    return req.continue();
  };
  await page.setRequestInterception(true);
  page.on("request", mockPlayer);
  try {
    process.env.YOUTUBE_API_KEY = process.env.GEMINI_API_KEY = "browser-fixture";
    globalThis.fetch = async (url, options) => {
      const target = new URL(url);
      if (target.hostname === "www.googleapis.com") {
        const id = "abcdefghijk";
        return Response.json({
          items: [
            target.pathname.endsWith("/search")
              ? { id: { videoId: id } }
              : {
                  id,
                  snippet: {
                    title: "Understanding logic gates",
                    channelTitle: "Circuits",
                  },
                  contentDetails: { duration: "PT20M" },
                },
          ],
        });
      }
      if (target.hostname === "generativelanguage.googleapis.com") {
        const body = JSON.parse(options.body);
        const text = body.generationConfig
          ? JSON.stringify({
              questions: [1, 2, 3].map((i) => ({
                question: "Question " + i,
                options: ["AND", "OR", "NOT", "NOR"],
                answer: 0,
                explanation: "Both inputs must be high.",
              })),
            })
          : body.contents[0].parts[0].fileData
            ? "Logic gates manipulate binary signals."
            : "An AND gate requires two high inputs.";
        return Response.json({
          candidates: [{ content: { parts: [{ text }] } }],
        });
      }
      return realFetch(url, options);
    };
    await page.setViewport({ width: 390, height: 844 });
    await go("/guidance?tab=learn");
    await page.waitForSelector(".roadmap-video img");
    await page.locator(".roadmap-video").click();
    await text("Plan study sessions");
    await click("Back to videos", "a");
    await click("Digital Electronics");
    await text("Understanding logic gates");
    await page.waitForSelector(".video-open");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.locator(".video-open").click();
    await click("Save lesson");
    await text("Saved");
    await click("Generate summary");
    await text("Logic gates manipulate binary signals.");
    await click("Ask mentor");
    await page.type('[aria-label="Lesson question"]', "How does AND work?");
    await click("Ask question");
    await text("An AND gate requires two high inputs.");
    await click("Quiz");
    await click("Create quiz");
    await text("Question 3");
    for (let i = 0; i < 3; i++) await page.click('input[name="choice' + i + '"]');
    await click("Check answers");
    await text("Score · 3 / 3");
    await click("Log time");
    await field("Study minutes", "12");
    await click("Add to calendar");
    await text("12 minutes added");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await click("Plan study sessions", "a");
    await text("Return to linked video");
    assert.equal(
      await page.$eval(".tool-form textarea", (el) => el.value),
      "Understanding logic gates",
    );
    await click("Add to my timetable");
    await click("View scheduled tasks", "a");
    await click("Watch lesson", "a");
    await text("Understanding logic gates");
    await go("/learning?view=saved");
    await text("Understanding logic gates");
    await click("Watch history");
    await text("Resume 1:15");
    console.log(
      "Video discovery, playback progress, mentor, quiz, activity and planner passed",
    );
  } catch (error) {
    console.error(
      await page.evaluate(() => document.body.innerText.slice(-600)),
      errors,
    );
    throw error;
  } finally {
    globalThis.fetch = realFetch;
    process.env.YOUTUBE_API_KEY = process.env.GEMINI_API_KEY = "";
    await page.setRequestInterception(false);
    page.off("request", mockPlayer);
    await page.setViewport({ width: 1440, height: 960 });
  }
  await go("/dashboard/resumes");
  await click("Upload & analyze");
  const resumeFile = await page.waitForSelector(".ats-file");
  await resumeFile.uploadFile(path.resolve("server/tests/fixtures/two-column.pdf"));
  await click("Analyze resume");
  await page.waitForSelector("dialog.resume-progress[open]");
  await page.$eval("dialog.resume-progress button", (el) => el.click());
  await page.waitForSelector("dialog.resume-progress", {hidden:true});
  assert.equal(await page.$(".ats-result"), null);
  // Reproduce Vite's empty 500 response during an interrupted API connection.
  const simulateProxyOutage = (req) =>
    req.url().endsWith("/api/career/resume-analysis")
      ? req.respond({status:500,contentType:"text/plain",body:""})
      : req.continue();
  await page.setRequestInterception(true);
  page.on("request", simulateProxyOutage);
  await click("Analyze resume");
  await text("this browser calculated your score");
  assert.equal(await page.$eval(".ats-ring strong", (el) => el.textContent), "85/100");
  await page.setRequestInterception(false);
  page.off("request", simulateProxyOutage);
  await click("Analyze resume");
  await text("Estimated ATS score");
  assert.equal(await page.$(".resume-notice"), null);
  assert.equal(await page.$eval(".ats-ring strong", (el) => el.textContent), "85/100");
  await text("What to improve");
  await writeFile(file, "Mira Rao\nmira@example.test\nProjects\nBuilt a React planner.");
  await resumeFile.uploadFile(file);
  await page.waitForSelector(".ats-result", { hidden: true });
  await click("Analyze resume");
  await text("Estimated ATS score");
  await text("What to improve");
  await field("Job keywords (optional)", "React, SQL");
  await text("50% keyword coverage");
  await text("Missing · sql");
  await page.$eval(".gemini-review summary", (el) => el.click());
  await page.waitForSelector(".gemini-review[open] textarea", { visible: true });
  const preview = await page.$eval(".gemini-review textarea", (el) => el.value);
  assert.match(preview, /React planner/);
  assert.doesNotMatch(preview, /Mira Rao|mira@example/);
  await field("Job description (optional)", "Build React apps with SQL.");
  await click("Send to Gemini for review");
  await text("Gemini review is unavailable");
  await text("Estimated ATS score");
  const { env } = await import("../server/src/config/env.js");
  const previousFetch = globalThis.fetch;
  try {
    env.aiEnabled = true;
    process.env.GEMINI_API_KEY = "browser-test";
    globalThis.fetch = async (url, options) => {
      assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
      const payload = JSON.parse(options.body);
      const input = JSON.parse(payload.contents[0].parts[0].text);
      assert.equal(input.resume, preview);
      assert.equal(input.jobDescription, "Build React apps with SQL.");
      const report = {
        feedback: ["Describe how the planner works."],
        rewrites: [{
          original: "Built a React planner.",
          suggested: "Developed a planner using React.",
          reason: "Make the tool explicit.",
        }],
        grammar: [],
        skillGaps: ["Practice SQL queries."],
        careerSteps: ["Build a persistence layer."],
        jobMatch: { summary: "Partial fit", matches: ["React"], gaps: ["SQL"] },
      };
      return Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify(report) }] } }],
      });
    };
    await click("Send to Gemini for review");
    await text("Developed a planner using React.");
    await text("Job description match");
    await text("Build a persistence layer.");
    await field("Job description (optional)", "Update the role");
    assert.equal(await page.$(".review-results"), null);
  } finally {
    globalThis.fetch = previousFetch;
    env.aiEnabled = false;
    process.env.GEMINI_API_KEY = "";
  }
  await click("Edit and improve resume");
  await text("Confirm and save resume");
  assert.equal(await page.$eval('label:has(input[maxlength="160"]) input',el=>el.value),"student");
  await click("Cancel");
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
  await click("Customize template");
  await text("Body size (pt)");
  await click("Fit to one page");
  await text("fits on one page");
  await click("Export PDF");
  await text("PDF downloaded for revision");
  await go("/dashboard/jobs");
  await text("Backend intern");
  await text("Build projects using React and SQL.");
  await page.waitForSelector(".fit-dial");
  await text("Skills unlisted");
  await text("No skill overlap");
  await text("Fair match");
  assert.equal((await page.$$(".opening")).length,4);
  assert(await page.$eval(".job-resume select", el => parseFloat(getComputedStyle(el).paddingLeft) >= 27));
  if (process.env.JOB_BOARD_PREVIEW) await page.screenshot({path:"docs/job-board.png"});
  assert.equal(await page.$eval(".opening-grid", (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length),2);
  await page.type("#opening-query","unlisted-company");
  await click("Search");
  await text("No openings match these filters.");
  await click("Clear filters");
  await page.locator('.job-bookmark[aria-label="Save Backend intern"]').click();
  await page.waitForSelector('.job-bookmark[aria-pressed="true"]');
  await page.reload({waitUntil:"domcontentloaded"});
  await click("Saved jobs");
  await page.waitForSelector('.job-bookmark[aria-pressed="true"]');
  await page.locator(".job-bookmark").click();
  await text("No saved jobs yet");
  await click("All jobs");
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
  await click("ATS score");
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
  await go("/dashboard/resumes");
  await text("Saved resumes");
  await page.waitForSelector(".resume-rating");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), "Saved resumes fit on a phone");
  await page.$eval(".resume-tabs button:nth-child(2)", (el) => el.click());
  await text("Recent document tasks");
  await click("View analysis");
  await text("Estimated ATS score");
  await field("Resume name", "From history");
  await click("Save resume");
  await text("Resume editor");
  await click("Gemini overview");
  await text("Developed a planner using React.");
  await click("ATS score");
  await text("Document readiness");
  await go("/dashboard/resumes");
  await text("From history");
  await click("From history", "a");
  await text("Resume editor");
  await click("Gemini overview");
  await text("Developed a planner using React.");
  await click("Show preview");
  await text("A4 preview");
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
  await text("Backend intern");
  if (process.env.JOB_BOARD_PREVIEW) await page.screenshot({path:"docs/job-board-mobile.png"});
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), "Mobile job cards must fit");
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
    "Browser checks passed for sign-in, cancellation, upload analysis, job matching, import review, autosave, export, tailored copies, profile audit, section ordering, mobile history, saving and reopening Gemini feedback, and role isolation.",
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
