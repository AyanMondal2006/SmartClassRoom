import { define, ref, text } from "./shared.js";
import { fields, goals, tracks, taskByKey } from "../guidance/curriculum.js";
const enumText = (values) => ({ type: String, enum: values, required: true });
const topics = { type: [enumText(Object.keys(tracks))], required: true };
export const GuidanceProfile = define(
  "GuidanceProfile",
  {
    student: ref("User"),
    field: enumText(Object.keys(fields)),
    branch: text(40),
    year: { type: Number, min: 1, max: 6, required: true },
    goal: enumText(Object.keys(goals)),
    aspiration: text(180, false),
    targetRole: text(80, false),
    hobbies: [text(40)],
    learningStyle: text(30, false),
    sessionMinutes: Number,
    priority: text(30, false),
    intakeVersion: Number,
    interests: topics,
    familiar: [enumText([...taskByKey.keys()])],
    weeklyHours: { type: Number, min: 1, max: 20, required: true },
    days: [{ type: Number, min: 0, max: 6 }],
    region: text(70, false),
    openingTypes: [enumText(["job", "internship"])],
    alerts: { type: Boolean, default: false },
    alertsSince: { type: Date, default: null },
  },
  [
    [{ student: 1 }, { unique: true }],
    [{ alerts: 1, student: 1 }, {}],
  ],
);
export const StudyProgress = define(
  "StudyProgress",
  {
    student: ref("User"),
    task: enumText([...taskByKey.keys()]),
    status: enumText(["practice", "completed"]),
    attempts: { type: Number, min: 0, default: 0 },
    note: text(900),
    projectUrl: text(1500, false),
    completedAt: Date,
  },
  [[{ student: 1, task: 1 }, { unique: true }]],
);
export const CareerItem = define(
  "CareerItem",
  {
    kind: enumText(["news", "internship", "job"]),
    source: text(90),
    publisher: text(100),
    externalId: text(1500),
    title: text(400),
    url: text(1500),
    location: text(250, false),
    skills: [text(80)],
    description: text(32000, false),
    descriptionCoverage: String,
    contentHash: String,
    workMode: String,
    experience: String,
    employmentType: String,
    salary: {
      min: Number,
      max: Number,
      currency: String,
      period: String,
      estimated: Boolean,
    },
    guidanceEligible: Boolean,
    embeddingHash: String,
    embeddingModel: String,
    identityKey: String,
    duplicateOf: ref("CareerItem", false),
    topics,
    publishedAt: Date,
    alertAt: Date,
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    active: { type: Boolean, default: true },
  },
  [
    [{ source: 1, externalId: 1 }, { unique: true }],
    [{ identityKey: 1, active: 1 }, {}],
    [{ active: 1, kind: 1, publishedAt: -1 }, {}],
    [{ topics: 1, kind: 1, active: 1, lastSeenAt: -1 }, {}],
  ],
);
export const FeedState = define(
  "FeedState",
  {
    key: text(90),
    attemptedAt: Date,
    successAt: Date,
    status: { type: String, enum: ["ok", "unavailable"] },
    leaseUntil: Date,
    owner: text(80, false),
  },
  [[{ key: 1 }, { unique: true }]],
);
export const StudySession = define(
  "StudySession",
  {
    student: ref("User"),
    task: enumText([...taskByKey.keys()]),
    requestId: text(36),
    minutes: { type: Number, min: 1, max: 120, required: true },
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
  },
  [
    [{ student: 1, requestId: 1 }, { unique: true }],
    [{ student: 1, task: 1 }, {}],
  ],
);
