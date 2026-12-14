import nodemailer from "nodemailer";
import fs from "node:fs/promises";
import path from "node:path";
import { env, serverRoot } from "../config/env.js";
import { ApiError } from "../utils/errors.js";
export const testOutbox = [];
export function mailReady() {
  return (
    env.test ||
    (!env.production && process.env.DEV_EMAIL_OUTBOX === "true") ||
    Boolean(process.env.SMTP_HOST)
  );
}
export async function sendResetEmail(user, token) {
  const link = `${env.appUrl}/reset-password?token=${token}`;
  const mail = {
    from: process.env.SMTP_FROM || "SmartClassroom <no-reply@example.edu>",
    to: user.email,
    subject: "Reset your SmartClassroom password",
    text: `Hello ${user.name},\n\nReset your password using this link (valid for 15 minutes):\n${link}\n\nIf you did not request this, ignore this email.`,
  };
  if (env.test) {
    testOutbox.push(mail);
    return;
  }
  if (!env.production && process.env.DEV_EMAIL_OUTBOX === "true") {
    const dir = path.join(serverRoot, "storage", "mail");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, `${Date.now()}.json`),
      JSON.stringify(mail, null, 2),
      { mode: 0o600 },
    );
    return;
  }
  if (!process.env.SMTP_HOST)
    throw new ApiError(
      503,
      "Password reset email is not configured. Contact your administrator.",
    );
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_PORT === "465",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  await transport.sendMail(mail);
}
