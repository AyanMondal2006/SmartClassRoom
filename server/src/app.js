import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import path from "node:path";
import fs from "node:fs";
import {randomUUID} from "node:crypto";
import { env, serverRoot } from "./config/env.js";
import routes from "./routes/index.js";
import { errorHandler } from "./middleware/error.js";
import { ApiError } from "./utils/errors.js";
export function createApp() {
  const app = express();
  app.use((req,res,next)=>{req.requestId=randomUUID();res.set("X-Request-Id",req.requestId);next();});
  app.disable("x-powered-by");
  app.set("trust proxy", env.trustProxy);
  app.use(
    helmet({
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "https://www.youtube.com"],
          frameSrc: ["'self'", "https://www.youtube.com", "https://www.youtube-nocookie.com"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https://i.ytimg.com"],
          connectSrc: ["'self'", ...env.origins],
          fontSrc: ["'self'", "data:"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: env.production ? [] : null,
        },
      },
    }),
  );
  const isAllowedOrigin = (req, origin) => {
    if (!origin) return true;
    if (env.origins.includes(origin)) return true;
    const host = req.get("host");
    return Boolean(host && origin === `${req.protocol}://${host}`);
  };
  app.use(
    cors((req, cb) =>
      cb(
        req.headers.origin && !isAllowedOrigin(req, req.headers.origin)
          ? new ApiError(403, "Origin is not allowed.")
          : null,
        { origin: true, credentials: true },
      ),
    ),
  );
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      origin &&
      !isAllowedOrigin(req, origin)
    )
      return next(new ApiError(403, "Origin is not allowed."));
    next();
  });
  app.use("/api/workspace/tutor", express.json({ limit: "2mb" }));
  app.use("/api/career/resume-analysis/gemini", express.json({ limit: "256kb" }));
  // The resume schema allows 80,000 characters, including multi-byte text.
  app.use("/api/career/resumes", express.json({ limit: "256kb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(
    "/api",
    rateLimit({
      windowMs: 15 * 60000,
      limit: 1000,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: () => env.test,
      message: { error: { message: "Too many requests. Try again later." } },
    }),
  );
  app.get("/api/health", (req, res) =>
    res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
      status: mongoose.connection.readyState === 1 ? "ok" : "unavailable",
    }),
  );
  app.use(
    "/api",
    (_req, res, next) => {
      res.setHeader("Cache-Control", "no-store");
      next();
    },
    routes,
  );
  app.use("/api", (req, res, next) =>
    next(new ApiError(404, "API endpoint not found.")),
  );
  const clientDist = path.resolve(serverRoot, "../client/dist");
  if (fs.existsSync(path.join(clientDist, "index.html"))) {
    app.use(express.static(clientDist));
    app.get("/{*path}", (req, res) =>
      res.sendFile(path.join(clientDist, "index.html")),
    );
  }
  app.use(errorHandler);
  return app;
}
