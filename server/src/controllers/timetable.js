import { TimetableSlot } from "../models/index.js";
import { accessibleCourseIds } from "../services/access.js";
import { scheduleTransaction, checkSlot } from "../services/scheduling.js";
import { assert } from "../utils/errors.js";
export async function list(req, res) {
  const ids = await accessibleCourseIds(req.user);
  res.json({
    slots: await TimetableSlot.find({ course: { $in: ids } })
      .populate("course")
      .populate("teacher", "name")
      .populate("classroom")
      .sort({ day: 1, startMinute: 1 }),
  });
}
export async function create(req, res) {
  const slot = await scheduleTransaction(async (session) => {
    const data = await checkSlot(req.body, null, session);
    return (await TimetableSlot.create([data], { session }))[0];
  });
  res.status(201).json({ slot });
}
export async function update(req, res) {
  const slot = await scheduleTransaction(async (session) => {
    assert(
      await TimetableSlot.exists({ _id: req.params.id }).session(session),
      404,
      "Timetable slot not found.",
    );
    const data = await checkSlot(req.body, req.params.id, session);
    return TimetableSlot.findByIdAndUpdate(
      req.params.id,
      { $set: data },
      { new: true, runValidators: true, session },
    );
  });
  res.json({ slot });
}
export async function remove(req, res) {
  await scheduleTransaction(async (session) => {
    assert(
      await TimetableSlot.findByIdAndDelete(req.params.id, { session }),
      404,
      "Timetable slot not found.",
    );
  });
  res.json({ message: "Timetable slot deleted." });
}
