import { User } from "./User.js";
import { Entry, CommunityPost, VideoCache } from "../workspace/models.js";
import * as careerModels from "../career/models.js";
import { StudentProfile } from "./StudentProfile.js";
import { TeacherProfile } from "./TeacherProfile.js";
import { Department } from "./Department.js";
import { Classroom } from "./Classroom.js";
import { Course } from "./Course.js";
import { Enrollment } from "./Enrollment.js";
import { AttendanceSession } from "./AttendanceSession.js";
import { AttendanceRecord } from "./AttendanceRecord.js";
import { TimetableSlot } from "./TimetableSlot.js";
import { Assignment } from "./Assignment.js";
import { Submission } from "./Submission.js";
import { Grade } from "./Grade.js";
import { StudyMaterial } from "./StudyMaterial.js";
import { Announcement } from "./Announcement.js";
import { Notification } from "./Notification.js";
import { SystemLock } from "./SystemLock.js";

import {
  GuidanceProfile,
  StudyProgress,
  StudySession,
  CareerItem,
  FeedState,
} from "./Guidance.js";

export {
  User,
  StudentProfile,
  TeacherProfile,
  Department,
  Classroom,
  Course,
  Enrollment,
  AttendanceSession,
  AttendanceRecord,
  TimetableSlot,
  Assignment,
  Submission,
  Grade,
  StudyMaterial,
  Announcement,
  Notification,
  SystemLock,
  GuidanceProfile,
  StudyProgress,
  StudySession,
  CareerItem,
  FeedState,
};
export const models = {
  ...careerModels,
  VideoCache,
  Entry,
  CommunityPost,
  User,
  StudentProfile,
  TeacherProfile,
  Department,
  Classroom,
  Course,
  Enrollment,
  AttendanceSession,
  AttendanceRecord,
  TimetableSlot,
  Assignment,
  Submission,
  Grade,
  StudyMaterial,
  Announcement,
  Notification,
  SystemLock,
  GuidanceProfile,
  StudyProgress,
  StudySession,
  CareerItem,
  FeedState,
};
export async function ensureIndexes() {
  for (const m of Object.values(models)) await m.createIndexes();
  await SystemLock.updateOne(
    { key: "schedule" },
    { $setOnInsert: { revision: 0 } },
    { upsert: true },
  );
}
