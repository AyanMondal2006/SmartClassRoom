import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";
export const serverRoot = fileURLToPath(new URL("../../", import.meta.url));
dotenv.config({ path: path.join(serverRoot, ".env"), quiet: true });
const production = process.env.NODE_ENV === "production";
const secret = (name) => {
  const value = process.env[name];
  if (
    !value ||
    value.length < 32 ||
    (production && value.startsWith("replace-"))
  )
    throw new Error(
      `${name} must be configured with at least 32 random characters`,
    );
  return value;
};
export const env = {
  production,
  test: process.env.NODE_ENV === "test",
  port: Number(process.env.PORT || 4000),
  campusTimezone: process.env.CAMPUS_TIMEZONE || "Asia/Kolkata",
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: secret("JWT_SECRET"),
  qrSecret: secret("QR_SECRET"),
  origins: (process.env.CLIENT_ORIGINS || "http://localhost:5173")
    .split(",")
    .map((s) => s.trim()),
  appUrl: process.env.APP_URL || "http://localhost:5173",
  secureCookie: production || process.env.COOKIE_SECURE === "true",
  sameSite: process.env.COOKIE_SAME_SITE || "lax",
  trustProxy: Number(process.env.TRUST_PROXY || 0),
  storage: process.env.STORAGE_DRIVER || (production ? "cloudinary" : "local"),
  aiEnabled: process.env.AI_ENABLED === "true",
  aiBaseUrl: (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(
    /\/+$/,
    "",
  ),
  aiModel: process.env.AI_MODEL || "gpt-4.1-mini",
};
if (!["lax", "strict", "none"].includes(env.sameSite))
  throw new Error("Invalid COOKIE_SAME_SITE");
if (env.sameSite === "none" && !env.secureCookie)
  throw new Error("SameSite=None requires secure cookies");
if (
  production &&
  (env.origins.some((o) => !o.startsWith("https://")) ||
    !env.appUrl.startsWith("https://"))
)
  throw new Error("Production origins and APP_URL must use HTTPS");
if (
  !["local", "cloudinary"].includes(env.storage) ||
  (production && env.storage !== "cloudinary")
)
  throw new Error("Production requires Cloudinary storage");
if (env.qrSecret === env.jwtSecret)
  throw new Error("QR_SECRET and JWT_SECRET must differ");

// Fail at startup for an invalid IANA timezone instead of misdating attendance.
new Intl.DateTimeFormat("en-CA", { timeZone: env.campusTimezone }).format();
