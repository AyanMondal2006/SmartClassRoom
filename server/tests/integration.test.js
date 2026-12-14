import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import crypto from "node:crypto";
process.env.NODE_ENV = "test";
Object.assign(process.env,{AI_ENABLED:"false", OPENAI_API_KEY:"", GEMINI_API_KEY:"",AI_BASE_URL:"https://api.groq.com/openai/v1",AI_MODEL:"openai/gpt-oss-20b"});
process.env.JWT_SECRET = "test-jwt-secret-with-more-than-32-characters";
process.env.QR_SECRET = "test-qr-secret-with-more-than-32-characters";
process.env.STORAGE_DRIVER = "local";
const { connectDatabase } = await import("../src/config/db.js");
const M = await import("../src/models/index.js");
const { createApp } = await import("../src/app.js");
const { testOutbox } = await import("../src/services/mail.js");
const { removeFile } = await import("../src/services/storage.js");
let repl,
  app,
  admin,
  teacher,
  student,
  other,
  outsider,
  teacher2,
  department,
  room,
  course,
  course2,
  studentId,
  otherId,
  assignment,
  submission;
const pass = "IntegrationPassword123!";
async function account(email) {
  const agent = request.agent(app);
  const r = await agent
    .post("/api/auth/login")
    .send({ email, password: pass })
    .expect(200);
  return { agent, csrf: r.body.csrfToken, user: r.body.user };
}
const write = (who, method, url, body) =>
  who.agent[method](url)
    .set("x-csrf-token", who.csrf)
    .send(body || {});
