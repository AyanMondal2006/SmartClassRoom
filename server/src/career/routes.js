import { Router } from "express";
import rateLimit from "express-rate-limit";
import { roles } from "../middleware/auth.js";
import { resumeRoutes } from "./resumes.js";
import { taskRoutes } from "./tasks.js";
import { jobRoutes } from "./jobs.js";
import { auditRoutes } from "./audits.js";
import { aiRoutes } from "./assistant.js";
import { communityRoutes } from "./community.js";
import { learningRoutes } from "./learning.js";
import { operationRoutes } from "./operations.js";
export const career = Router();
career.use(rateLimit({ windowMs: 60000, limit: 240 }));
career.use(roles("student", "admin"), operationRoutes, communityRoutes);
career.use(
  roles("student"),
  resumeRoutes,
  taskRoutes,
  jobRoutes,
  auditRoutes,
  aiRoutes,
  learningRoutes,
);
