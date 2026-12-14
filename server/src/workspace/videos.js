import { tracks } from "../guidance/curriculum.js";
const cache = new Map();
export async function youtube(path, params) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + path);
  url.search = new URLSearchParams({
    ...params,
    key: process.env.YOUTUBE_API_KEY,
  });
  const r = await fetch(url, { signal: AbortSignal.timeout(5500) });
  if (!r.ok) throw new Error("Video search unavailable");
  return (await r.json()).items || [];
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
