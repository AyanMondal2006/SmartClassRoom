import test from "node:test";
import assert from "node:assert/strict";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-with-more-than-32-characters";
process.env.QR_SECRET = "test-qr-secret-with-more-than-32-characters";
const { overlaps, withinAvailability } =
  await import("../src/services/scheduling.js");
const { attendanceSummary, createQrToken, verifyQrToken } =
  await import("../src/services/attendance.js");
const { validateFile } = await import("../src/services/storage.js");
const { register, slot, password } =
  await import("../src/validation/schemas.js");
const base = {
  day: 1,
  startMinute: 540,
  endMinute: 600,
  validFrom: "2026-01-01",
  validTo: "2026-12-31",
};
test("overlap detects intersections, allows adjacent times and separate dates", () => {
  assert.equal(overlaps(base, { ...base, startMinute: 599 }), true);
  assert.equal(
    overlaps(base, { ...base, startMinute: 600, endMinute: 660 }),
    false,
  );
  assert.equal(
    overlaps(base, { ...base, validFrom: "2027-01-01", validTo: "2027-12-31" }),
    false,
  );
  assert.equal(overlaps(base, { ...base, day: 2 }), false);
});
test("teacher availability requires full containment", () => {
  assert.equal(withinAvailability(base, []), true);
  assert.equal(
    withinAvailability(base, [{ day: 1, startMinute: 500, endMinute: 600 }]),
    true,
  );
  assert.equal(
    withinAvailability(base, [{ day: 1, startMinute: 550, endMinute: 700 }]),
    false,
  );
});
test("attendance excludes excused and counts late as attended", () => {
  assert.deepEqual(
    attendanceSummary([
      { status: "present" },
      { status: "late" },
      { status: "absent" },
      { status: "excused" },
    ]),
    { total: 3, attended: 2, percentage: 67 },
  );
  assert.equal(attendanceSummary([]).percentage, 0);
});
test("registration rejects privilege fields and weak passwords", () => {
  assert.equal(
    register.safeParse({
      name: "A",
      email: "a@college.edu",
      password: "StrongPassword123!",
      role: "admin",
    }).success,
    false,
  );
  assert.equal(password.safeParse("short").success, false);
  assert.equal(password.safeParse("🌈".repeat(25) + "Abc123").success, false);
});
test("slot validation rejects reversed times and invalid dates", () => {
  const ids = { course: "a".repeat(24), classroom: "b".repeat(24) };
  assert.equal(
    slot.safeParse({ ...base, ...ids, endMinute: 500 }).success,
    false,
  );
  assert.equal(
    slot.safeParse({ ...base, ...ids, validFrom: "2026-02-30" }).success,
    false,
  );
});
test("QR uses expiry and validated signature", () => {
  const { token, nonce } = createQrToken({ _id: "a".repeat(24) });
  const claims = verifyQrToken(token);
  assert.equal(claims.nonce, nonce);
  assert.equal(claims.exp - claims.iat, 60);
  assert.throws(() => verifyQrToken(token + "x"));
});
test("uploads reject spoofed MIME and binary text", () => {
  assert.throws(() =>
    validateFile({
      mimetype: "application/pdf",
      buffer: Buffer.from("not a PDF"),
    }),
  );
  assert.throws(() =>
    validateFile({ mimetype: "text/plain", buffer: Buffer.from([0, 1]) }),
  );
  assert.doesNotThrow(() =>
    validateFile({
      mimetype: "text/plain",
      buffer: Buffer.from("My assignment"),
    }),
  );
});
