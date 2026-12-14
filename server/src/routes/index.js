import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate, roles, csrf } from "../middleware/auth.js";
import { validate, validateIds } from "../middleware/validate.js";
import { upload } from "../middleware/upload.js";
import { asyncHandler as a } from "../utils/errors.js";
import * as schema from "../validation/schemas.js";
import * as auth from "../controllers/auth.js";
import * as management from "../controllers/management.js";
import * as timetable from "../controllers/timetable.js";
import * as attendance from "../controllers/attendance.js";
import * as coursework from "../controllers/coursework.js";
import * as messages from "../controllers/messages.js";
import {
  analytics,
  activity,
  createStudyLog,
  deleteStudyLog,
} from "../controllers/analytics.js";
import { studyAssistant, listChats, openChat, deleteChat } from "../services/ai.js";
import { env } from "../config/env.js";
import { campusToday } from "../utils/dates.js";
import guidance from "../guidance/routes.js";
import workspace from "../workspace/routes.js";
import {career} from "../career/routes.js";
import {guestRoutes} from "../career/tasks.js";
const router = Router();
const limiter = (limit) =>
  rateLimit({
    windowMs: 15 * 60000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => env.test,
    message: {
      error: { message: "Too many requests. Please try again later." },
    },
  });
const loginLimit = limiter(20),
  resetLimit = limiter(5),
  aiLimit = limiter(20);
router.post(
  "/auth/register",
  loginLimit,
  validate(schema.register),
  a(auth.register),
);
router.post("/auth/login", loginLimit, validate(schema.login), a(auth.login));
router.post(
  "/auth/forgot-password",
  resetLimit,
  validate(schema.forgot),
  a(auth.forgotPassword),
);
router.post(
  "/auth/reset-password",
  resetLimit,
  validate(schema.reset),
  a(auth.resetPassword),
);
router.use("/public",guestRoutes);
router.use(authenticate, csrf);
router.use("/career",career);
router.use("/guidance", guidance);
router.use("/workspace", workspace);
router.get("/auth/me", a(auth.me));
router.post("/auth/logout", a(auth.logout));
router.patch("/auth/profile", validate(schema.profile), a(auth.updateProfile));
router.post(
  "/auth/change-password",
  validate(schema.changePassword),
  a(auth.changePassword),
);
const admin = roles("admin"),
  instructor = roles("admin", "teacher"),
  student = roles("student");
const get = (path, ...handlers) => router.get(path, validateIds, ...handlers);
const post = (path, ...handlers) => router.post(path, validateIds, ...handlers);
const patch = (path, ...handlers) =>
  router.patch(path, validateIds, ...handlers);
const del = (path, ...handlers) =>
  router.delete(path, validateIds, ...handlers);
get("/users", admin, a(management.listUsers));
post("/users", admin, validate(schema.createUser), a(management.createUser));
patch(
  "/users/:id",
  admin,
  validate(schema.updateUser),
  a(management.updateUser),
);
for (const [path, validation, list, create, update, remove] of [
  [
    "departments",
    schema.department,
    management.listDepartments,
    management.createDepartment,
    management.updateDepartment,
    management.deleteDepartment,
  ],
  [
    "classrooms",
    schema.classroom,
    management.listClassrooms,
    management.createClassroom,
    management.updateClassroom,
    management.deleteClassroom,
  ],
]) {
  get(`/${path}`, a(list));
  post(`/${path}`, admin, validate(validation), a(create));
  patch(`/${path}/:id`, admin, validate(validation), a(update));
  del(`/${path}/:id`, admin, a(remove));
}
get("/courses", a(management.listCourses));
post("/courses", admin, validate(schema.course), a(management.createCourse));
patch(
  "/courses/:id",
  admin,
  validate(schema.course),
  a(management.updateCourse),
);
get("/courses/:id/enrollments", instructor, a(management.roster));
post(
  "/courses/:id/enrollments",
  admin,
  validate(schema.enroll),
  a(management.enrollStudent),
);
del(
  "/courses/:id/enrollments/:studentId",
  admin,
  a(management.unenrollStudent),
);
get("/timetable", a(timetable.list));
post("/timetable", admin, validate(schema.slot), a(timetable.create));
patch("/timetable/:id", admin, validate(schema.slot), a(timetable.update));
del("/timetable/:id", admin, a(timetable.remove));
get("/attendance/sessions", a(attendance.sessions));
post(
  "/attendance/sessions",
  instructor,
  validate(schema.session),
  a(attendance.create),
);
get("/attendance/sessions/:id", instructor, a(attendance.detail));
post(
  "/attendance/sessions/:id/records",
  instructor,
  validate(schema.mark),
  a(attendance.mark),
);
post("/attendance/sessions/:id/close", instructor, a(attendance.close));
post("/attendance/sessions/:id/qr", instructor, a(attendance.qrCode));
post(
  "/attendance/check-in",
  student,
  validate(schema.qr),
  a(attendance.qrCheckIn),
);
get("/attendance/records", a(attendance.records));
get("/assignments", a(coursework.assignments));
post(
  "/assignments",
  instructor,
  validate(schema.assignment),
  a(coursework.createAssignment),
);
patch(
  "/assignments/:id",
  instructor,
  validate(schema.assignment),
  a(coursework.updateAssignment),
);
del("/assignments/:id", instructor, a(coursework.deleteAssignment));
get("/assignments/:id/submissions", a(coursework.submissions));
post(
  "/assignments/:id/submissions",
  student,
  upload.single("file"),
  validate(schema.submission),
  a(coursework.submit),
);
get("/submissions/:id/file", a(coursework.submissionFile));
post(
  "/submissions/:id/grade",
  instructor,
  validate(schema.grade),
  a(coursework.grade),
);
get("/grades", a(coursework.grades));
get("/materials", a(coursework.materials));
post(
  "/materials",
  instructor,
  upload.single("file"),
  validate(schema.material),
  a(coursework.createMaterial),
);
get("/materials/:id/file", a(coursework.materialFile));
del("/materials/:id", instructor, a(coursework.deleteMaterial));
get("/announcements", a(messages.announcements));
post(
  "/announcements",
  instructor,
  validate(schema.announcement),
  a(messages.createAnnouncement),
);
del("/announcements/:id", instructor, a(messages.deleteAnnouncement));
get("/notifications", a(messages.notifications));
post("/notifications/read-all", a(messages.markAllRead));
post("/notifications/:id/read", a(messages.markRead));
get("/analytics", a(analytics));
get("/analytics/activity", a(activity));
post(
  "/analytics/study-log",
  student,
  validate(schema.studyLog),
  a(createStudyLog),
);
del("/analytics/study-log/:id", student, a(deleteStudyLog));
get(
  "/settings",
  a(async (req, res) =>
    res.json({
      mentorEnabled: Boolean(process.env.GEMINI_API_KEY || (env.aiEnabled && process.env.OPENAI_API_KEY)),
      aiEnabled: env.aiEnabled && Boolean(process.env.OPENAI_API_KEY),
      storage: env.storage,
      uploadLimitMB: 10,
      campusTimezone: env.campusTimezone,
      campusToday: campusToday(),
    }),
  ),
);
get("/ai/chats", a(listChats));
get("/ai/chats/:id", a(openChat));
del("/ai/chats/:id", a(deleteChat));
post(
  "/ai/ask",
  aiLimit,
  validate(schema.ai),
  a(async (req, res) => res.json(await studyAssistant(req.user, req.body))),
);
export default router;
