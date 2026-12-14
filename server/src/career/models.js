import mongoose from "mongoose";
import { define, ref, text } from "../models/shared.js";
const json = mongoose.Schema.Types.Mixed;
const docFields = {
  title: text(160),
  content: { type: json, required: true },
  layout: { type: json, required: true },
  revision: { type: Number, required: true },
  schemaVersion: { type: Number, default: 1 },
};
export const Resume = define(
  "Resume",
  {
    owner: ref("User"),
    legacyText: String,
    gemini: { type: json, select: false },
    ...docFields,
  },
  [[{ owner: 1, _id: -1 }, {}]],
);
export const ResumeVersion = define(
  "ResumeVersion",
  {
    owner: ref("User"),
    resume: ref("Resume"),
    ...docFields,
    contentHash: text(64),
    mutationId: text(80, false),
  },
  [
    [{ resume: 1, revision: 1 }, { unique: true }],
    [
      { resume: 1, mutationId: 1 },
      {
        unique: true,
        partialFilterExpression: { mutationId: { $type: "string" } },
      },
    ],
  ],
);
export const Preferences = define(
  "CareerPreferences",
  {
    owner: ref("User"),
    primary: ref("Resume", false),
    matchAlerts: { type: Boolean, default: false },
    alertsSince: Date,
    serial: { type: Number, default: 0 },
  },
  [
    [{ owner: 1 }, { unique: true }],
    [{ matchAlerts: 1 }, {}],
  ],
);
export const JobSource = define(
  "JobSource",
  {
    source: text(90),
    externalId: text(1500),
    job: ref("CareerItem"),
    url: text(1500),
    publishedAt: Date,
    firstSeenAt: Date,
    lastSeenAt: Date,
    runId: String,
    contentHash: String,
    active: Boolean,
  },
  [
    [{ source: 1, externalId: 1 }, { unique: true }],
    [{ job: 1 }, {}],
  ],
);
export const JobMatch = define(
  "JobMatch",
  {
    owner: ref("User"),
    resume: ref("Resume"),
    revision: Number,
    job: ref("CareerItem"),
    contentHash: text(64),
    rubric: text(45),
    result: json,
  },
  [
    [
      { owner: 1, resume: 1, revision: 1, job: 1, contentHash: 1, rubric: 1 },
      { unique: true },
    ],
  ],
);
export const ResumeAnalysis = define(
  "ResumeAnalysis",
  {
    owner: ref("User"),
    resume: ref("Resume"),
    revision: Number,
    rubric: text(50),
    role: String,
    result: json,
  },
  [
    [
      { owner: 1, resume: 1, revision: 1, rubric: 1, role: 1 },
      { unique: true },
    ],
  ],
);
export const CareerTask = define(
  "CareerTask",
  {
    owner: ref("User"),
    kind: text(20),
    key: text(90),
    fingerprint: text(64),
    resume: ref("Resume", false),
    revision: Number,
    status: text(20),
    attempts: { type: Number, default: 0 },
    lease: String,
    leaseUntil: Date,
    nextAt: Date,
    payload: json,
    bytes: { type: Buffer, select: false },
    result: json,
    error: String,
    expiresAt: { type: Date, required: true },
  },
  [
    [{ owner: 1, key: 1 }, { unique: true }],
    [{ status: 1, nextAt: 1 }, {}],
    [{ expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ],
);
export const Application = define(
  "JobApplication",
  {
    owner: ref("User"),
    job: ref("CareerItem"),
    status: text(25),
    bookmarked: Boolean,
    notes: text(1500, false),
    posting: json,
    appliedVersion: ref("ResumeVersion", false),
    appliedTitle: String,
    appliedRevision: Number,
    history: [json],
  },
  [[{ owner: 1, job: 1 }, { unique: true }]],
);
export const ProfileAudit = define(
  "ProfileAudit",
  {
    owner: ref("User"),
    kind: text(16),
    role: text(120, false),
    source: text(500, false),
    resume: ref("Resume", false),
    revision: Number,
    inputHash: text(64),
    rubric: text(32),
    result: json,
  },
  [
    [{ owner: 1, createdAt: -1 }, {}],
    [{ owner: 1, inputHash: 1 }, {}],
  ],
);
export const Report = define(
  "CommunityReport",
  {
    reporter: ref("User"),
    post: ref("CommunityPost"),
    target: text(64),
    reason: text(500),
    outcome: text(24),
    moderator: ref("User", false),
  },
  [[{ reporter: 1, post: 1, target: 1 }, { unique: true }]],
);
export const SkillPlan = define(
  "CareerLearningPlan",
  {
    owner: ref("User"),
    skill: text(90),
    resource: json,
    targetRole: String,
    level: String,
    language: String,
    intent: String,
    format: String,
    hours: Number,
    weeks: [json],
    version: Number,
    history: [json],
  },
  [[{ owner: 1, skill: 1 }, { unique: true }]],
);
export const Vector = define(
  "CareerVector",
  {
    owner: ref("User", false),
    key: text(200),
    model: text(100),
    dimensions: Number,
    scope: String,
    job: ref("CareerItem", false),
    contentHash: String,
    active: Boolean,
    values: [Number],
  },
  [
    [{ key: 1 }, { unique: true }],
    [{ scope: 1, job: 1, active: 1 }, {}],
  ],
);
export const Usage = define(
  "CareerUsage",
  {
    key: text(150),
    used: { type: Number, default: 0 },
    responses: Number,
    inputTokens: Number,
    outputTokens: Number,
    reportedTokens: Number,
    expiresAt: Date,
  },
  [
    [{ key: 1 }, { unique: true }],
    [{ expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ],
);
