import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Bookmark, Check, History, PlayCircle, Search, X } from "lucide-react";
import { api, errorMessage, useApi } from "../lib/api";
import { Button, DataState, ErrorBox } from "../components/ui";
import Lesson from "./Lesson";
import "./videos.css";

const libraryPath = "/workspace/videos/library";
const views = {
  discover: "Discover",
  saved: "Saved",
  history: "Watch history",
};
function timestamp(seconds) {
  const mins = Math.floor(seconds / 60);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    (mins >= 60 ? Math.floor(mins / 60) + ":" + pad(mins % 60) : mins) +
    ":" +
    pad(seconds % 60)
  );
}
function duration(iso) {
  const match = iso?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return "";
  const seconds =
    (match[1] || 0) * 3600 + (match[2] || 0) * 60 + Number(match[3] || 0);
  return seconds ? timestamp(seconds) : "";
}
function SearchBar({ query, onSearch, topics }) {
  const [text, setText] = useState(query.q || "");
  const [language, setLanguage] = useState(query.language || "");
  const [level, setLevel] = useState(query.level || "");
  function submit(q) {
    if (q.trim())
      onSearch({
        q: q.trim(),
        ...(language && { language }),
        ...(level && { level }),
      });
  }
  return (
    <section className="video-search">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <label>
          <Search size={20} />
          <input
            type="search"
            aria-label="Search YouTube lessons"
            placeholder="Try Digital Electronics, Python or calculus"
            maxLength={120}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <select
          aria-label="Preferred language"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
        >
          <option value="">Any language</option>
          <option value="en">English</option>
          <option value="hi">Hindi</option>
          <option value="bn">Bengali</option>
        </select>
        <select
          aria-label="Preferred level"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        >
          <option value="">All levels</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
        <Button disabled={!text.trim()}>Search YouTube</Button>
      </form>
      <div className="video-actions">
        {topics.map((topic) => (
          <button
            key={topic}
            onClick={() => {
              setText(topic);
              submit(topic);
            }}
          >
            {topic}
          </button>
        ))}
      </div>
    </section>
  );
}

function useResults(query) {
  const [results, setResults] = useState(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const active = useRef();
  async function search(key, page) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setLoading(true);
    try {
      const params = new URLSearchParams(key);
      if (page) params.set("page", page);
      const { data } = await api.get("/workspace/videos/search", {
        params,
        signal: controller.signal,
      });
      if (!controller.signal.aborted)
        setResults((old) => {
          const previous = page ? old.items : [];
          return {
            ...data,
            items: [
              ...previous,
              ...data.items.filter(
                (v) => !previous.some((item) => item.id === v.id),
              ),
            ],
          };
        });
    } catch (e) {
      if (!controller.signal.aborted) setError(errorMessage(e));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    setResults(null);
    setError("");
    setLoading(false);
    if (query) search(query);
    return () => active.current?.abort();
  }, [query]);
  return { results, loading, error, load: () => search(query, results?.next) };
}