before(
  async () => {
    const testDb =
      "smartclassroom_test_" + crypto.randomBytes(10).toString("hex");
    if (process.env.TEST_MONGODB_URI) {
      await connectDatabase(process.env.TEST_MONGODB_URI, { dbName: testDb });
    } else {
      repl = await MongoMemoryReplSet.create({
        replSet: {
          count: 1,
          storageEngine: "wiredTiger",
          args: process.platform === "win32" ? [] : ["--nounixsocket"],
        },
      });
      await connectDatabase(repl.getUri(testDb));
    }
    await M.ensureIndexes();
    app = createApp();
    const passwordHash = await bcrypt.hash(pass, 12);
    const users = await M.User.create(
      ["admin", "teacher", "student", "other", "outside", "teacher2"].map(
        (name, i) => ({
          name,
          email: `${name}@test.edu`,
          role: i === 0 ? "admin" : [1, 5].includes(i) ? "teacher" : "student",
          passwordHash,
        }),
      ),
    );
    studentId = String(users[2]._id);
    otherId = String(users[3]._id);
    await M.TeacherProfile.create([
      { user: users[1]._id, employeeId: "T1" },
      { user: users[5]._id, employeeId: "T2" },
    ]);
    [admin, teacher, student, other, outsider, teacher2] = await Promise.all(
      ["admin", "teacher", "student", "other", "outside", "teacher2"].map((n) =>
        account(`${n}@test.edu`),
      ),
    );
    department = (
      await write(admin, "post", "/api/departments", {
        name: "Engineering",
        code: "ENG",
      }).expect(201)
    ).body.department;
    room = (
      await write(admin, "post", "/api/classrooms", {
        name: "A101",
        building: "A",
        capacity: 30,
        type: "Lecture hall",
      }).expect(201)
    ).body.classroom;
    course = (
      await write(admin, "post", "/api/courses", {
        title: "Digital Systems",
        code: "ECE201",
        term: "2026",
        section: "A",
        department: department._id,
        teacher: teacher.user._id,
        credits: 3,
      }).expect(201)
    ).body.course;
    course2 = (
      await write(admin, "post", "/api/courses", {
        title: "Networks",
        code: "ECE202",
        term: "2026",
        section: "A",
        department: department._id,
        teacher: teacher2.user._id,
        credits: 3,
      }).expect(201)
    ).body.course;
    await write(admin, "post", `/api/courses/${course._id}/enrollments`, {
      student: studentId,
    }).expect(201);
    await write(admin, "post", `/api/courses/${course._id}/enrollments`, {
      student: otherId,
    }).expect(201);
  },
  { timeout: 180000 },
);
after(async () => {
  if (
    mongoose.connection.readyState === 1 &&
    mongoose.connection.name.startsWith("smartclassroom_test_")
  )
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (repl) await repl.stop();
});
test("public signup cannot set admin or teacher privileges", async () => {
  for (const role of ["admin", "teacher"])
    await request(app)
      .post("/api/auth/register")
      .send({
        name: "Attacker",
        email: "attack@test.edu",
        password: pass,
        role,
      })
      .expect(400);
  const r = await request(app)
    .post("/api/auth/register")
    .send({ name: "New Student", email: "new@test.edu", password: pass })
    .expect(201);
  assert.equal(r.body.user.role, "student");
  assert.equal(
    await M.StudentProfile.countDocuments({ user: r.body.user._id }),
    1,
  );
});
test("auth, RBAC, CSRF and origin checks reject unauthorized requests", async () => {
  await request(app).get("/api/courses").expect(401);
  await student.agent.get("/api/users").expect(403);
  await admin.agent
    .post("/api/departments")
    .send({ name: "Bad", code: "BAD" })
    .expect(403);
  await request(app)
    .post("/api/auth/login")
    .set("Origin", "https://evil.example")
    .send({ email: "student@test.edu", password: pass })
    .expect(403);
});
test("admin creates profiles; duplicate enrollment and unrelated teacher access fail", async () => {
  const r = await write(admin, "post", "/api/users", {
    name: "Faculty",
    email: "faculty@test.edu",
    password: pass,
    role: "teacher",
    identifier: "FAC99",
    department: department._id,
  }).expect(201);
  assert.equal(
    await M.TeacherProfile.countDocuments({ user: r.body.user._id }),
    1,
  );
  await write(admin, "post", `/api/courses/${course._id}/enrollments`, {
    student: studentId,
  }).expect(409);
  await teacher2.agent
    .get(`/api/courses/${course._id}/enrollments`)
    .expect(403);
});
test("concurrent timetable conflicts serialize; adjacent slots work", async () => {
  const body = {
    course: course._id,
    classroom: room._id,
    day: 1,
    startMinute: 540,
    endMinute: 600,
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
  };
  const r = await Promise.all([
    write(admin, "post", "/api/timetable", body),
    write(admin, "post", "/api/timetable", {
      ...body,
      startMinute: 550,
      endMinute: 620,
    }),
  ]);
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
  await write(admin, "post", "/api/timetable", {
    ...body,
    startMinute: 630,
    endMinute: 690,
  }).expect(201);
  await write(admin, "post", "/api/timetable", {
    ...body,
    course: course2._id,
    startMinute: 560,
    endMinute: 580,
  }).expect(409);
});
test("attendance is persisted and student views are private", async () => {
  const id = (
    await write(teacher, "post", "/api/attendance/sessions", {
      course: course._id,
      date: "2026-01-20",
    }).expect(201)
  ).body.session._id;
  await write(teacher, "post", `/api/attendance/sessions/${id}/records`, {
    records: [
      { student: studentId, status: "present" },
      { student: otherId, status: "absent" },
    ],
  }).expect(200);
  const r = await student.agent
    .get("/api/attendance/records?student=" + otherId)
    .expect(200);
  assert.equal(r.body.records.length, 1);
  assert.equal(r.body.records[0].student._id, studentId);
  await student.agent.get(`/api/attendance/sessions/${id}`).expect(403);
  await write(teacher, "post", `/api/attendance/sessions/${id}/close`).expect(
    200,
  );
  await write(teacher, "post", `/api/attendance/sessions/${id}/records`, {
    records: [{ student: studentId, status: "absent" }],
  }).expect(409);
});
test("QR rotation, enrollment authorization and replay protection", async () => {
  const id = (
    await write(teacher, "post", "/api/attendance/sessions", {
      course: course._id,
      date: "2026-01-21",
    }).expect(201)
  ).body.session._id;
  const first = (
    await write(teacher, "post", `/api/attendance/sessions/${id}/qr`).expect(
      200,
    )
  ).body.token;
  const second = (
    await write(teacher, "post", `/api/attendance/sessions/${id}/qr`).expect(
      200,
    )
  ).body.token;
  await write(student, "post", "/api/attendance/check-in", {
    token: first,
  }).expect(400);
  await write(outsider, "post", "/api/attendance/check-in", {
    token: second,
  }).expect(403);
  await write(student, "post", "/api/attendance/check-in", {
    token: second,
  }).expect(201);
  await write(student, "post", "/api/attendance/check-in", {
    token: second,
  }).expect(409);
  await write(teacher, "post", `/api/attendance/sessions/${id}/close`).expect(
    200,
  );
  await write(other, "post", "/api/attendance/check-in", {
    token: second,
  }).expect(409);
});
test("assignment → private file submission → draft grade → published result", async () => {
  assignment = (
    await write(teacher, "post", "/api/assignments", {
      course: course._id,
      title: "Circuit design",
      description: "Solve the circuit.",
      dueAt: new Date(Date.now() + 86400000).toISOString(),
      maxPoints: 100,
    }).expect(201)
  ).body.assignment;
  const r = await student.agent
    .post(`/api/assignments/${assignment._id}/submissions`)
    .set("x-csrf-token", student.csrf)
    .field("text", "Worked solution")
    .attach("file", Buffer.from("My answer"), {
      filename: "answer.txt",
      contentType: "text/plain",
    })
    .expect(201);
  submission = r.body.submission;
  await other.agent.get(`/api/submissions/${submission._id}/file`).expect(403);
  await teacher.agent
    .get(`/api/submissions/${submission._id}/file`)
    .expect(200);
  await write(teacher2, "post", `/api/submissions/${submission._id}/grade`, {
    score: 80,
    published: true,
  }).expect(403);
  await write(teacher, "post", `/api/submissions/${submission._id}/grade`, {
    score: 101,
    published: true,
  }).expect(400);
  await write(teacher, "post", `/api/submissions/${submission._id}/grade`, {
    score: 88,
    feedback: "Well done",
    published: false,
  }).expect(200);
  assert.equal((await student.agent.get("/api/grades")).body.grades.length, 0);
  await write(teacher, "post", `/api/submissions/${submission._id}/grade`, {
    score: 88,
    feedback: "Well done",
    published: true,
  }).expect(200);
  assert.equal(
    (await student.agent.get("/api/grades")).body.grades[0].score,
    88,
  );
  assert.equal((await other.agent.get("/api/grades")).body.grades.length, 0);
  await write(
    student,
    "post",
    `/api/assignments/${assignment._id}/submissions`,
    { text: "New answer" },
  ).expect(409);
  await removeFile(submission.file);
});
test("file signature validation and resource authorization", async () => {
  await teacher.agent
    .post("/api/materials")
    .set("x-csrf-token", teacher.csrf)
    .field("course", course._id)
    .field("title", "Spoofed PDF")
    .attach("file", Buffer.from("bad pdf"), {
      filename: "bad.pdf",
      contentType: "application/pdf",
    })
    .expect(400);
  const r = await teacher.agent
    .post("/api/materials")
    .set("x-csrf-token", teacher.csrf)
    .field("course", course._id)
    .field("title", "Notes")
    .attach("file", Buffer.from("Legitimate notes"), {
      filename: "notes.txt",
      contentType: "text/plain",
    })
    .expect(201);
  await outsider.agent
    .get(`/api/materials/${r.body.material._id}/file`)
    .expect(403);
  await student.agent
    .get(`/api/materials/${r.body.material._id}/file`)
    .expect(200);
  await write(
    teacher,
    "delete",
    `/api/materials/${r.body.material._id}`,
  ).expect(200);
});
test("announcement and notification scopes are enforced", async () => {
  await write(teacher, "post", "/api/announcements", {
    title: "Class reminder",
    body: "Bring your notebook.",
    scope: "course",
    course: course._id,
    roles: ["student"],
  }).expect(201);
  assert.equal(
    (await student.agent.get("/api/announcements")).body.announcements.length,
    1,
  );
  assert.equal(
    (await outsider.agent.get("/api/announcements")).body.announcements.length,
    0,
  );
  const notifications = (await student.agent.get("/api/notifications")).body
    .notifications;
  await write(
    other,
    "post",
    `/api/notifications/${notifications[0]._id}/read`,
  ).expect(404);
  await write(teacher, "post", "/api/announcements", {
    title: "Global",
    body: "Test",
    scope: "global",
    roles: ["student"],
  }).expect(403);
});
test("analytics respects course and student ownership", async () => {
  const r = await student.agent.get("/api/analytics").expect(200);
  assert.equal(r.body.stats.performance, 88);
  assert.equal(r.body.stats.courses, 1);
  assert.equal(
    (await outsider.agent.get("/api/analytics")).body.stats.courses,
    0,
  );
});
test("reset tokens are single-use and password changes revoke sessions", async () => {
  await request(app)
    .post("/api/auth/forgot-password")
    .send({ email: "other@test.edu" })
    .expect(200);
  const token = testOutbox.at(-1).text.match(/token=([a-f\d]+)/)[1];
  await request(app)
    .post("/api/auth/reset-password")
    .send({ token, password: "ChangedPassword123!" })
    .expect(200);
  await other.agent.get("/api/auth/me").expect(401);
  await request(app)
    .post("/api/auth/reset-password")
    .send({ token, password: "AgainPassword123!" })
    .expect(400);
});
test("unconfigured AI returns an explicit disabled response", async () => {
  await write(student, "post", "/api/ai/ask", {
    course: course._id,
    question: "Explain gates.",
  }).expect(503);
});

