import test from "node:test";
import assert from "node:assert/strict";
import { catalog, tracks, taskByKey } from "../src/guidance/curriculum.js";
import { profileInput, progressInput } from "../src/guidance/validation.js";
import {
  buildPlan,
  studyDates,
  checkpointOutcome,
} from "../src/guidance/planner.js";
import {
  feedSources,
  jobItems,
  newsItems,
  fetchSource,
  matchesRegion,
} from "../src/guidance/feeds.js";
const p = {
  field: "engineering",
  branch: "electronics",
  year: 1,
  goal: "internship",
  interests: ["embedded", "chips"],
  familiar: [],
  weeklyHours: 4,
  days: [3, 6],
  region: "India",
  openingTypes: ["internship", "job"],
  alerts: true,
};
const today = "2026-11-23",
  now = new Date(today + "T12:00:00Z");
const sources = feedSources("canonical"),
  board = sources.find((s) => s.type === "jobs"),
  news = sources.find((s) => s.key === "mit");
test("curriculum has a real video, three stable checkpoints and a source for each track", () => {
  for (const [id, t] of Object.entries(tracks)) {
    assert.match(
      t.resource.url,
      /^https:\/\/www.youtube.com\/watch\?v=[\w-]{11}$/,
    );
    assert.equal(t.tasks.length, 3);
    assert.equal(catalog().tracks[id].skillKeys.length, 3);
    assert.ok(t.source.url.startsWith("https://"));
    for (const x of t.tasks) {
      assert.ok(x.options[x.answer]);
      assert.equal(taskByKey.get(id + "." + x.id).title, x.title);
    }
  }
  assert.ok(catalog().suggested.electronics.includes("chips"));
});
test("profile rejects foreign skill, incompatible branch, duplicate days and identity injection", () => {
  assert.ok(profileInput.safeParse(p).success);
  for (const change of [
    { student: "another" },
    { branch: "design" },
    { familiar: ["software.tests"] },
    { days: [1, 1] },
    { weeklyHours: 0 },
    { interests: [] },
  ])
    assert.ok(!profileInput.safeParse({ ...p, ...change }).success);
});
test("milestone validation requires evidence, an answer for checks and safe project links", () => {
  const q = {
    task: "embedded.logic",
    action: "check",
    answer: 1,
    note: "I checked every combination.",
    projectUrl: "https://example.edu/project",
  };
  assert.ok(progressInput.safeParse(q).success);
  for (const change of [
    { task: "bogus" },
    { note: "x" },
    { answer: undefined },
    { student: "x" },
    { projectUrl: "javascript:alert(1)" },
  ])
    assert.ok(!progressInput.safeParse({ ...q, ...change }).success);
});
test("rolling week respects study days, year and maximum hours across month boundaries", () => {
  assert.deepEqual(studyDates("2026-11-29", [0, 2]), [
    "2026-11-29",
    "2026-12-01",
  ]);
  for (const hours of [1, 4, 20]) {
    const plan = buildPlan({ ...p, weeklyHours: hours }, [], [], today);
    assert.deepEqual(
      plan.week.map((d) => d.date),
      ["2026-11-25", "2026-11-28"],
    );
    assert.ok(plan.minutesPlanned <= hours * 60);
    for (const d of plan.week) {
      assert.ok(d.blocks.every((b) => b.minutes > 0 && b.minutes <= 30));
      assert.ok(d.blocks.reduce((n, b) => n + b.minutes, 0) <= d.capacity);
    }
    assert.equal(plan.total, 6);
  }
});
test("familiarity adjusts a named skill without awarding a passed checkpoint", () => {
  const plan = buildPlan(
    { ...p, familiar: ["embedded.timing"] },
    [],
    [],
    today,
  );
  assert.equal(plan.roadmaps[0].milestones[1].minutes, 45);
  assert.equal(plan.completed, 0);
  assert.equal(plan.roadmaps[0].milestones[1].actionable, false);
  assert.ok(!("answer" in plan.roadmaps[0].milestones[0]));
  assert.ok(
    !("hint" in JSON.parse(JSON.stringify(plan.roadmaps[0].milestones[0]))),
  );
});
test("practice takes priority and a passed checkpoint unlocks the next milestone", () => {
  const task = taskByKey.get("chips.mux");
  assert.equal(
    checkpointOutcome(task, { action: "check", answer: 0 }).status,
    "practice",
  );
  assert.equal(
    checkpointOutcome(task, { action: "check", answer: 1 }).status,
    "completed",
  );
  const plan = buildPlan(
    p,
    [
      { task: "chips.mux", status: "practice", attempts: 1, updatedAt: now },
      {
        task: "embedded.logic",
        status: "completed",
        attempts: 2,
        updatedAt: now,
      },
    ],
    [],
    today,
  );
  assert.equal(plan.week[0].blocks[0].task, "chips.mux");
  assert.equal(plan.week[0].blocks[0].kind, "review");
  assert.equal(plan.roadmaps[0].milestones[1].actionable, true);
  assert.equal(plan.completed, 1);
  assert.equal(plan.notebook.length, 2);
  assert.ok(
    !plan.week
      .flatMap((d) => d.blocks)
      .some((b) => b.task === "embedded.logic"),
  );
});
test("planner reserves coursework before the deadline and adapts to a private grade", () => {
  const assignments = [
    { title: "Lab due Wednesday", dueDate: "2026-11-25" },
    { title: "Lab due Tuesday", dueDate: "2026-11-24" },
  ];
  const plan = buildPlan(p, [], assignments, today, {
    title: "Logic quiz",
    percent: 55,
  });
  assert.ok(
    plan.week[0].blocks.some(
      (b) => b.kind === "assignment" && b.title === assignments[0].title,
    ),
  );
  assert.ok(plan.week[0].blocks.some((b) => b.kind === "course review"));
  assert.ok(
    plan.week
      .flatMap((d) => d.blocks)
      .some((b) => b.kind === "goal" && b.title.includes("employer")),
  );
  assert.equal(plan.unscheduledAssignments[0].title, assignments[1].title);
});
test("career matching respects region boundaries, Indian city aliases and worldwide eligibility", () => {
  assert.ok(matchesRegion("India", "Bengaluru, Karnataka"));
  assert.ok(matchesRegion("Bengaluru", "Bangalore, IN"));
  assert.ok(matchesRegion("India", "Remote, worldwide"));
  assert.ok(!matchesRegion("India", "Remote, United States"));
  assert.ok(!matchesRegion("India", "Indiana, USA"));
});
test("employer adapter excludes experienced roles and refuses incomplete snapshots", () => {
  const raw = {
    id: 1,
    title: "Embedded Software Intern",
    location: { name: "India" },
    absolute_url: "https://company.example/jobs/1",
    first_published: now.toISOString(),
  };
  const rows = jobItems(board, {
    jobs: [
      raw,
      { ...raw, id: 2, title: "Senior Software Engineer" },
      { ...raw, id: 3, title: "Graduate Data Analyst" },
      { ...raw, id: 4, absolute_url: "javascript:x" },
    ],
  });
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["internship", "job"],
  );
  assert.ok(rows[0].topics.includes("embedded"));
  assert.deepEqual(rows[0].publishedAt, now);
  assert.throws(() => jobItems(board, { jobs: [], meta: { total: 4 } }));
  assert.throws(() => feedSources("../../secrets"));
});
test("RSS reads dated publisher headlines, CDATA and entities and drops unsafe or stale links", () => {
  function item(title, link, date = now.toUTCString()) {
    return (
      "<item><title>" +
      title +
      "</title><link>" +
      link +
      "</link><pubDate>" +
      date +
      "</pubDate></item>"
    );
  }
  const xml =
    "<rss><channel>" +
    item("New chip &amp; sensor design", "https://news.mit.edu/1") +
    item("<![CDATA[Power < research]]>", "http://news.mit.edu/2") +
    item("Software", "https://other.example/3") +
    item("Firmware", "https://news.mit.edu/4", "1 Jan 2020 GMT") +
    "</channel></rss>";
  const rows = newsItems(news, xml, now);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "New chip & sensor design");
  assert.equal(rows[1].url, "https://news.mit.edu/2");
  assert.throws(() => newsItems(news, "<html/>", now));
  assert.throws(() => newsItems(news, "<!DOCTYPE rss><rss/>", now));
});
test("upstream HTTP failures are surfaced and successful empty boards are supported", async () => {
  await assert.rejects(
    fetchSource(
      board,
      now,
      async () => new Response("unavailable", { status: 503 }),
    ),
    /503/,
  );
  assert.deepEqual(
    await fetchSource(board, now, async () => new Response('{"jobs":[]}')),
    [],
  );
});
test("time logs reduce unfinished work and today's budget while maintaining a checkpoint", () => {
  const profile = {
    ...p,
    interests: ["embedded"],
    weeklyHours: 2,
    days: [1, 3],
  };
  const plan = buildPlan(profile, [], [], today, null, [
    { _id: "embedded.logic", total: 75, today: 45, recent: 75 },
  ]);
  assert.equal(plan.week[0].capacity, 15);
  assert.equal(plan.recentMinutes, 75);
  assert.equal(plan.roadmaps[0].milestones[0].remaining, 10);
  assert.equal(plan.completed, 0);
  assert.ok(plan.minutesPlanned + 45 <= 120);
});

test("blank job board settings keep the default employers available", (t) => {
  const previous = process.env.CAREER_JOB_BOARDS;
  t.after(() => {
    if (previous === undefined) delete process.env.CAREER_JOB_BOARDS;
    else process.env.CAREER_JOB_BOARDS = previous;
  });
  process.env.CAREER_JOB_BOARDS = "";
  assert.ok(feedSources().some((s) => s.key === "gh-canonical"));
  process.env.CAREER_JOB_BOARDS = "cloudflare";
  assert.ok(!feedSources().some((s) => s.key === "gh-canonical"));
  assert.ok(feedSources().some((s) => s.key === "gh-cloudflare"));
});