export default function VideoLibrary({ guide }) {
  const library = useApi(libraryPath);
  const { state } = useLocation();
  const [params, navigate] = useSearchParams();
  const [saveError, setSaveError] = useState("");
  const writes = useRef(Promise.resolve());
  const view = Object.hasOwn(views, params.get("view"))
    ? params.get("view")
    : "discover";
  const query = Object.fromEntries(
    ["q", "language", "level"]
      .filter((k) => params.get(k))
      .map((k) => [k, params.get(k)]),
  );
  const key =
    view === "discover" && query.q ? new URLSearchParams(query).toString() : "";
  const { results, loading, error, load } = useResults(key);
  const watch = params.get("watch");
  const { picks = [], lessons = [] } = library.data || {};
  const saved = new Map(lessons.map((v) => [v.id, v]));
  const history = lessons
    .filter((v) => v.watchedAt)
    .sort((a, b) => b.watchedAt.localeCompare(a.watchedAt));
  const current = [
    ...(results?.items || []),
    ...picks,
    ...lessons,
    ...(state?.lesson ? [state.lesson] : []),
  ].find((v) => v.id === watch);
  const topics = [
    ...new Set([
      ...(guide.plan?.roadmaps || []).map((r) => r.title),
      "Digital Electronics",
      "Data structures",
      "Python",
      "Machine learning",
    ]),
  ].slice(0, 6);
  const { setData } = library;
  const update = useCallback(
    ({ id, title, channel }, changes) => {
      writes.current = writes.current
        .then(async () => {
          const {
            data: { lesson },
          } = await api.put(libraryPath, { id, title, channel, ...changes });
          setData((old) => ({
            ...old,
            lessons: [lesson, ...old.lessons.filter((v) => v.id !== id)].filter(
              (v) => v.saved || v.watchedAt,
            ),
          }));
          setSaveError("");
        })
        .catch((e) => setSaveError(errorMessage(e)));
    },
    [setData],
  );
  function grid(title, items, empty) {
    if (!items.length && !empty) return null;
    return (
      <section className="video-section">
        <h2>{title}</h2>
        {!items.length ? (
          <p>{empty}</p>
        ) : (
          <div className="video-grid">
            {items.map((item) => {
              const v = { ...item, ...saved.get(item.id) };
              const to = new URLSearchParams(params);
              to.set("watch", v.id);
              const info = [
                v.channel,
                v.views &&
                  new Intl.NumberFormat("en", { notation: "compact" }).format(
                    Number(v.views),
                  ) + " views",
                v.published && new Date(v.published).toLocaleDateString(),
              ].filter(Boolean);
              return (
                <article key={v.id} className="video-card">
                  <Link
                    to={"?" + to}
                    state={{
                      lesson: { id: v.id, title: v.title, channel: v.channel },
                    }}
                    className="video-open"
                  >
                    <div className="video-cover">
                      <img
                        alt=""
                        loading="lazy"
                        src={
                          "https://i.ytimg.com/vi/" + v.id + "/hqdefault.jpg"
                        }
                      />
                      <span>
                        {v.completed ? (
                          <>
                            <Check size={14} /> Completed
                          </>
                        ) : v.position ? (
                          "Resume " + timestamp(v.position)
                        ) : (
                          duration(v.duration) || "YouTube"
                        )}
                      </span>
                    </div>
                    <h3>{v.title}</h3>
                  </Link>
                  <button
                    className="video-bookmark"
                    aria-label={(v.saved ? "Unsave " : "Save ") + v.title}
                    aria-pressed={Boolean(v.saved)}
                    onClick={() => update(v, { saved: !v.saved })}
                  >
                    <Bookmark
                      size={18}
                      fill={v.saved ? "currentColor" : "none"}
                    />
                  </button>
                  <small>{info.join(" · ")}</small>
                  {view === "history" && (
                    <div className="video-actions">
                      <small>{new Date(v.watchedAt).toLocaleString()}</small>
                      <button onClick={() => update(v, { forget: true })}>
                        Remove from history
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  }
  const validWatch = /^[\w-]{11}$/.test(watch || "");
  const back = new URLSearchParams(params);
  back.delete("watch");
  return (
    <DataState resource={library}>
      <div className="video-hub">
        <ErrorBox message={saveError} />
        {validWatch ? (
          <Lesson
            today={guide.plan?.timezoneDate}
            key={watch}
            video={{
              ...(current || {
                id: watch,
                title: "YouTube lesson",
                channel: "YouTube",
              }),
              ...saved.get(watch),
            }}
            update={update}
            back={"?" + back}
          />
        ) : (
          <>
            <nav className="video-views" aria-label="Video collections">
              {Object.entries(views).map(([id, name], i) => {
                const Icon = [PlayCircle, Bookmark, History][i];
                return (
                  <button
                    key={id}
                    aria-pressed={view === id}
                    onClick={() => navigate({ view: id })}
                  >
                    <Icon size={17} />
                    {name}
                  </button>
                );
              })}
            </nav>
            {view === "saved" ? (
              grid(
                "Saved lessons",
                lessons.filter((v) => v.saved),
                "Use the bookmark on a video to keep it here.",
              )
            ) : view === "history" ? (
              grid(
                "Watch history",
                history,
                "Videos appear here when you play them in the library.",
              )
            ) : (
              <>
                <SearchBar
                  key={key}
                  query={query}
                  onSearch={(value) =>
                    new URLSearchParams(value).toString() === key
                      ? !loading && !results && load()
                      : navigate(value)
                  }
                  topics={topics}
                />
                {key && (
                  <div className="video-actions">
                    <button onClick={() => navigate({})}>
                      <X size={15} /> Clear search
                    </button>
                    {results && (
                      <small>
                        Shared YouTube searches today · {results.searchesToday}
                        /100
                      </small>
                    )}
                  </div>
                )}
                <ErrorBox message={error} onRetry={load} />
                {results &&
                  grid(
                    "YouTube results for “" + query.q + "”",
                    results.items,
                    "No embeddable lessons found. Try fewer words or a different language.",
                  )}
                {loading ? (
                  <p role="status">Searching YouTube…</p>
                ) : (
                  results?.next &&
                  !error && (
                    <Button variant="secondary" onClick={load}>
                      Load more videos
                    </Button>
                  )
                )}
                {(!key || (error && !results)) && (
                  <>
                    {grid(
                      "Continue watching",
                      history
                        .filter((v) => !v.completed && v.position)
                        .slice(0, 4),
                    )}
                    {grid(
                      "From your roadmap",
                      picks.filter((v) => v.recommended),
                    )}
                    {grid(
                      "Explore other subjects",
                      picks.filter((v) => !v.recommended),
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </DataState>
  );
}
