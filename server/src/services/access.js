import { Course, Enrollment } from "../models/index.js";
import { assert } from "../utils/errors.js";
export async function accessibleCourseIds(user) {
  if (user.role === "admin")
    return (await Course.find().select("_id")).map((c) => c._id);
  if (user.role === "teacher")
    return (await Course.find({ teacher: user._id }).select("_id")).map(
      (c) => c._id,
    );
  return (await Enrollment.find({ student: user._id }).select("course")).map(
    (e) => e.course,
  );
}
export async function accessCourse(user, id, write = false, session = null) {
  const course = await Course.findById(id).session(session);
  assert(course, 404, "Course not found.");
  if (user.role === "admin") return course;
  if (user.role === "teacher") {
    assert(
      String(course.teacher) === String(user._id),
      403,
      "This course is not assigned to you.",
    );
    return course;
  }
  assert(!write, 403, "Only instructors can change course records.");
  assert(
    await Enrollment.exists({ course: id, student: user._id }).session(session),
    403,
    "You are not enrolled in this course.",
  );
  return course;
}
export const ownOrInstructor = async (user, record) => {
  if (user.role === "student")
    assert(
      String(record.student) === String(user._id),
      403,
      "This record is private.",
    );
  await accessCourse(user, record.course);
};
