import { YoutubeTranscript } from "youtube-transcript";
import { decodeHTML } from "entities";
import { assert } from "../utils/errors.js";

export function videoId(url) {
  if (!url) return null;
  let link;
  try {
    link = new URL(url);
  } catch {
    return null;
  }
  if (link.protocol !== "https:" || link.username || link.password || link.port)
    return null;
  let id;
  if (link.hostname === "youtu.be") id = link.pathname.slice(1);
  else if (
    ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(link.hostname)
  )
    id =
      link.pathname === "/watch"
        ? link.searchParams.get("v")
        : link.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)\/?$/)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
export async function captionsFor(id) {
  const signal = AbortSignal.timeout(8000);
  let text = "";
  try {
    const segments = await YoutubeTranscript.fetchTranscript(id, {
      fetch(url, init) {
        const link = new URL(url);
        if (
          link.origin !== "https://www.youtube.com" ||
          link.username ||
          link.password
        )
          throw Error("Invalid caption source");
        return fetch(link, { ...init, redirect: "error", signal });
      },
    });
    text = decodeHTML(segments.map((s) => s.text).join(" "))
      .replace(/\s+/g, " ")
      .trim();
  } catch {
    // Private, blocked and uncaptioned videos all need the user's transcript.
  }
  assert(
    text.length >= 30,
    422,
    "Could not read public YouTube captions. Paste the transcript below or try another public video.",
  );
  return text;
}

// Keep long lectures within the free provider's token budget. Cover the
// beginning, middle and end, and label sampled summaries in the UI.
export function excerpts(text, limit = 18000) {
  if (text.length <= limit) return text;
  const size = Math.floor(limit / 10);
  return Array.from({ length: 10 }, (_, index) => {
    const start = Math.round(((text.length - size) * index) / 9);
    return text.slice(start, start + size);
  }).join("\n[…]\n");
}