const guidancePrefs = {
  field: "engineering",
  branch: "electronics",
  year: 1,
  goal: "internship",
  interests: ["embedded", "chips"],
  familiar: ["embedded.logic"],
  weeklyHours: 3,
  days: [0, 3, 6],
  region: "India",
  openingTypes: ["internship", "job"],
  alerts: true,
};
test("student tools persist private entries and support shared posts", async () => {
  const base = "/api/workspace";
  await teacher.agent.get(base + "/entries/resume").expect(403);
  const resume = {
    title: "Student resume",
    template: "Classic",
    text: "Education\nProjects\nBuilt a SQL report.",
  };
  await write(student, "put", base + "/entries/resume", resume).expect(200);
  assert.equal(
    (await student.agent.get(base + "/entries/resume")).body.items[0].data.text,
    resume.text,
  );
  assert.equal(
    (await outsider.agent.get(base + "/entries/resume")).body.items.length,
    0,
  );
  const task = {
    title: "Practise DSA",
    source: "Syllabus",
    minutes: 25,
    due: "2026-11-30",
    status: "Pending",
  };
  await write(student, "post", base + "/syllabus", { topics: [task] }).expect(
    201,
  );
  const id = (await student.agent.get(base + "/entries/task")).body.items[0]
    ._id;
  await write(outsider, "put", base + "/entries/task/" + id, {
    ...task,
    status: "Completed",
  }).expect(404);
  await write(student, "put", base + "/entries/task/" + id, {
    ...task,
    status: "Completed",
  }).expect(200);
  await write(student, "put", base + "/entries/coding", {
    leetcode: "https://leetcode.com/u/student",
    codechef: "",
  }).expect(200);
  await write(student, "put", base + "/entries/coding", {
    leetcode: "https://example.com/student",
    codechef: "",
  }).expect(400);
  await write(student, "post", base + "/community", {
    body: "I practised explaining my project.",
  }).expect(201);
  const post = (await outsider.agent.get(base + "/community")).body.items[0];
  await write(outsider, "put", base + "/community/" + post._id + "/like", {
    liked: true,
  }).expect(204);
  await write(outsider, "post", base + "/community/" + post._id + "/comments", {
    body: "What did you learn?",
  }).expect(201);
  const updated = (await student.agent.get(base + "/community")).body.items[0];
  assert.equal(updated.likeCount, 1);
  assert.equal(updated.liked, false);
  assert.equal(updated.comments[0].author.name, outsider.user.name);
});
test("extended student setup retains existing answers and uploads remain account-scoped", async () => {
  const agent = request.agent(app);
  const signup = await agent
    .post("/api/auth/register")
    .send({ name: "New learner", email: "learning@test.edu", password: pass })
    .expect(201);
  const other = { agent, csrf: signup.body.csrfToken };
  await write(other, "put", "/api/guidance/profile", guidancePrefs).expect(200);
  const old = (await other.agent.get("/api/guidance/setup")).body;
  assert.equal(old.complete, false);
  assert.equal(old.profile.branch, guidancePrefs.branch);
  const updated = {
    ...guidancePrefs,
    priority: "Career preparation",
    hobbies: ["Music"],
    sessionMinutes: 15,
    aspiration: "Build a music portfolio",
    learningStyle: "Projects",
    targetRole: "Data analyst",
  };
  await write(other, "put", "/api/guidance/profile", updated).expect(200);
  assert.deepEqual((await other.agent.get("/api/guidance/setup")).body, {
    complete: true,
  });
  const plan = (await other.agent.get("/api/guidance")).body.plan;
  assert.ok(
    plan.week
      .flatMap((d) => d.blocks)
      .some((b) => b.kind === "goal" && b.title.includes("Music")),
  );
  assert.ok(
    plan.week
      .flatMap((d) => d.blocks)
      .filter((b) => b.kind === "study")
      .every((b) => b.minutes <= 15),
  );
  await write(other, "patch", "/api/auth/profile", {
    name: "Music student",
    bio: "Learning SQL",
    photo: "data:text/html,invalid",
  }).expect(400);
  await write(other, "patch", "/api/auth/profile", {
    name: "Music student",
    bio: "Learning SQL",
  }).expect(200);
  assert.equal(
    (await other.agent.get("/api/auth/me")).body.user.bio,
    "Learning SQL",
  );
  assert.notEqual(
    (await outsider.agent.get("/api/auth/me")).body.user.bio,
    "Learning SQL",
  );
});
test("student intake is persistent, student-owned, editable and requires CSRF", async () => {
  await teacher.agent.get("/api/guidance").expect(403);
  await admin.agent.get("/api/guidance").expect(403);
  const empty = await outsider.agent.get("/api/guidance").expect(200);
  assert.equal(empty.body.profile, null);
  await student.agent
    .put("/api/guidance/profile")
    .send(guidancePrefs)
    .expect(403);
  await write(student, "put", "/api/guidance/profile", {
    ...guidancePrefs,
    student: outsider.user._id,
  }).expect(400);
  await write(student, "put", "/api/guidance/profile", guidancePrefs).expect(
    200,
  );
  const p = await M.GuidanceProfile.findOne({ student: studentId }).lean();
  await write(student, "put", "/api/guidance/profile", {
    ...guidancePrefs,
    weeklyHours: 4,
  }).expect(200);
  const saved = await student.agent.get("/api/guidance").expect(200);
  assert.equal(saved.body.profile.weeklyHours, 4);
  assert.equal(saved.body.plan.total, 6);
  assert.equal(saved.body.plan.roadmaps[0].milestones[0].minutes, 30);
  assert.equal(
    +p.alertsSince,
    +(await M.GuidanceProfile.findOne({ student: studentId })).alertsSince,
  );
  assert.equal((await outsider.agent.get("/api/guidance")).body.profile, null);
});
test("failed and passed checkpoints adapt the plan, enforce prerequisites and protect private evidence", async () => {
  const log = {
    task: "embedded.logic",
    action: "check",
    answer: 0,
    note: "Private lab notes covering all four inputs.",
    projectUrl: "https://example.edu/my-logic",
  };
  await write(student, "post", "/api/guidance/progress", {
    ...log,
    task: "embedded.timing",
  }).expect(409);
  const failed = await write(
    student,
    "post",
    "/api/guidance/progress",
    log,
  ).expect(200);
  assert.equal(failed.body.status, "practice");
  assert.match(
    (await student.agent.get("/api/guidance")).body.plan.reasons.join(" "),
    /extra minutes/,
  );
  await Promise.all(
    [1, 2].map(() =>
      write(student, "post", "/api/guidance/progress", {
        ...log,
        answer: 1,
      }).expect(200),
    ),
  );
  const done = (await student.agent.get("/api/guidance")).body.plan;
  assert.equal(done.completed, 1);
  assert.equal(done.roadmaps[0].milestones[1].actionable, true);
  assert.equal(done.notebook[0].attempts, 2);
  await write(outsider, "put", "/api/guidance/profile", {
    ...guidancePrefs,
    alerts: false,
  }).expect(200);
  const otherData = await outsider.agent
    .get("/api/guidance?student=" + studentId)
    .expect(200);
  assert.equal(otherData.body.plan.notebook.length, 0);
  await write(student, "put", "/api/guidance/profile", {
    ...guidancePrefs,
    interests: ["data"],
    familiar: [],
  }).expect(200);
  const switched = (await student.agent.get("/api/guidance")).body.plan;
  assert.equal(switched.completed, 0);
  assert.equal(switched.notebook.length, 1);
  await write(student, "put", "/api/guidance/profile", guidancePrefs).expect(
    200,
  );
});
test("employer refresh persists matches and deduplicated notifications, handles outages, opt-out and closed roles", async () => {
  const { refreshSource, deliverCareerAlerts } =
    await import("../src/guidance/market.js");
  const { feedSources } = await import("../src/guidance/feeds.js");
  const board = feedSources("canonical").find((s) => s.type === "jobs"),
    start = new Date();
  const mock = {
    kind: "internship",
    source: board.key,
    publisher: board.label,
    externalId: "closed-test",
    title: "Embedded Systems Intern",
    url: "https://example.edu/jobs/1",
    location: "Bengaluru",
    topics: ["embedded"],
    publishedAt: start,
  };
  await refreshSource(board, start, async () => [
    mock,
    { ...mock, externalId: "usa", location: "Remote, United States" },
    { ...mock, externalId: "undated", publishedAt: null },
  ]);
  await deliverCareerAlerts(start);
  await deliverCareerAlerts(start);
  const own = await M.Notification.find({
    user: studentId,
    careerKey: { $exists: true },
  });
  assert.equal(own.length, 1);
  assert.equal(
    await M.Notification.countDocuments({
      user: outsider.user._id,
      careerKey: { $exists: true },
    }),
    0,
  );
  const page = await student.agent.get("/api/guidance/market").expect(200);
  assert.equal(page.body.jobs.length, 2);
  await student.agent
    .get("/api/guidance/openings/" + own[0].careerKey)
    .expect(200);
  await refreshSource(board, new Date(+start + 1000), async () => {
    throw new Error("test provider offline");
  });
  assert.equal(
    (await student.agent.get("/api/guidance/market")).body.sources.find(
      (s) => s.key === board.key,
    ).status,
    "unavailable",
  );
  assert.equal(
    await M.CareerItem.countDocuments({ source: board.key, active: true }),
    3,
  );
  await write(student, "put", "/api/guidance/profile", {
    ...guidancePrefs,
    alerts: false,
  }).expect(200);
  await refreshSource(board, new Date(+start + 2000), async () => [
    { ...mock, externalId: "newer", publishedAt: new Date(+start + 2000) },
  ]);
  await deliverCareerAlerts(new Date(+start + 3000));
  assert.equal(
    await M.Notification.countDocuments({
      user: studentId,
      careerKey: { $exists: true },
    }),
    1,
  );
  await student.agent
    .get("/api/guidance/openings/" + own[0].careerKey)
    .expect(404);
  assert.equal(
    await M.CareerItem.countDocuments({ source: board.key, active: true }),
    1,
  );
});
test("study session retries are idempotent and only affect the owner's private workload", async () => {
  const entry = {
    task: "chips.mux",
    minutes: 25,
    requestId: crypto.randomUUID(),
  };
  await Promise.all(
    [1, 2].map(() =>
      write(student, "post", "/api/guidance/study-sessions", entry).expect(200),
    ),
  );
  assert.equal(
    await M.StudySession.countDocuments({
      student: studentId,
      requestId: entry.requestId,
    }),
    1,
  );
  const plan = (await student.agent.get("/api/guidance")).body.plan;
  assert.equal(plan.recentMinutes, 25);
  assert.equal(
    plan.roadmaps.find((t) => t.id === "chips").milestones[0].remaining,
    35,
  );
  assert.equal(
    (await outsider.agent.get("/api/guidance")).body.plan.recentMinutes,
    0,
  );
  await write(student, "post", "/api/guidance/study-sessions", {
    ...entry,
    minutes: 50,
  }).expect(409);
  await write(student, "post", "/api/guidance/study-sessions", {
    ...entry,
    requestId: crypto.randomUUID(),
    task: "chips.bench",
  }).expect(409);
});
test("only the student's enrolled deadlines and published assessments influence the plan", async () => {
  const dueAt = new Date(Date.now() + 2 * 86400000);
  const make = (title, courseId) =>
    M.Assignment.create({
      title,
      description: "Integration fixture for course planning.",
      course: courseId,
      createdBy: teacher.user._id,
      dueAt,
      maxPoints: 100,
    });
  const [due, graded, draft, otherCourse] = await Promise.all([
    make("Upcoming lab hand-in", course),
    make("Published signal quiz", course),
    make("Private draft quiz", course),
    make("Different class deadline", course2),
  ]);
  for (const [assignment, published] of [
    [graded, true],
    [draft, false],
  ]) {
    const sub = await M.Submission.create({
      student: studentId,
      course,
      assignment: assignment._id,
      text: "My work on the quiz.",
    });
    await M.Grade.create({
      student: studentId,
      course,
      assignment: assignment._id,
      submission: sub._id,
      gradedBy: teacher.user._id,
      score: 48,
      published,
    });
  }
  await write(student, "put", "/api/guidance/profile", {
    ...guidancePrefs,
    weeklyHours: 10,
    days: [0, 1, 2, 3, 4, 5, 6],
  }).expect(200);
  const plan = (await student.agent.get("/api/guidance").expect(200)).body.plan;
  const blocks = plan.week.flatMap((d) => d.blocks);
  assert.ok(
    blocks.some((b) => b.kind === "assignment" && b.title === due.title),
  );
  assert.ok(
    blocks.some(
      (b) => b.kind === "course review" && b.title.includes(graded.title),
    ),
  );
  assert.ok(!JSON.stringify(plan).includes(draft.title));
  assert.ok(!JSON.stringify(plan).includes(otherCourse.title));
  assert.ok(
    !JSON.stringify(
      (await outsider.agent.get("/api/guidance")).body.plan,
    ).includes(graded.title),
  );
});
test("activity endpoint aggregates study logs, tasks and attendance by year with strict isolation", async () => {
  const year = new Date().getFullYear();
  const today = (await student.agent.get("/api/settings").expect(200)).body
    .campusToday;
  const logRes = await write(student, "post", "/api/analytics/study-log", {
    date: today,
    minutes: 45,
    subject: "Verilog RTL Practice",
    note: "Built testbench",
  }).expect(201);
  assert.ok(logRes.body.log?._id);

  // Reject future study logs and invalid years.
  await write(student, "post", "/api/analytics/study-log", {
    date: "2099-12-31",
    minutes: 20,
    subject: "Future",
  }).expect(400);
  await student.agent.get("/api/analytics/activity?year=abc").expect(400);

  const act = (
    await student.agent.get(`/api/analytics/activity?year=${year}`).expect(200)
  ).body;
  assert.equal(act.year, year);
  assert.ok(act.summary.totalStudyMinutes >= 45);
  assert.ok(act.days[today]?.studyMinutes >= 45);
  assert.ok(
    act.days[today]?.studyItems.some(
      (item) => item.label === "Verilog RTL Practice",
    ),
  );

  // Outsider cannot see or delete student's study log.
  const outsiderAct = (
    await outsider.agent.get(`/api/analytics/activity?year=${year}`).expect(200)
  ).body;
  assert.equal(outsiderAct.days[today]?.studyMinutes || 0, 0);
  await write(
    outsider,
    "delete",
    `/api/analytics/study-log/${logRes.body.log._id}`,
  ).expect(404);
  await write(
    student,
    "delete",
    `/api/analytics/study-log/${logRes.body.log._id}`,
  ).expect(204);
});
