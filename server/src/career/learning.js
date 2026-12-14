import { Router } from "express";
import { z } from "zod";
import { tracks } from "../guidance/curriculum.js";
import { youtube } from "../workspace/videos.js";
import { SkillPlan } from "./models.js";
import { asyncHandler as a, assert } from "../utils/errors.js";
import { validate, validateIds } from "../middleware/validate.js";
import { parseQuery, preferences, transaction, revision } from "./resumes.js";
const catalogue = [
  {
    id: "i_LwzRVP7bg",
    title: "Machine Learning for Everybody",
    provider: "freeCodeCamp.org",
    tags: ["ai", "ml", "ai/ml", "machine learning", "python"],
    language: "en",
    level: "Beginner",
    format: "course",
    prerequisite: "Basic Python",
    url: "https://www.youtube.com/watch?v=i_LwzRVP7bg",
  },
  {
    id: "PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH",
    title: "100 Days of Machine Learning",
    provider: "CampusX",
    tags: ["ai", "ml", "ai/ml", "machine learning", "python"],
    language: "hi",
    level: "Beginner",
    format: "playlist",
    prerequisite: "Basic Python",
    url: "https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH",
  },
  ...Object.entries(tracks).map(([key, t]) => ({
    id: new URL(t.resource.url).searchParams.get("v"),
    title: t.resource.title,
    provider: t.resource.provider,
    tags: [key, t.title, ...t.skills, ...t.terms].map((s) => s.toLowerCase()),
    language: "en",
    level: "Beginner",
    format: "course",
    prerequisite: "Start with the first exercise",
    url: t.resource.url,
  })),
];
const input = z.object({
  topic: z.string().trim().min(1).max(90),
  targetRole: z.string().trim().max(100).default(""),
  level: z.enum(["Beginner", "Intermediate", "Advanced"]).default("Beginner"),
  language: z.enum(["en", "hi", "any"]).default("en"),
  hours: z.coerce.number().int().min(1).max(20).default(4),
  format: z.enum(["any", "course", "playlist", "video"]).default("any"),
  intent: z
    .enum(["Introduction", "Project practice", "Specialization"])
    .default("Project practice"),
});
const cache = new Map();
export async function recommendations(
  {
    topic,
    targetRole = "",
    level,
    language,
    hours,
    format = "any",
    intent = "Project practice",
  },
  lookup = youtube,
) {
  const term = topic.toLowerCase(),
    key = JSON.stringify([term, level, language, format, intent, targetRole]);
  let resources = catalogue
    .filter(
      (r) =>
        r.tags.some(
          (t) => t === term || (term.length >= 3 && t.includes(term)),
        ) &&
        (language === "any" || r.language === language),
    )
    .map((r) => ({ ...r, origin: "Curated", duration: null }));
  // General analytics courses are not a substitute for a machine-learning course.
  if (["ai", "ml", "machine learning", "ai/ml"].includes(term))
    resources = resources.filter((r) => r.tags.includes("ai/ml"));
  const cached = cache.get(key);
  let availability = "Curated catalogue · live metadata unavailable",
    live = [];
  if (cached && cached.until > Date.now()) {
    live = cached.rows;
    resources = cached.resources;
    availability = cached.availability;
  } else if (process.env.YOUTUBE_API_KEY || lookup !== youtube) {
    try {
      const hits =
        format === "playlist"
          ? []
          : await lookup("search", {
              part: "snippet",
              type: "video",
              q:
                topic +
                " " +
                level +
                " " +
                intent +
                " " +
                targetRole +
                " " +
                (format === "video" ? "lesson" : "course"),
              maxResults: "6",
              ...(language === "any" ? {} : { relevanceLanguage: language }),
              videoEmbeddable: "true",
            });
      const ids = [
        ...new Set(
          [
            ...resources
              .filter((r) => r.format !== "playlist")
              .map((r) => r.id),
            ...hits.map((r) => r.id?.videoId),
          ].filter((s) => /^[\w-]{11}$/.test(s)),
        ),
      ];
      const meta = ids.length
        ? await lookup("videos", {
            part: "snippet,contentDetails,status",
            id: ids.join(","),
          })
        : [];
      const checked = [];
      for (const r of resources) {
        if (r.format === "playlist") {
          const info = await lookup("playlists", {
              part: "snippet,status",
              id: r.id,
            }),
            sequence = info.some(
              (p) => p.id === r.id && p.status?.privacyStatus === "public",
            )
              ? await lookup("playlistItems", {
                  part: "snippet,contentDetails",
                  playlistId: r.id,
                  maxResults: "6",
                })
              : [];
          const entries = sequence.filter(
            (i) =>
              i.contentDetails?.videoId &&
              !["Private video", "Deleted video"].includes(i.snippet?.title),
          );
          if (entries.length)
            checked.push({
              ...r,
              sequence: entries.map((i) => ({
                id: i.contentDetails.videoId,
                title: i.snippet.title,
              })),
              verifiedAt: new Date(),
            });
        } else {
          const v = meta.find(
            (v) => v.id === r.id && v.status?.privacyStatus === "public",
          );
          if (v)
            checked.push({
              ...r,
              duration: v.contentDetails?.duration || null,
              verifiedAt: new Date(),
            });
        }
      }
      resources = checked;
      live = meta
        .filter(
          (v) =>
            !checked.some((r) => r.id === v.id) &&
            ids.includes(v.id) &&
            v.status?.privacyStatus === "public" &&
            (language === "any" ||
              v.snippet.defaultAudioLanguage?.split("-")[0] === language),
        )
        .map((v) => ({
          id: v.id,
          title: v.snippet.title,
          provider: v.snippet.channelTitle,
          url: "https://www.youtube.com/watch?v=" + v.id,
          language: v.snippet.defaultAudioLanguage || "Unknown",
          duration: v.contentDetails?.duration || null,
          format: "video",
          level: "Unverified",
          origin: "YouTube",
          prerequisite: "Check the creator’s description.",
          verifiedAt: new Date(),
        }));
      availability = "YouTube metadata checked";
      if (cache.size >= 200) cache.delete(cache.keys().next().value);
      cache.set(key, {
        until: Date.now() + 86400000,
        rows: live,
        resources,
        availability,
      });
    } catch {
      if (cached && cached.until + 6 * 86400000 > Date.now()) {
        live = cached.rows;
        resources = cached.resources;
        availability = "YouTube unavailable · last checked results";
      } else availability = "YouTube unavailable · curated catalogue";
    }
  }
  const items = [
    ...new Map([...resources, ...live].map((r) => [r.id, r])).values(),
  ]
    .filter((r) => format === "any" || r.format === format)
    .sort((a, b) => Number(b.level === level) - Number(a.level === level));
  return { items, availability, weeklyMinutes: 60 * hours };
}
function weekTitles(topic) {
  if (/machine learning|ai\/ml|^ml$|^ai$/i.test(topic))
    return [
      "Clean a small dataset in a reproducible notebook",
      "Train a baseline and document the train/test split",
      "Compare validation metrics and check for leakage",
      "Publish a README with limitations and a demonstration",
    ];
  if (/sql|postgres/i.test(topic))
    return [
      "Create a small dataset and document its schema",
      "Write joins and aggregate queries",
      "Test edge cases and compare results",
      "Document the queries, results and limitations",
    ];
  return [
    "Document a worked example of " + topic,
    "Build a small project using " + topic,
    "Test the project and explain one limitation",
    "Record reproducible instructions and evidence",
  ];
}
export const learningRoutes = Router();
learningRoutes.param("id", (req, res, next) => validateIds(req, res, next));
learningRoutes.get(
  "/learning/recommendations",
  a(async (req, res) =>
    res.json(await recommendations(parseQuery(input, req))),
  ),
);
learningRoutes.get(
  "/learning/plans",
  a(async (req, res) =>
    res.json({
      items: await SkillPlan.find({ owner: req.user._id })
        .sort({ updatedAt: -1 })
        .lean(),
    }),
  ),
);
learningRoutes.post(
  "/learning/plans",
  validate(
    input
      .extend({
        resourceId: z.string().max(100),
        prerequisitesMet: z.boolean().default(true),
      })
      .strict(),
  ),
  a(async (req, res) => {
    const b = req.body,
      owner = req.user._id,
      skill = b.topic.toLowerCase(),
      available = await recommendations(b),
      resource = available.items.find((r) => r.id === b.resourceId);
    assert(resource, 422, "Select an available recommendation.");
    const plan = await transaction(async (session) => {
      await preferences(owner, session);
      let p = await SkillPlan.findOne({ owner, skill }).session(session);
      if (!p)
        p = new SkillPlan({ owner, skill, version: 0, weeks: [], history: [] });
      const minutes = b.hours * 60,
        learn = Math.floor((minutes * 3) / 8),
        practice = Math.floor(minutes / 2);
      if (p.version)
        p.history.push({
          version: p.version,
          resource: p.resource.id,
          hours: p.hours,
          at: new Date(),
          completed: p.weeks.filter((w) => w.note).length,
        });
      p.resource = {
        ...resource,
        title:
          resource.origin === "YouTube" ? "YouTube lesson" : resource.title,
        ...(resource.origin === "YouTube"
          ? { duration: null, provider: "YouTube", verifiedAt: null }
          : {}),
      };
      p.level = b.level;
      p.language = b.language;
      p.hours = b.hours;
      p.intent = b.intent;
      p.targetRole = b.targetRole;
      p.format = b.format;
      p.version++;
      p.weeks = weekTitles(b.topic).map((title, i) =>
        p.weeks[i]?.note
          ? p.weeks[i]
          : {
              title:
                i === 0 && !b.prerequisitesMet
                  ? "Review prerequisites and complete a worked example for " +
                    b.topic
                  : title,
              learn,
              practice,
              review: minutes - learn - practice,
              note: "",
              url: "",
            },
      );
      return p.save({ session });
    });
    res.status(201).json({ plan });
  }),
);
learningRoutes.put(
  "/learning/plans/:id/evidence",
  validate(
    z.strictObject({
      version: revision,
      week: z.number().int().min(0).max(3),
      note: z.string().trim().min(12).max(900),
      url: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(1500)]),
    }),
  ),
  a(async (req, res) => {
    const b = req.body,
      base = "weeks." + b.week;
    const filter = {
      _id: req.params.id,
      owner: req.user._id,
      version: b.version,
    };
    if (b.week > 0)
      filter["weeks." + (b.week - 1) + ".note"] = { $exists: true, $ne: "" };
    const plan = await SkillPlan.findOneAndUpdate(
      filter,
      {
        $set: {
          [base + ".note"]: b.note,
          [base + ".url"]: b.url,
          [base + ".completedAt"]: new Date(),
        },
        $inc: { version: 1 },
      },
      { new: true },
    );
    assert(
      plan,
      409,
      "Reload your plan and complete the preceding exercise first.",
    );
    res.json({ plan });
  }),
);
