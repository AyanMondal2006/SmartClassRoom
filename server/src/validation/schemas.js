import { z } from "zod";
export const id = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid record identifier");
const str = (max = 160) => z.string().trim().min(1).max(max);
const optionalText = (max) => z.string().trim().max(max).optional();
export const password = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(72)
  .refine(
    (s) => Buffer.byteLength(s, "utf8") <= 72,
    "Password must be at most 72 UTF-8 bytes",
  )
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number");
const email = z
  .email()
  .max(254)
  .transform((s) => s.toLowerCase().trim());
export const register = z.object({ name: str(100), email, password }).strict();
export const login = z
  .object({ email, password: z.string().min(1).max(200) })
  .strict();
export const forgot = z.object({ email }).strict();
export const reset = z
  .object({ token: z.string().regex(/^[a-f\d]{64}$/), password })
  .strict();
export const profile = z.strictObject({
  name: str(100),
  bio: z.string().trim().max(360).optional(),
  photo: z
    .string()
    .max(68000)
    .refine((value) => {
      if (!value) return true;
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))
        return false;
      const bytes = Buffer.from(value.slice(23), "base64");
      return (
        bytes.length >= 4 &&
        bytes.readUIntBE(0, 3) === 0xffd8ff &&
        bytes.readUInt16BE(bytes.length - 2) === 0xffd9
      );
    }, "Please upload a valid profile photo.")
    .optional(),
});
export const changePassword = z
  .object({ currentPassword: z.string().min(1).max(200), password })
  .strict();
export const department = z.object({ name: str(100), code: str(20) }).strict();
export const classroom = z
  .object({
    name: str(80),
    building: str(80),
    capacity: z.coerce.number().int().min(1).max(1000),
    type: z.enum(["Lecture hall", "Laboratory", "Seminar room"]),
  })
  .strict();
export const availability = z
  .array(
    z
      .object({
        day: z.number().int().min(0).max(6),
        startMinute: z.number().int().min(0).max(1439),
        endMinute: z.number().int().min(1).max(1440),
      })
      .strict()
      .refine((v) => v.endMinute > v.startMinute, "End must be after start"),
  )
  .max(28);
export const createUser = z
  .object({
    name: str(100),
    email,
    password,
    role: z.enum(["teacher", "student"]),
    identifier: str(40),
    department: id.optional(),
    semester: z.coerce.number().int().min(1).max(12).optional(),
    availability: availability.optional(),
  })
  .strict();
export const updateUser = z
  .object({
    name: str(100).optional(),
    active: z.boolean().optional(),
    identifier: str(40).optional(),
    department: id.optional(),
    semester: z.coerce.number().int().min(1).max(12).optional(),
    availability: availability.optional(),
  })
  .strict();
export const course = z
  .object({
    title: str(),
    code: str(30),
    term: str(40),
    section: str(30),
    description: optionalText(2000),
    department: id,
    teacher: id,
    credits: z.coerce.number().int().min(1).max(10),
    color: z.enum(["violet", "blue", "amber", "teal"]).default("violet"),
    active: z.boolean().default(true),
  })
  .strict();
export const enroll = z.object({ student: id }).strict();
export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      !Number.isNaN(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
    "Invalid date",
  );
export const session = z.object({ course: id, date: dateString }).strict();
export const mark = z
  .object({
    records: z
      .array(
        z
          .object({
            student: id,
            status: z.enum(["present", "absent", "late", "excused"]),
          })
          .strict(),
      )
      .min(1)
      .max(1000),
  })
  .strict();
export const slot = z
  .object({
    course: id,
    classroom: id,
    day: z.coerce.number().int().min(0).max(6),
    startMinute: z.coerce.number().int().min(0).max(1439),
    endMinute: z.coerce.number().int().min(1).max(1440),
    validFrom: dateString,
    validTo: dateString,
  })
  .strict()
  .refine((v) => v.endMinute > v.startMinute, "End must be after start")
  .refine((v) => v.validTo >= v.validFrom, "Invalid date range");
export const assignment = z
  .object({
    course: id,
    title: str(),
    description: str(10000),
    dueAt: z.iso.datetime({ offset: true }),
    maxPoints: z.coerce.number().min(1).max(1000),
  })
  .strict();
export const submission = z.object({ text: optionalText(10000) }).strict();
export const grade = z
  .object({
    score: z.coerce.number().min(0).max(1000),
    feedback: optionalText(4000),
    published: z.boolean(),
  })
  .strict();
export const material = z
  .object({
    course: id,
    title: str(),
    description: optionalText(2000),
    textContent: optionalText(30000),
  })
  .strict();
export const announcement = z
  .object({
    title: str(),
    body: str(6000),
    scope: z.enum(["global", "course"]),
    course: id.optional(),
    roles: z
      .array(z.enum(["admin", "teacher", "student"]))
      .min(1)
      .max(3),
  })
  .strict()
  .refine((v) => v.scope !== "course" || v.course, "Choose a course")
  .refine(
    (v) => v.scope !== "global" || !v.course,
    "Global announcements cannot have a course",
  );
export const ai = z
  .object({
    course: z.union([id, z.literal("")]).default(""),
    threadId: id.optional(),
    question: str(4000),
    style: z.enum(["Auto", "Brief", "Step by step", "Quiz me"]).default("Auto"),
  })
  .strict();
export const qr = z.object({ token: z.string().min(20).max(2000) }).strict();
export const studyLog = z
  .object({
    date: dateString,
    minutes: z.coerce.number().int().min(1).max(480),
    subject: str(120),
    note: optionalText(300),
  })
  .strict();
