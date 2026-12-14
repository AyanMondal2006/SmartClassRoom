import { z } from "zod";
import { fields, goals, tracks, taskByKey } from "./curriculum.js";

const unique = (list) => new Set(list).size === list.length;
const topic = z.enum(Object.keys(tracks));
const topicList = z
  .array(topic)
  .max(3)
  .refine(unique, "Choose each topic only once.");
export const profileInput = z
  .strictObject({
    aspiration: z.string().trim().max(180).optional(),
    targetRole: z.string().trim().max(80).optional(),
    hobbies: z
      .array(z.string().trim().min(1).max(40))
      .max(6)
      .refine(unique)
      .optional(),
    learningStyle: z
      .enum(["Projects", "Video lessons", "Reading", "Discussion"])
      .optional(),
    priority: z
      .enum([
        "Study plan",
        "Career preparation",
        "Speaking practice",
        "Explore courses",
      ])
      .optional(),
    sessionMinutes: z
      .union([z.literal(15), z.literal(25), z.literal(45)])
      .optional(),
    field: z.enum(Object.keys(fields)),
    branch: z.string().max(40),
    year: z.number().int().min(1).max(6),
    goal: z.enum(Object.keys(goals)),
    interests: topicList.refine(
      (v) => v.length > 0,
      "Select at least one topic.",
    ),
    familiar: z
      .array(z.string().refine((v) => taskByKey.has(v)))
      .max(9)
      .refine(unique),
    weeklyHours: z.number().int().min(1).max(20),
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7).refine(unique),
    region: z.string().trim().max(70),
    openingTypes: z
      .array(z.enum(["internship", "job"]))
      .min(1)
      .max(2)
      .refine(unique),
    alerts: z.boolean(),
  })
  .refine((p) => Object.hasOwn(fields[p.field].branches, p.branch), {
    path: ["branch"],
    message: "Select a branch in your field.",
  })
  .refine(
    (p) =>
      p.familiar.every((t) => p.interests.includes(taskByKey.get(t)?.track)),
    {
      path: ["familiar"],
      message: "Pick familiarity for one of your chosen topics.",
    },
  );
export function safeHttps(value) {
  if (typeof value !== "string" || value.length > 1500) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !!url.hostname
    );
  } catch {
    return false;
  }
}
export const progressInput = z
  .strictObject({
    task: z.string().refine((t) => taskByKey.has(t), "Unknown milestone."),
    action: z.enum(["practice", "check"]),
    answer: z.number().int().min(0).max(2).optional(),
    note: z.string().trim().min(10).max(900),
    projectUrl: z
      .string()
      .trim()
      .max(1500)
      .refine((s) => !s || safeHttps(s), "Use an HTTPS project link.")
      .default(""),
  })
  .refine((a) => a.action !== "check" || a.answer !== undefined, {
    path: ["answer"],
    message: "Choose a checkpoint answer.",
  });
export const sessionInput = z.strictObject({
  task: z.string().refine((t) => taskByKey.has(t), "Unknown milestone."),
  minutes: z.number().int().min(1).max(120),
  requestId: z.uuid(),
});
