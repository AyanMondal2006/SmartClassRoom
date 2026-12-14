import mongoose from "mongoose";
import {
  SystemLock,
  TimetableSlot,
  Course,
  Classroom,
  TeacherProfile,
  Enrollment,
  User,
} from "../models/index.js";
import { assert } from "../utils/errors.js";
export async function scheduleTransaction(fn) {
  return mongoose.connection.transaction(async (session) => {
    await SystemLock.findOneAndUpdate(
      { key: "schedule" },
      { $inc: { revision: 1 } },
      { session, upsert: true },
    );
    return fn(session);
  });
}
export function overlaps(a, b) {
  return (
    a.day === b.day &&
    a.validFrom <= b.validTo &&
    a.validTo >= b.validFrom &&
    a.startMinute < b.endMinute &&
    a.endMinute > b.startMinute
  );
}
export function withinAvailability(slot, windows) {
  return (
    windows.length === 0 ||
    windows.some(
      (w) =>
        w.day === slot.day &&
        w.startMinute <= slot.startMinute &&
        w.endMinute >= slot.endMinute,
    )
  );
}
export async function checkSlot(data, ignoreId, session) {
  const course = await Course.findById(data.course).session(session);
  assert(course && course.active, 400, "Choose an active course.");
  const room = await Classroom.findById(data.classroom).session(session);
  assert(room, 400, "Classroom not found.");
  const teacher = await User.findOne({
    _id: course.teacher,
    role: "teacher",
    active: true,
  }).session(session);
  assert(teacher, 400, "The assigned teacher must be active.");
  const profile = await TeacherProfile.findOne({
    user: course.teacher,
  }).session(session);
  assert(
    withinAvailability(data, profile?.availability || []),
    409,
    "This time is outside the teacher’s availability.",
  );
  const count = await Enrollment.countDocuments({ course: course._id }).session(
    session,
  );
  assert(
    count <= room.capacity,
    409,
    "The classroom is too small for this class.",
  );
  const students = (
    await Enrollment.find({ course: course._id }).session(session)
  ).map((e) => e.student);
  const relatedCourses = students.length
    ? (
        await Enrollment.find({ student: { $in: students } }).session(session)
      ).map((e) => e.course)
    : [];
  const conflict = await TimetableSlot.findOne({
    _id: { $ne: ignoreId },
    day: data.day,
    validFrom: { $lte: data.validTo },
    validTo: { $gte: data.validFrom },
    startMinute: { $lt: data.endMinute },
    endMinute: { $gt: data.startMinute },
    $or: [
      { classroom: data.classroom },
      { teacher: course.teacher },
      { course: data.course },
      { course: { $in: relatedCourses } },
    ],
  }).session(session);
  assert(
    !conflict,
    409,
    "Time conflict: a room, teacher, class, or enrolled student is already booked.",
  );
  return { ...data, teacher: course.teacher };
}
export async function checkEnrollment(courseId, studentId, session) {
  const course = await Course.findById(courseId).session(session);
  assert(course && course.active, 400, "Choose an active course.");
  const student = await User.findOne({
    _id: studentId,
    role: "student",
    active: true,
  }).session(session);
  assert(student, 400, "Choose an active student.");
  const others = (
    await Enrollment.find({
      student: studentId,
      course: { $ne: courseId },
    }).session(session)
  ).map((e) => e.course);
  const newSlots = await TimetableSlot.find({ course: courseId })
    .populate("classroom")
    .session(session);
  const oldSlots = await TimetableSlot.find({
    course: { $in: others },
  }).session(session);
  assert(
    !newSlots.some((a) => oldSlots.some((b) => overlaps(a, b))),
    409,
    "Enrollment would create a timetable conflict for this student.",
  );
  const count = await Enrollment.countDocuments({ course: courseId }).session(
    session,
  );
  assert(
    newSlots.every((s) => s.classroom && s.classroom.capacity > count),
    409,
    "A scheduled classroom has reached capacity.",
  );
}
