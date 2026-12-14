import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-with-more-than-32-characters";
process.env.QR_SECRET = "test-qr-secret-with-more-than-32-characters";
const { createApp } = await import("../src/app.js");
const app = createApp();
test("health accurately reports unavailable database", async () => {
  const r = await request(app).get("/api/health").expect(503);
  assert.equal(r.body.status, "unavailable");
});
test("all private collections reject unauthenticated reads", async () => {
  for (const route of [
    "users",
    "courses",
    "departments",
    "classrooms",
    "attendance/records",
    "attendance/sessions",
    "grades",
    "assignments",
    "materials",
    "announcements",
    "notifications",
    "analytics",
    "analytics/activity",
    "timetable",
    "guidance",
    "guidance/market",
  ])
    await request(app)
      .get("/api/" + route)
      .expect(401);
});
test("malformed and expired session cookies fail closed", async () => {
  const r = await request(app)
    .get("/api/auth/me")
    .set("Cookie", "sc_session=invalid")
    .expect(401);
  assert.match(r.body.error.message, /expired/);
});
test("register rejects privilege injection before touching the database", async () => {
  for (const role of ["teacher", "admin"])
    await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test",
        email: "test@college.edu",
        password: "StrongPassword123",
        role,
      })
      .expect(400);
});
test("credential validators reject object-based query injection", async () => {
  await request(app)
    .post("/api/auth/login")
    .send({ email: { $ne: null }, password: { $ne: null } })
    .expect(400);
});
test("malformed JSON produces a safe structured error", async () => {
  const r = await request(app)
    .post("/api/auth/login")
    .set("Content-Type", "application/json")
    .send("{broken")
    .expect(400);
  assert.equal(r.body.error.message, "Invalid JSON request.");
});
test("CORS allows configured origins and rejects unknown origins", async () => {
  const r = await request(app)
    .options("/api/auth/login")
    .set("Origin", "http://localhost:5173")
    .set("Access-Control-Request-Method", "POST")
    .expect(204);
  assert.equal(
    r.headers["access-control-allow-origin"],
    "http://localhost:5173",
  );
  await request(app)
    .post("/api/auth/login")
    .set("Origin", "https://untrusted.example")
    .send({})
    .expect(403);
});
test("security headers and private cache policy are set", async () => {
  const r = await request(app).get("/api/courses").expect(401);
  assert.equal(r.headers["x-content-type-options"], "nosniff");
  assert.equal(r.headers["cache-control"], "no-store");
  assert.equal(r.headers["x-powered-by"], undefined);
  assert.match(r.headers["content-security-policy"], /frame-ancestors 'none'/);
});
