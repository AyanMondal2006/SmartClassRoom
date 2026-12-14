import crypto from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { User, StudentProfile, TeacherProfile } from "../models/index.js";
import { issueSession, cookieOptions, publicUser } from "../middleware/auth.js";
import { assert } from "../utils/errors.js";
import { mailReady, sendResetEmail } from "../services/mail.js";
const digest = (s) => crypto.createHash("sha256").update(s).digest("hex");
export async function register(req, res) {
  const { name, email, password } = req.body;
  const passwordHash = await bcrypt.hash(password, 12);
  let user;
  await mongoose.connection.transaction(async (session) => {
    [user] = await User.create(
      [{ name, email, passwordHash, role: "student" }],
      { session },
    );
    await StudentProfile.create(
      [
        {
          user: user._id,
          rollNumber: `REG-${user._id.toString().slice(-10).toUpperCase()}`,
        },
      ],
      { session },
    );
  });
  res
    .status(201)
    .json({ user: publicUser(user), csrfToken: issueSession(res, user) });
}
export async function login(req, res) {
  const user = await User.findOne({ email: req.body.email }).select(
    "+passwordHash +tokenVersion +photo",
  );
  const valid =
    user && (await bcrypt.compare(req.body.password, user.passwordHash));
  assert(valid && user.active, 401, "Email or password is incorrect.");
  res.json({ user: publicUser(user), csrfToken: issueSession(res, user) });
}
export async function me(req, res) {
  const model = req.user.role === "teacher" ? TeacherProfile : StudentProfile;
  const profile =
    req.user.role === "admin"
      ? null
      : await model.findOne({ user: req.user._id }).populate("department");
  res.json({ user: publicUser(req.user), profile, csrfToken: req.claims.csrf });
}
export async function logout(req, res) {
  res.clearCookie("sc_session", { ...cookieOptions, maxAge: undefined });
  res.json({ message: "Signed out." });
}
export async function forgotPassword(req, res) {
  assert(
    mailReady(),
    503,
    "Password reset email is not configured. Contact your administrator.",
  );
  const user = await User.findOne({ email: req.body.email, active: true });
  if (user) {
    const token = crypto.randomBytes(32).toString("hex");
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetHash: digest(token),
          resetExpires: new Date(Date.now() + 15 * 60000),
        },
      },
    );
    await sendResetEmail(user, token);
  }
  res.json({
    message:
      "If this email has an active account, a password reset link has been sent.",
  });
}
export async function resetPassword(req, res) {
  const passwordHash = await bcrypt.hash(req.body.password, 12);
  const user = await User.findOneAndUpdate(
    {
      resetHash: digest(req.body.token),
      resetExpires: { $gt: new Date() },
      active: true,
    },
    {
      $set: { passwordHash },
      $unset: { resetHash: 1, resetExpires: 1 },
      $inc: { tokenVersion: 1 },
    },
  );
  assert(user, 400, "The reset link is invalid or has expired.");
  res.clearCookie("sc_session", { ...cookieOptions, maxAge: undefined });
  res.json({ message: "Password updated. You can now sign in." });
}
export async function updateProfile(req, res) {
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: req.body },
    { new: true, runValidators: true },
  ).select("+photo");
  res.json({ user: publicUser(user) });
}
export async function changePassword(req, res) {
  const user = await User.findById(req.user._id).select("+passwordHash");
  assert(
    await bcrypt.compare(req.body.currentPassword, user.passwordHash),
    400,
    "Current password is incorrect.",
  );
  const hash = await bcrypt.hash(req.body.password, 12);
  await User.updateOne(
    { _id: user._id },
    {
      $set: { passwordHash: hash },
      $unset: { resetHash: 1, resetExpires: 1 },
      $inc: { tokenVersion: 1 },
    },
  );
  res.clearCookie("sc_session", { ...cookieOptions, maxAge: undefined });
  res.json({ message: "Password updated. Sign in again." });
}
