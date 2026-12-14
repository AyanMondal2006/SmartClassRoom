import { accessibleCourseIds } from "../services/access.js";
import {
  Course,
  User,
  AttendanceRecord,
  AttendanceSession,
  Assignment,
  Submission,
  Grade,
  Enrollment,
  Notification,
  StudyProgress,
  StudySession,
  StudyMaterial,
} from "../models/index.js";
import { Entry } from "../workspace/models.js";
import { attendanceSummary } from "../services/attendance.js";
import { campusToday } from "../utils/dates.js";
import { assert } from "../utils/errors.js";
import { taskByKey } from "../guidance/curriculum.js";
export async function analytics(req, res) {
  const ids = await accessibleCourseIds(req.user);
  const courseFilter = { course: { $in: ids } };
  const privateFilter = {
    ...courseFilter,
    ...(req.user.role === "student" ? { student: req.user._id } : {}),
  };
  const [
    courses,
    records,
    assignments,
    submissions,
    grades,
    enrollments,
    unread,
  ] = await Promise.all([
    Course.find({ _id: { $in: ids } }).lean(),
    AttendanceRecord.find(privateFilter).populate("session", "date").lean(),
    Assignment.find(courseFilter).lean(),
    Submission.find(privateFilter).lean(),
    Grade.find({ ...privateFilter, published: true })
      .populate("assignment", "maxPoints")
      .lean(),
    Enrollment.find(courseFilter).lean(),
    Notification.countDocuments({ user: req.user._id, readAt: null }),
  ]);
  const average = (rows) =>
    rows.length
      ? Math.round(
          rows.reduce(
            (sum, g) => sum + (g.score / g.assignment.maxPoints) * 100,
            0,
          ) / rows.length,
        )
      : 0;
  const completionDenominator =
    req.user.role === "student"
      ? assignments.length
      : assignments.reduce(
          (n, a) =>
            n +
            enrollments.filter((e) => String(e.course) === String(a.course))
              .length,
          0,
        );
  const attendance = attendanceSummary(records);
  const courseStats = courses.map((c) => {
    const rs = records.filter((r) => String(r.course) === String(c._id));
    const gs = grades.filter((g) => String(g.course) === String(c._id));
    return {
      _id: c._id,
      name: c.code,
      title: c.title,
      color: c.color,
      attendance: attendanceSummary(rs).percentage,
      performance: average(gs),
      students: enrollments.filter((e) => String(e.course) === String(c._id))
        .length,
      graded: gs.length,
    };
  });
  const byDate = new Map();
  for (const r of records) {
    const date = r.session?.date;
    if (date) {
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date).push(r);
    }
  }
  const trend = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-10)
    .map(([date, rs]) => ({
      date,
      attendance: attendanceSummary(rs).percentage,
    }));
  const users =
    req.user.role === "admin"
      ? {
          students: await User.countDocuments({
            role: "student",
            active: true,
          }),
          teachers: await User.countDocuments({
            role: "teacher",
            active: true,
          }),
        }
      : {};
  res.json({
    stats: {
      courses: courses.filter((c) => c.active).length,
      attendance: attendance.percentage,
      attendanceTotal: attendance.total,
      performance: average(grades),
      graded: grades.length,
      submissions: submissions.length,
      assignments: assignments.length,
      completion: completionDenominator
        ? Math.min(
            100,
            Math.round((submissions.length / completionDenominator) * 100),
          )
        : 0,
      completionDenominator,
      unread,
      ...users,
    },
    courses: courseStats,
    trend,
  });
}

function emptyDay(date) {
  return {
    date,
    studyMinutes: 0,
    studyItems: [],
    attendance: {
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      total: 0,
      status: null,
      records: [],
    },
    sessions: [],
    checkpoints: 0,
    submissions: 0,
    tasksCompleted: 0,
    contributions: 0,
  };
}

