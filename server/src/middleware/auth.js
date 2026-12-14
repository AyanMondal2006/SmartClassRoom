import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { User } from "../models/index.js";
import { env } from "../config/env.js";
import { ApiError, asyncHandler } from "../utils/errors.js";
export const cookieOptions = {
  httpOnly: true,
  secure: env.secureCookie,
  sameSite: env.sameSite,
  path: "/",
  maxAge: 2 * 60 * 60 * 1000,
};
export function issueSession(res, user) {
  const csrfToken = crypto.randomBytes(32).toString("hex");
  const token = jwt.sign(
    { sub: String(user._id), version: user.tokenVersion || 0, csrf: csrfToken },
    env.jwtSecret,
    {
      algorithm: "HS256",
      expiresIn: "2h",
      issuer: "smartclassroom",
      audience: "smartclassroom-web",
    },
  );
  res.cookie("sc_session", token, cookieOptions);
  return csrfToken;
}
export const authenticate = asyncHandler(async (req, res, next) => {
  const token = req.cookies.sc_session;
  if (!token) throw new ApiError(401, "Please sign in to continue.");
  let claims;
  try {
    claims = jwt.verify(token, env.jwtSecret, {
      algorithms: ["HS256"],
      issuer: "smartclassroom",
      audience: "smartclassroom-web",
    });
  } catch {
    throw new ApiError(401, "Your session expired. Please sign in again.");
  }
  const user = await User.findById(claims.sub).select(
    req.path === "/auth/me" ? "+tokenVersion +photo" : "+tokenVersion",
  );
  if (!user || !user.active || user.tokenVersion !== claims.version)
    throw new ApiError(401, "Your session is no longer valid.");
  req.user = user;
  req.claims = claims;
  next();
});
export const roles =
  (...allowed) =>
  (req, res, next) =>
    allowed.includes(req.user.role)
      ? next()
      : next(new ApiError(403, "You do not have permission for this action."));
export function csrf(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const a = Buffer.from(req.headers["x-csrf-token"] || "");
  const b = Buffer.from(req.claims.csrf || "");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b))
    return next(
      new ApiError(
        403,
        "Invalid security token. Refresh the page and try again.",
      ),
    );
  next();
}
export const publicUser = (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  bio: u.bio || "",
  photo: u.photo || "",
  active: u.active,
  createdAt: u.createdAt,
});
