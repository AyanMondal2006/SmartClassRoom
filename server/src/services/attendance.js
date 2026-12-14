import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import {
  AttendanceSession,
  AttendanceRecord,
  Enrollment,
} from "../models/index.js";
import { accessCourse } from "./access.js";
import { assert, ApiError } from "../utils/errors.js";
export const hashNonce = (s) =>
  crypto.createHash("sha256").update(s).digest("hex");
export function createQrToken(session) {
  const nonce = crypto.randomBytes(24).toString("hex");
  return {
    nonce,
    token: jwt.sign({ sid: String(session._id), nonce }, env.qrSecret, {
      expiresIn: 60,
      algorithm: "HS256",
      issuer: "smartclassroom-qr",
      audience: "attendance-check-in",
    }),
  };
}
export function verifyQrToken(token) {
  try {
    return jwt.verify(token, env.qrSecret, {
      algorithms: ["HS256"],
      issuer: "smartclassroom-qr",
      audience: "attendance-check-in",
    });
  } catch {
    throw new ApiError(
      400,
      "QR code is invalid or expired. Ask the teacher for a new code.",
    );
  }
}
export async function checkIn(user, token, dbSession) {
  const claims = verifyQrToken(token);
  const session = await AttendanceSession.findById(claims.sid)
    .select("+qrNonceHash +qrExpires")
    .session(dbSession);
  assert(session && !session.closed, 409, "This attendance session is closed.");
  assert(
    session.qrNonceHash === hashNonce(claims.nonce) &&
      session.qrExpires > new Date(),
    400,
    "This QR code has been replaced or expired.",
  );
  await accessCourse(user, session.course, false, dbSession);
  assert(
    session.roster.some((id) => String(id) === String(user._id)),
    403,
    "You are not on this session’s roster.",
  );
  const current = await AttendanceRecord.findOne({
    session: session._id,
    student: user._id,
  }).session(dbSession);
  assert(!current, 409, "Your attendance is already recorded.");
  await AttendanceSession.updateOne(
    { _id: session._id },
    { $inc: { revision: 1 } },
    { session: dbSession },
  );
  return (
    await AttendanceRecord.create(
      [
        {
          session: session._id,
          course: session.course,
          student: user._id,
          status: "present",
          source: "qr",
          markedBy: user._id,
        },
      ],
      { session: dbSession },
    )
  )[0];
}
export function attendanceSummary(records) {
  const counted = records.filter((r) => r.status !== "excused");
  const attended = counted.filter(
    (r) => r.status === "present" || r.status === "late",
  ).length;
  return {
    total: counted.length,
    attended,
    percentage: counted.length
      ? Math.round((attended / counted.length) * 100)
      : 0,
  };
}