function shiftDay(isoDate, deltaDays) {
  const dt = new Date(isoDate + "T12:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function attendanceDayStatus(att) {
  if (!att.total) return null;
  if (att.absent === att.total) return "absent";
  if (att.excused === att.total) return "excused";
  if (att.absent > 0 || att.late > 0) {
    return att.present === 0 && att.absent === 0 && att.late > 0
      ? "late"
      : "mixed";
  }
  return "present";
}

export async function activity(req, res) {
  const today = campusToday();
  const currentYear = Number(today.slice(0, 4));
  const rawYear = req.query.year;
  let year = currentYear;
  if (rawYear !== undefined && rawYear !== "") {
    assert(/^\d{4}$/.test(String(rawYear)), 400, "Invalid year.");
    year = Number(rawYear);
    assert(year >= 2020 && year <= 2100, 400, "Invalid year.");
  }
  const yearPrefix = `${year}-`;
  const years = new Set([currentYear, currentYear - 1, year]);
  const days = new Map();
  const getDay = (d) => {
    if (!days.has(d)) days.set(d, emptyDay(d));
    return days.get(d);
  };
  const noteYear = (d) => {
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      const y = Number(d.slice(0, 4));
      if (y >= 2020 && y <= 2100) years.add(y);
      return d.startsWith(yearPrefix);
    }
    return false;
  };

  const ids = await accessibleCourseIds(req.user);

  if (req.user.role === "student") {
    const [records, studySessions, progress, submissions, entries] =
      await Promise.all([
        AttendanceRecord.find({
          course: { $in: ids },
          student: req.user._id,
        })
          .populate("session", "date")
          .populate("course", "title code")
          .lean(),
        StudySession.find({ student: req.user._id }).lean(),
        StudyProgress.find({
          student: req.user._id,
          status: "completed",
          completedAt: { $ne: null },
        }).lean(),
        Submission.find({
          student: req.user._id,
          course: { $in: ids },
        })
          .populate("assignment", "title")
          .lean(),
        Entry.find({
          student: req.user._id,
          kind: { $in: ["task", "studylog"] },
        }).lean(),
      ]);

    for (const r of records) {
      const d = r.session?.date;
      if (!noteYear(d)) continue;
      const day = getDay(d);
      day.attendance[r.status] = (day.attendance[r.status] || 0) + 1;
      day.attendance.total += 1;
      day.attendance.records.push({
        courseCode: r.course?.code || "",
        courseTitle: r.course?.title || "Class",
        status: r.status,
        source: r.source,
      });
      if (r.status === "present" || r.status === "late") day.contributions += 1;
    }

    for (const s of studySessions) {
      if (!noteYear(s.date)) continue;
      const day = getDay(s.date);
      day.studyMinutes += s.minutes;
      day.studyItems.push({
        label: taskByKey.get(s.task)?.title || s.task,
        minutes: s.minutes,
        kind: "roadmap",
      });
      day.contributions += 1;
    }

    for (const e of entries) {
      if (e.kind === "studylog" && e.data?.date && e.data?.minutes) {
        if (!noteYear(e.data.date)) continue;
        const day = getDay(e.data.date);
        day.studyMinutes += Number(e.data.minutes) || 0;
        day.studyItems.push({
          id: String(e._id),
          label: e.data.subject || "Study session",
          note: e.data.note || "",
          minutes: Number(e.data.minutes) || 0,
          kind: "studylog",
        });
        day.contributions += 1;
      } else if (
        e.kind === "task" &&
        e.data?.status === "Completed" &&
        e.data?.due
      ) {
        const completed=campusToday(e.completedAt || e.updatedAt || e.createdAt);
        if (!noteYear(completed)) continue;
        const day = getDay(completed);
        const mins = Number(e.data.minutes) || 0;
        day.tasksCompleted += 1;
        day.studyMinutes += mins;
        day.studyItems.push({
          label: e.data.title || "Completed task",
          minutes: mins,
          kind: "task",
        });
        day.contributions += 1;
      }
    }

    for (const p of progress) {
      const d = campusToday(p.completedAt);
      if (!noteYear(d)) continue;
      const day = getDay(d);
      day.checkpoints += 1;
      day.contributions += 1;
    }

    for (const sub of submissions) {
      const d = campusToday(sub.submittedAt || sub.createdAt);
      if (!noteYear(d)) continue;
      const day = getDay(d);
      day.submissions += 1;
      day.contributions += 1;
    }
  } else {
    const [sessions, assignments, materials, grades] = await Promise.all([
      AttendanceSession.find({ course: { $in: ids } })
        .populate("course", "title code")
        .lean(),
      Assignment.find({ course: { $in: ids } }).lean(),
      StudyMaterial.find({ course: { $in: ids } }).lean(),
      Grade.find({ course: { $in: ids } }).lean(),
    ]);

    for (const s of sessions) {
      if (!noteYear(s.date)) continue;
      const day = getDay(s.date);
      day.sessions.push({
        courseCode: s.course?.code || "",
        courseTitle: s.course?.title || "Class session",
        closed: Boolean(s.closed),
      });
      day.attendance.present += 1;
      day.attendance.total += 1;
      day.contributions += 1;
    }
    for (const a of assignments) {
      const d = campusToday(a.createdAt);
      if (!noteYear(d)) continue;
      const day = getDay(d);
      day.studyItems.push({
        label: "Created assignment: " + a.title,
        minutes: 30,
        kind: "teaching",
      });
      day.studyMinutes += 30;
      day.contributions += 1;
    }
    for (const m of materials) {
      const d = campusToday(m.createdAt);
      if (!noteYear(d)) continue;
      const day = getDay(d);
      day.studyItems.push({
        label: "Shared material: " + m.title,
        minutes: 25,
        kind: "teaching",
      });
      day.studyMinutes += 25;
      day.contributions += 1;
    }
    for (const g of grades) {
      const d = campusToday(g.updatedAt || g.createdAt);
      if (!noteYear(d)) continue;
      const day = getDay(d);
      day.checkpoints += 1;
      day.contributions += 1;
    }
  }

  let totalStudyMinutes = 0,
    activeStudyDays = 0,
    presentCount = 0,
    lateCount = 0,
    absentCount = 0,
    excusedCount = 0,
    totalAttendanceRecords = 0,
    totalContributions = 0;

  const activeSet = new Set();
  const formattedDays = {};
  for (const [d, info] of days.entries()) {
    info.attendance.status = attendanceDayStatus(info.attendance);
    totalStudyMinutes += info.studyMinutes;
    if (info.studyMinutes > 0 || info.checkpoints > 0) activeStudyDays += 1;
    presentCount += info.attendance.present;
    lateCount += info.attendance.late;
    absentCount += info.attendance.absent;
    excusedCount += info.attendance.excused;
    totalAttendanceRecords += info.attendance.total;
    totalContributions += info.contributions;
    if (info.contributions > 0 || info.studyMinutes > 0) activeSet.add(d);
    formattedDays[d] = info;
  }

  const countedAtt = presentCount + lateCount + absentCount;
  const attendanceRate = countedAtt
    ? Math.round(((presentCount + lateCount) / countedAtt) * 100)
    : 0;

  // Calculate longest and current active streaks inside the selected year.
  const sortedDates = [...activeSet].sort();
  let longestStreak = 0,
    run = 0,
    prev = null;
  for (const d of sortedDates) {
    if (prev && shiftDay(prev, 1) === d) run += 1;
    else run = 1;
    if (run > longestStreak) longestStreak = run;
    prev = d;
  }
  let currentStreak = 0;
  const anchor = year === currentYear ? today : `${year}-12-31`;
  let cursor = activeSet.has(anchor) ? anchor : shiftDay(anchor, -1);
  while (cursor.startsWith(yearPrefix) && activeSet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftDay(cursor, -1);
  }

  res.json({
    year,
    years: [...years].sort((a, b) => b - a),
    today,
    role: req.user.role,
    days: formattedDays,
    summary: {
      totalStudyMinutes,
      activeStudyDays,
      presentCount,
      lateCount,
      absentCount,
      excusedCount,
      totalAttendanceRecords,
      attendanceRate,
      currentStreak,
      longestStreak,
      totalContributions,
    },
  });
}

export async function createStudyLog(req, res) {
  const today = campusToday();
  assert(
    req.body.date <= today,
    400,
    "Study time cannot be logged for a future date.",
  );
  const log = await Entry.create({
    student: req.user._id,
    kind: "studylog",
    data: {
      date: req.body.date,
      minutes: req.body.minutes,
      subject: req.body.subject,
      note: req.body.note || "",
    },
  });
  res.status(201).json({ log });
}

export async function deleteStudyLog(req, res) {
  const deleted = await Entry.findOneAndDelete({
    _id: req.params.id,
    student: req.user._id,
    kind: "studylog",
  });
  assert(deleted, 404, "Study log entry not found.");
  res.sendStatus(204);
}
