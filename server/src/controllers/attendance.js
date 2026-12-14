import mongoose from "mongoose";
import { campusToday } from "../utils/dates.js";
import {
  AttendanceSession,
  AttendanceRecord,
  Enrollment,
} from "../models/index.js";
import { accessCourse, accessibleCourseIds } from "../services/access.js";
import { assert } from "../utils/errors.js";
import { scheduleTransaction } from "../services/scheduling.js";
import {
  createQrToken,
  hashNonce,
  checkIn,
  attendanceSummary,
} from "../services/attendance.js";
export async function sessions(req, res) {
  const ids = await accessibleCourseIds(req.user);
  const filter = { course: { $in: ids } };
  if (req.user.role === "student") filter.roster = req.user._id;
  res.json({
    sessions: await AttendanceSession.find(filter)
      .select("-roster")
      .populate("course", "title code color")
      .sort({ date: -1 })
      .limit(500),
  });
}
export async function create(req, res) {
  const record = await scheduleTransaction(async (session) => {
    const course = await accessCourse(req.user, req.body.course, true, session);
    assert(course.active, 400, "This course is archived.");
    assert(
      req.body.date <= campusToday(),
      400,
      "Attendance cannot be taken for a future date.",
    );
    const enrolled = await Enrollment.find({ course: course._id }).session(
      session,
    );
    assert(
      enrolled.length,
      400,
      "Enroll students before creating an attendance session.",
    );
    return (
      await AttendanceSession.create(
        [
          {
            ...req.body,
            createdBy: req.user._id,
            roster: enrolled.map((e) => e.student),
          },
        ],
        { session },
      )
    )[0];
  });
  res.status(201).json({ session: record });
}
export async function detail(req, res) {
  const session = await AttendanceSession.findById(req.params.id).populate(
    "roster",
    "name email",
  );
  assert(session, 404, "Attendance session not found.");
  await accessCourse(req.user, session.course, true);
  const records = await AttendanceRecord.find({ session: session._id });
  res.json({ session, records });
}
export async function mark(req, res) {
  await mongoose.connection.transaction(async (dbSession) => {
    const session = await AttendanceSession.findById(req.params.id).session(
      dbSession,
    );
    assert(session, 404, "Session not found.");
    await accessCourse(req.user, session.course, true, dbSession);
    assert(!session.closed, 409, "This session is closed.");
    const ids = new Set(req.body.records.map((r) => r.student));
    assert(
      ids.size === req.body.records.length,
      400,
      "A student can only appear once.",
    );
    assert(
      req.body.records.every((r) =>
        session.roster.some((id) => String(id) === r.student),
      ),
      400,
      "A student is not on this session’s roster.",
    );
    await AttendanceSession.updateOne(
      { _id: session._id },
      { $inc: { revision: 1 } },
      { session: dbSession },
    );
    for (const r of req.body.records)
      await AttendanceRecord.findOneAndUpdate(
        { session: session._id, student: r.student },
        {
          $set: {
            course: session.course,
            status: r.status,
            source: "manual",
            markedBy: req.user._id,
          },
        },
        { upsert: true, runValidators: true, session: dbSession },
      );
  });
  res.json({ message: "Attendance saved." });
}
export async function close(req, res) {
  await mongoose.connection.transaction(async (dbSession) => {
    const session = await AttendanceSession.findById(req.params.id).session(
      dbSession,
    );
    assert(session, 404, "Session not found.");
    await accessCourse(req.user, session.course, true, dbSession);
    assert(!session.closed, 409, "This session is already closed.");
    for (const student of session.roster)
      await AttendanceRecord.updateOne(
        { session: session._id, student },
        {
          $setOnInsert: {
            course: session.course,
            status: "absent",
            source: "manual",
            markedBy: req.user._id,
          },
        },
        { upsert: true, runValidators: true, session: dbSession },
      );
    session.closed = true;
    session.qrNonceHash = undefined;
    session.qrExpires = undefined;
    await session.save({ session: dbSession });
  });
  res.json({
    message: "Session closed. Unmarked students were recorded as absent.",
  });
}
export async function qrCode(req, res) {
  let output;
  await mongoose.connection.transaction(async (dbSession) => {
    const session = await AttendanceSession.findById(req.params.id).session(
      dbSession,
    );
    assert(session && !session.closed, 409, "Session is closed or missing.");
    await accessCourse(req.user, session.course, true, dbSession);
    const { nonce, token } = createQrToken(session);
    session.qrNonceHash = hashNonce(nonce);
    session.qrExpires = new Date(Date.now() + 60000);
    await session.save({ session: dbSession });
    output = { token, expiresAt: session.qrExpires };
  });
  res.json(output);
}
export async function qrCheckIn(req, res) {
  const record = await mongoose.connection.transaction((dbSession) =>
    checkIn(req.user, req.body.token, dbSession),
  );
  res.status(201).json({ record, message: "You are marked present." });
}
export async function records(req, res) {
  const ids = await accessibleCourseIds(req.user);
  const filter = { course: { $in: ids } };
  if (req.user.role === "student") filter.student = req.user._id;
  const records = await AttendanceRecord.find(filter)
    .populate("course", "title code color")
    .populate("session", "date closed")
    .populate("student", "name")
    .sort({ createdAt: -1 })
    .limit(10000);
  res.json({ records, summary: attendanceSummary(records) });
}
