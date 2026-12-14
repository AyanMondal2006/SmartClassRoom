import mongoose from "mongoose";
import { Announcement, Notification, User } from "../models/index.js";
import { accessibleCourseIds, accessCourse } from "../services/access.js";
import { notifyUsers, courseRecipients } from "../services/notifications.js";
import { assert } from "../utils/errors.js";
export async function announcements(req, res) {
  const ids = await accessibleCourseIds(req.user);
  const filter =
    req.user.role === "admin"
      ? {}
      : {
          $or: [
            { createdBy: req.user._id },
            { roles: req.user.role, scope: "global" },
            { roles: req.user.role, scope: "course", course: { $in: ids } },
          ],
        };
  res.json({
    announcements: await Announcement.find(filter)
      .populate("course", "title code")
      .populate("createdBy", "name")
      .sort({ createdAt: -1 })
      .limit(200),
  });
}
export async function createAnnouncement(req, res) {
  let announcement;
  await mongoose.connection.transaction(async (session) => {
    if (req.body.scope === "global")
      assert(
        req.user.role === "admin",
        403,
        "Only admins can publish college-wide announcements.",
      );
    else await accessCourse(req.user, req.body.course, true, session);
    [announcement] = await Announcement.create(
      [{ ...req.body, createdBy: req.user._id }],
      { session },
    );
    const ids =
      req.body.scope === "global"
        ? (
            await User.find({
              role: { $in: req.body.roles },
              active: true,
            }).session(session)
          ).map((u) => u._id)
        : await courseRecipients(req.body.course, req.body.roles, session);
    await notifyUsers(
      ids,
      { title: req.body.title, body: req.body.body, link: "/announcements" },
      session,
    );
  });
  res.status(201).json({ announcement });
}
export async function deleteAnnouncement(req, res) {
  const a = await Announcement.findById(req.params.id);
  assert(a, 404, "Announcement not found.");
  assert(
    req.user.role === "admin" || String(a.createdBy) === String(req.user._id),
    403,
    "Only the author or an admin can delete this announcement.",
  );
  await a.deleteOne();
  res.json({ message: "Announcement deleted." });
}
export async function notifications(req, res) {
  res.json({
    notifications: await Notification.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(200),
    unread: await Notification.countDocuments({
      user: req.user._id,
      readAt: null,
    }),
  });
}
export async function markRead(req, res) {
  const n = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { readAt: new Date() } },
    { new: true },
  );
  assert(n, 404, "Notification not found.");
  res.json({ notification: n });
}
export async function markAllRead(req, res) {
  await Notification.updateMany(
    { user: req.user._id, readAt: null },
    { $set: { readAt: new Date() } },
  );
  res.json({ message: "All notifications marked as read." });
}
