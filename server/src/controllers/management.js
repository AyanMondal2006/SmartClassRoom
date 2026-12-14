import bcrypt from "bcrypt";
import mongoose from "mongoose";
import {
  User,
  StudentProfile,
  TeacherProfile,
  Department,
  Classroom,
  Course,
  Enrollment,
  TimetableSlot,
  AttendanceSession,
  AttendanceRecord,
} from "../models/index.js";
import { assert } from "../utils/errors.js";
import { accessCourse, accessibleCourseIds } from "../services/access.js";
import {
  scheduleTransaction,
  checkEnrollment,
  withinAvailability,
} from "../services/scheduling.js";
import { notifyUsers } from "../services/notifications.js";
const coursePopulate = [
  { path: "teacher", select: "name email" },
  { path: "department" },
];
const validateDepartment = async (id, session) => {
  if (id)
    assert(
      await Department.exists({ _id: id }).session(session),
      400,
      "Department not found.",
    );
};
export async function listUsers(req, res) {
  const filter = {};
  if (["teacher", "student"].includes(req.query.role))
    filter.role = req.query.role;
  const users = await User.find(filter).sort({ name: 1 }).lean();
  const students = await StudentProfile.find().populate("department").lean();
  const teachers = await TeacherProfile.find().populate("department").lean();
  const profiles = new Map(
    [...students, ...teachers].map((p) => [String(p.user), p]),
  );
  res.json({
    users: users.map((u) => ({ ...u, profile: profiles.get(String(u._id)) })),
  });
}
export async function createUser(req, res) {
  const {
    name,
    email,
    password,
    role,
    identifier,
    department,
    semester,
    availability,
  } = req.body;
  const passwordHash = await bcrypt.hash(password, 12);
  let user;
  await scheduleTransaction(async (session) => {
    await validateDepartment(department, session);
    [user] = await User.create([{ name, email, passwordHash, role }], {
      session,
    });
    if (role === "student")
      await StudentProfile.create(
        [{ user: user._id, rollNumber: identifier, department, semester }],
        { session },
      );
    else
      await TeacherProfile.create(
        [{ user: user._id, employeeId: identifier, department, availability }],
        { session },
      );
  });
  res
    .status(201)
    .json({ user: { _id: user._id, name, email, role, active: true } });
}
export async function updateUser(req, res) {
  const result = await scheduleTransaction(async (session) => {
    const user = await User.findById(req.params.id).session(session);
    assert(user && user.role !== "admin", 404, "Editable user not found.");
    const { name, active, identifier, department, semester, availability } =
      req.body;
    await validateDepartment(department, session);
    if (user.role === "teacher" && active === false) {
      assert(
        !(await Course.exists({ teacher: user._id, active: true }).session(
          session,
        )),
        409,
        "Reassign or archive this teacher’s active courses first.",
      );
    }
    if (user.role === "teacher" && availability) {
      const slots = await TimetableSlot.find({ teacher: user._id }).session(
        session,
      );
      assert(
        slots.every((s) => withinAvailability(s, availability)),
        409,
        "Availability would exclude an existing timetable slot.",
      );
    }
    if (name) user.name = name;
    if (active !== undefined && user.active !== active) {
      user.active = active;
      await User.updateOne(
        { _id: user._id },
        { $inc: { tokenVersion: 1 } },
        { session },
      );
    }
    await user.save({ session });
    const fields = {};
    if (department) fields.department = department;
    if (user.role === "student") {
      if (identifier) fields.rollNumber = identifier;
      if (semester) fields.semester = semester;
      await StudentProfile.updateOne(
        { user: user._id },
        { $set: fields },
        { session, runValidators: true },
      );
    } else {
      if (identifier) fields.employeeId = identifier;
      if (availability) fields.availability = availability;
      await TeacherProfile.updateOne(
        { user: user._id },
        { $set: fields },
        { session, runValidators: true },
      );
    }
    return user;
  });
  res.json({ user: result });
}
export async function listDepartments(req, res) {
  res.json({ departments: await Department.find().sort({ name: 1 }) });
}
export async function createDepartment(req, res) {
  res.status(201).json({ department: await Department.create(req.body) });
}
export async function updateDepartment(req, res) {
  const d = await Department.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true },
  );
  assert(d, 404, "Department not found.");
  res.json({ department: d });
}
export async function deleteDepartment(req, res) {
  await scheduleTransaction(async (session) => {
    for (const m of [Course, StudentProfile, TeacherProfile])
      assert(
        !(await m.exists({ department: req.params.id }).session(session)),
        409,
        "This department is in use. Reassign its courses and people first.",
      );
    assert(
      await Department.findByIdAndDelete(req.params.id, { session }),
      404,
      "Department not found.",
    );
  });
  res.json({ message: "Department deleted." });
}
export async function listClassrooms(req, res) {
  res.json({ classrooms: await Classroom.find().sort({ name: 1 }) });
}
export async function createClassroom(req, res) {
  res.status(201).json({ classroom: await Classroom.create(req.body) });
}
export async function updateClassroom(req, res) {
  const room = await scheduleTransaction(async (session) => {
    const slots = await TimetableSlot.find({
      classroom: req.params.id,
    }).session(session);
    for (const s of slots)
      assert(
        (await Enrollment.countDocuments({ course: s.course }).session(
          session,
        )) <= req.body.capacity,
        409,
        "Capacity is below an enrolled class size.",
      );
    return Classroom.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true, runValidators: true, session },
    );
  });
  assert(room, 404, "Classroom not found.");
  res.json({ classroom: room });
}
export async function deleteClassroom(req, res) {
  await scheduleTransaction(async (session) => {
    assert(
      !(await TimetableSlot.exists({ classroom: req.params.id }).session(
        session,
      )),
      409,
      "Remove this classroom’s timetable slots first.",
    );
    assert(
      await Classroom.findByIdAndDelete(req.params.id, { session }),
      404,
      "Classroom not found.",
    );
  });
  res.json({ message: "Classroom deleted." });
}
export async function listCourses(req, res) {
  const ids = await accessibleCourseIds(req.user);
  const courses = await Course.find({ _id: { $in: ids } })
    .populate(coursePopulate)
    .sort({ title: 1 })
    .lean();
  const counts = await Enrollment.aggregate([
    { $match: { course: { $in: ids } } },
    { $group: { _id: "$course", count: { $sum: 1 } } },
  ]);
  const map = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({
    courses: courses.map((c) => ({
      ...c,
      studentCount: map.get(String(c._id)) || 0,
    })),
  });
}
export async function createCourse(req, res) {
  const course = await scheduleTransaction(async (session) => {
    await validateDepartment(req.body.department, session);
    assert(
      await User.exists({
        _id: req.body.teacher,
        role: "teacher",
        active: true,
      }).session(session),
      400,
      "Choose an active teacher.",
    );
    return (await Course.create([req.body], { session }))[0];
  });
  res.status(201).json({ course });
}
export async function updateCourse(req, res) {
  const course = await scheduleTransaction(async (session) => {
    const old = await Course.findById(req.params.id).session(session);
    assert(old, 404, "Course not found.");
    await validateDepartment(req.body.department, session);
    assert(
      await User.exists({
        _id: req.body.teacher,
        role: "teacher",
        active: true,
      }).session(session),
      400,
      "Choose an active teacher.",
    );
    if (String(old.teacher) !== req.body.teacher)
      assert(
        !(await TimetableSlot.exists({ course: old._id }).session(session)),
        409,
        "Remove timetable slots before changing the teacher, then reschedule.",
      );
    if (!req.body.active) {
      await TimetableSlot.deleteMany({ course: old._id }, { session });
      const openSessions = await AttendanceSession.find({
        course: old._id,
        closed: false,
      }).session(session);
      for (const attendance of openSessions) {
        for (const student of attendance.roster) {
          await AttendanceRecord.updateOne(
            { session: attendance._id, student },
            {
              $setOnInsert: {
                course: old._id,
                status: "absent",
                source: "manual",
                markedBy: req.user._id,
              },
            },
            { upsert: true, runValidators: true, session },
          );
        }
        attendance.closed = true;
        attendance.qrNonceHash = undefined;
        attendance.qrExpires = undefined;
        attendance.revision = (attendance.revision || 0) + 1;
        await attendance.save({ session });
      }
    }
    return Course.findByIdAndUpdate(
      old._id,
      { $set: req.body },
      { new: true, runValidators: true, session },
    );
  });
  res.json({ course });
}
export async function roster(req, res) {
  await accessCourse(req.user, req.params.id, true);
  const enrollments = await Enrollment.find({ course: req.params.id })
    .populate({ path: "student", select: "name email active" })
    .sort({ createdAt: 1 });
  res.json({ enrollments });
}
export async function enrollStudent(req, res) {
  const enrollment = await scheduleTransaction(async (session) => {
    await checkEnrollment(req.params.id, req.body.student, session);
    const [record] = await Enrollment.create(
      [{ course: req.params.id, student: req.body.student }],
      { session },
    );
    await notifyUsers(
      [req.body.student],
      {
        title: "Welcome to your new class",
        body: "You have been enrolled in a course. Open Courses to see the details.",
        link: "/courses",
      },
      session,
    );
    return record;
  });
  res.status(201).json({ enrollment });
}
export async function unenrollStudent(req, res) {
  await scheduleTransaction(async (session) => {
    assert(
      await Enrollment.findOneAndDelete(
        { course: req.params.id, student: req.params.studentId },
        { session },
      ),
      404,
      "Enrollment not found.",
    );
  });
  res.json({
    message: "Student unenrolled. Historical academic records are retained.",
  });
}
