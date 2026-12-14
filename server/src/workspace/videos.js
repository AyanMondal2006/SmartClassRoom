import { tracks } from "../guidance/curriculum.js";
import { createHash } from "node:crypto";
import { ApiError, assert } from "../utils/errors.js";
import { VideoCache } from "./models.js";
import { videoId } from "./captions.js";

const cache = new Map();
const pending = new Map();
const day = 86400000;
const quotaKey = () =>
  "search-" +
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const quotaMessage =
  "YouTube search has reached its daily limit. Try a saved lesson or a roadmap pick.";

async function reserveSearch() {
  const _id = quotaKey();
  await VideoCache.updateOne(
    { _id },
    { $setOnInsert: { calls: 0, expiresAt: new Date(Date.now() + 2 * day) } },
    { upsert: true },
  );
  const result = await VideoCache.updateOne(
    { _id, calls: { $lt: 100 } },
    { $inc: { calls: 1 } },
  );
  assert(result.modifiedCount, 429, quotaMessage);
}

async function request(path, params) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + path);
  url.search = new URLSearchParams(params);
  const r = await fetch(url, {
    headers: { "X-Goog-Api-Key": process.env.YOUTUBE_API_KEY.trim() },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  }).catch(() => {
    throw new ApiError(
      503,
      "Could not reach YouTube. Check the server connection and retry.",
    );
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) {
    const reason = data?.error?.errors?.[0]?.reason;
    if (
      r.status === 429 ||
      ["quotaExceeded", "dailyLimitExceeded"].includes(reason)
    )
      throw new ApiError(429, quotaMessage);
    throw new ApiError(
      503,
      [400, 403].includes(r.status)
        ? "YouTube rejected the request. Check the API key, YouTube Data API v3 access and restrictions."
        : "YouTube search is temporarily unavailable.",
    );
  }
  return data;
}

async function cachedPage(path, params) {
  const _id = createHash("sha256")
    .update(JSON.stringify([path, params]))
    .digest("hex");
  if (pending.has(_id)) return pending.get(_id);
  const work = (async () => {
    const cached = await VideoCache.findOne({
      _id,
      expiresAt: { $gt: new Date() },
    }).lean();
    if (cached) return cached.page;
    assert(
      process.env.YOUTUBE_API_KEY?.trim(),
      503,
      "YouTube search needs YOUTUBE_API_KEY on the server. Restart the API after configuring it.",
    );
    if (path === "search") await reserveSearch();
    const page = await request(path, params);
    await VideoCache.updateOne(
      { _id },
      { $set: { page, expiresAt: new Date(Date.now() + day) } },
      { upsert: true },
    );
    return page;
  })();
  pending.set(_id, work);
  try {
    return await work;
  } finally {
    pending.delete(_id);
  }
}
export async function youtube(path, params) {
  return (await cachedPage(path, params)).items || [];
}

export function recommendations(interests) {
  return Object.entries(tracks)
    .map(([key, t]) => ({
      id: videoId(t.resource.url),
      title: t.resource.title,
      channel: t.resource.provider,
      topic: t.title,
      recommended: interests.includes(key),
    }))
    .filter((v) => v.id)
    .sort((a, b) => Number(b.recommended) - Number(a.recommended));
}

export async function discover({ q, language, level, page }) {
  const result = await cachedPage("search", {
    part: "snippet",
    type: "video",
    q: [q.trim().replace(/\s+/g, " ").toLowerCase(), level]
      .filter(Boolean)
      .join(" "),
    maxResults: "20",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    safeSearch: "strict",
    ...(language && { relevanceLanguage: language }),
    ...(page && { pageToken: page }),
  });
  const ids = [
    ...new Set(
      (result.items || [])
        .map((v) => v.id?.videoId)
        .filter((id) => /^[\w-]{11}$/.test(id)),
    ),
  ];
  const usage = await VideoCache.findById(quotaKey()).lean();
  const metadata = ids.length
    ? await youtube("videos", {
        id: ids.join(","),
        part: "snippet,contentDetails,statistics,status",
      })
    : [];
  const rows = new Map(metadata.map((v) => [v.id, v]));
  return {
    items: ids.flatMap((id) => {
      const v = rows.get(id);
      if (
        !v?.snippet ||
        v.status?.embeddable === false ||
        v.status?.privacyStatus === "private"
      )
        return [];
      return [
        {
          id,
          title: v.snippet.title,
          channel: v.snippet.channelTitle,
          duration: v.contentDetails?.duration,
          published: v.snippet.publishedAt,
          views: v.statistics?.viewCount,
        },
      ];
    }),
    next: result.nextPageToken || null,
    searchesToday: usage?.calls || 0,
  };
}
export async function videosFor(id) {
  const track = tracks[id],
    now = Date.now();
  if (cache.get(id)?.until > now) return cache.get(id).rows;
  const curated = {
    title: track.resource.title,
    provider: track.resource.provider,
    url: track.resource.url,
    reason: "Curriculum selection",
    rank: 70,
  };
  let rows = [curated],
    ttl = 60000;
  if (process.env.YOUTUBE_API_KEY)
    try {
      const results = await youtube("search", {
        part: "snippet",
        type: "video",
        maxResults: "5",
        q: track.title + " full course",
        videoEmbeddable: "true",
      });
      const ids = results.map((x) => x.id.videoId).filter(Boolean);
      if (ids.length) {
        const videos = await youtube("videos", {
          part: "snippet,statistics",
          id: ids.join(","),
        });
        const terms = track.title
          .toLowerCase()
          .split(/[^a-z]+/)
          .filter((w) => w.length >= 3);
        rows.push(
          ...videos.map((v) => {
            const views = Number(v.statistics.viewCount || 0),
              likes = Number(v.statistics.likeCount || 0);
            const relevance =
              terms.filter((t) => v.snippet.title.toLowerCase().includes(t))
                .length / Math.max(1, terms.length);
            return {
              title: v.snippet.title,
              provider: v.snippet.channelTitle,
              url: "https://www.youtube.com/watch?v=" + v.id,
              reason: "YouTube · " + views.toLocaleString("en-US") + " views",
              rank:
                60 * relevance +
                Math.min(25, (likes / Math.max(1, views)) * 1000) +
                Math.min(15, Math.log10(views + 1) * 2),
            };
          }),
        );
      }
      ttl = 6 * 3600000;
    } catch {
      /* Keep the curated selection when the provider is unavailable. */
    }
  rows = rows
    .sort((a, b) => b.rank - a.rank)
    .filter((r, i, all) => all.findIndex((x) => x.url === r.url) === i);
  cache.set(id, { rows, until: now + ttl });
  return rows;
}
