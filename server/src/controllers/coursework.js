import mongoose from "mongoose";
import {
  Assignment,
  Submission,
  Grade,
  StudyMaterial,
  Course,
} from "../models/index.js";
import {
  accessCourse,
  accessibleCourseIds,
  ownOrInstructor,
} from "../services/access.js";
import { storeFile, removeFile, downloadFile } from "../services/storage.js";
import { notifyUsers, courseRecipients } from "../services/notifications.js";
import { assert } from "../utils/errors.js";
export async function assignments(req, res) {
  const ids = await accessibleCourseIds(req.user);
  const assignments = await Assignment.find({ course: { $in: ids } })
    .populate("course", "title code color")
    .sort({ dueAt: 1 })
    .lean();
  const filter = { assignment: { $in: assignments.map((a) => a._id) } };
  if (req.user.role === "student") filter.student = req.user._id;
  const submissions = await Submission.find(filter)
    .select("-text -file")
    .lean();
  res.json({
    assignments: assignments.map((a) => ({
      ...a,
      submissionCount: submissions.filter(
        (s) => String(s.assignment) === String(a._id),
      ).length,
      mySubmission:
        req.user.role === "student"
          ? submissions.find((s) => String(s.assignment) === String(a._id))
          : undefined,
    })),
  });
}
export async function createAssignment(req, res) {
  let assignment;
  await mongoose.connection.transaction(async (session) => {
    const course = await accessCourse(req.user, req.body.course, true, session);
    assert(course.active, 400, "This course is archived.");
    assert(
      new Date(req.body.dueAt) > new Date(),
      400,
      "The deadline must be in the future.",
    );
    [assignment] = await Assignment.create(
      [{ ...req.body, createdBy: req.user._id }],
      { session },
    );
    await notifyUsers(
      await courseRecipients(course._id, ["student"], session),
      { title: "New assignment", body: req.body.title, link: "/assignments" },
      session,
    );
  });
  res.status(201).json({ assignment });
}
export async function updateAssignment(req, res) {
  let assignment;
  await mongoose.connection.transaction(async (session) => {
    assignment = await Assignment.findById(req.params.id).session(session);
    assert(assignment, 404, "Assignment not found.");
    await accessCourse(req.user, assignment.course, true, session);
    assert(
      String(assignment.course) === req.body.course,
      400,
      "An assignment cannot move between courses.",
    );
    assert(
      !(await Grade.exists({
        assignment: assignment._id,
        score: { $gt: req.body.maxPoints },
      }).session(session)),
      409,
      "Maximum points cannot be lower than an existing grade.",
    );
    Object.assign(assignment, req.body);
    await assignment.save({ session });
  });
  res.json({ assignment });
}
export async function deleteAssignment(req, res) {
  await mongoose.connection.transaction(async (session) => {
    const assignment = await Assignment.findById(req.params.id).session(
      session,
    );
    assert(assignment, 404, "Assignment not found.");
    await accessCourse(req.user, assignment.course, true, session);
    assert(
      !(await Submission.exists({ assignment: assignment._id }).session(
        session,
      )),
      409,
      "Assignments with submissions cannot be deleted.",
    );
    await assignment.deleteOne({ session });
  });
  res.json({ message: "Assignment deleted." });
}
export async function submissions(req, res) {
  const assignment = await Assignment.findById(req.params.id);
  assert(assignment, 404, "Assignment not found.");
  await accessCourse(req.user, assignment.course);
  const filter = { assignment: assignment._id };
  if (req.user.role === "student") filter.student = req.user._id;
  const records = await Submission.find(filter)
    .populate("student", "name email")
    .sort({ submittedAt: -1 })
    .lean();
  const grades = await Grade.find({
    submission: { $in: records.map((r) => r._id) },
    ...(req.user.role === "student" ? { published: true } : {}),
  }).lean();
  res.json({
    assignment,
    submissions: records.map((r) => ({
      ...r,
      grade: grades.find((g) => String(g.submission) === String(r._id)) || null,
    })),
  });
}
export async function submit(req, res) {
  const assignment = await Assignment.findById(req.params.id);
  assert(assignment, 404, "Assignment not found.");
  await accessCourse(req.user, assignment.course);
  assert(
    await Course.exists({ _id: assignment.course, active: true }),
    400,
    "This course is archived.",
  );
  assert(
    new Date() <= assignment.dueAt,
    409,
    "The submission deadline has passed.",
  );
  assert(
    req.file || req.body.text?.trim(),
    400,
    "Attach a file or enter your answer.",
  );
  const file = await storeFile(req.file);
  let result, oldFile;
  try {
    await mongoose.connection.transaction(async (session) => {
      const fresh = await Assignment.findById(req.params.id).session(session);
      assert(
        fresh && new Date() <= fresh.dueAt,
        409,
        "The deadline has passed or the assignment was removed.",
      );
      await accessCourse(req.user, fresh.course, false, session);
      await Assignment.updateOne(
        { _id: fresh._id },
        { $inc: { revision: 1 } },
        { session },
      );
      const existing = await Submission.findOne({
        assignment: fresh._id,
        student: req.user._id,
      }).session(session);
      if (existing)
        assert(
          !(await Grade.exists({ submission: existing._id }).session(session)),
          409,
          "A graded submission cannot be replaced.",
        );
      oldFile = existing?.file;
      if (existing) {
        existing.text = req.body.text || "";
        if (file) existing.file = file;
        existing.submittedAt = new Date();
        existing.late = false;
        result = await existing.save({ session });
      } else {
        [result] = await Submission.create(
          [
            {
              assignment: fresh._id,
              course: fresh.course,
              student: req.user._id,
              text: req.body.text,
              file,
              late: false,
            },
          ],
          { session },
        );
      }
    });
  } catch (err) {
    await removeFile(file).catch(() => {});
    throw err;
  }
  if (file && oldFile) await removeFile(oldFile).catch(() => {});
  res.status(201).json({ submission: result });
}
export async function submissionFile(req, res) {
  const record = await Submission.findById(req.params.id);
  assert(record, 404, "Submission not found.");
  await ownOrInstructor(req.user, record);
  await downloadFile(record.file, res);
}
export async function grade(req, res) {
  let grade;
  await mongoose.connection.transaction(async (session) => {
    const submission = await Submission.findById(req.params.id).session(
      session,
    );
    assert(submission, 404, "Submission not found.");
    await accessCourse(req.user, submission.course, true, session);
    const assignment = await Assignment.findById(submission.assignment).session(
      session,
    );
    assert(
      req.body.score <= assignment.maxPoints,
      400,
      `Score cannot exceed ${assignment.maxPoints}.`,
    );
    await Assignment.updateOne(
      { _id: assignment._id },
      { $inc: { revision: 1 } },
      { session },
    );
    await Submission.updateOne(
      { _id: submission._id },
      { $inc: { revision: 1 } },
      { session },
    );
    grade = await Grade.findOneAndUpdate(
      { submission: submission._id },
      {
        $set: {
          ...req.body,
          assignment: submission.assignment,
          course: submission.course,
          student: submission.student,
          gradedBy: req.user._id,
        },
      },
      { upsert: true, new: true, runValidators: true, session },
    );
    if (req.body.published)
      await notifyUsers(
        [submission.student],
        {
          title: "Your grade is ready",
          body: `Feedback is available for ${assignment.title}.`,
          link: "/results",
        },
        session,
      );
  });
  res.json({ grade });
}
export async function grades(req, res) {
  const ids = await accessibleCourseIds(req.user);
  const filter = { course: { $in: ids } };
  if (req.user.role === "student") {
    filter.student = req.user._id;
    filter.published = true;
  }
  res.json({
    grades: await Grade.find(filter)
      .populate("assignment", "title maxPoints")
      .populate("course", "title code color")
      .populate("student", "name")
      .sort({ updatedAt: -1 }),
  });
}
export async function materials(req, res) {
  const ids = await accessibleCourseIds(req.user);
  res.json({
    materials: await StudyMaterial.find({ course: { $in: ids } })
      .populate("course", "title code color")
      .populate("uploadedBy", "name")
      .sort({ createdAt: -1 }),
  });
}
export async function createMaterial(req, res) {
  const course = await accessCourse(req.user, req.body.course, true);
  assert(course.active, 400, "This course is archived.");
  assert(
    req.file || req.body.textContent?.trim(),
    400,
    "Add a file or study notes.",
  );
  const file = await storeFile(req.file);
  let material;
  try {
    await mongoose.connection.transaction(async (session) => {
      await accessCourse(req.user, req.body.course, true, session);
      [material] = await StudyMaterial.create(
        [{ ...req.body, file, uploadedBy: req.user._id }],
        { session },
      );
      await notifyUsers(
        await courseRecipients(req.body.course, ["student"], session),
        {
          title: "New learning material",
          body: req.body.title,
          link: "/materials",
        },
        session,
      );
    });
  } catch (err) {
    await removeFile(file).catch(() => {});
    throw err;
  }
  res.status(201).json({ material });
}
export async function materialFile(req, res) {
  const material = await StudyMaterial.findById(req.params.id);
  assert(material, 404, "Material not found.");
  await accessCourse(req.user, material.course);
  await downloadFile(material.file, res);
}
export async function deleteMaterial(req, res) {
  const material = await StudyMaterial.findById(req.params.id);
  assert(material, 404, "Material not found.");
  await accessCourse(req.user, material.course, true);
  await removeFile(material.file);
  await material.deleteOne();
  res.json({ message: "Material deleted." });
}
