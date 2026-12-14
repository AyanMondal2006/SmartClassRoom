import { Enrollment, Course, User, Notification } from "../models/index.js";
export async function courseRecipients(
  courseId,
  roles = ["student", "teacher"],
  session = null,
) {
  const course = await Course.findById(courseId).session(session);
  let ids = [];
  if (roles.includes("student"))
    ids.push(
      ...(await Enrollment.find({ course: courseId }).session(session)).map(
        (e) => e.student,
      ),
    );
  if (course && roles.includes("teacher")) ids.push(course.teacher);
  if (roles.includes("admin"))
    ids.push(
      ...(
        await User.find({ role: "admin", active: true }).session(session)
      ).map((u) => u._id),
    );
  return [...new Set(ids.map(String))];
}
export async function notifyUsers(ids, { title, body, link }, session = null) {
  if (!ids.length) return;
  await Notification.insertMany(
    ids.map((user) => ({ user, title, body: body.slice(0, 1000), link })),
    { session },
  );
}
