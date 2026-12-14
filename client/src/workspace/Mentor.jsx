import { lazy, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Mic, Send, Video } from "lucide-react";
import { Button, DataState, PageHeader, Panel } from "../components/ui";
import { api, useApi } from "../lib/api";
import { readImage } from "../lib/image";

import {
  useAction,
  Answer,
  entries,
  ask,
  useTabs,
  External,
  localDay,
} from "./common";
import { channelFor, channelLink } from "./resources";
const Assistant = lazy(() => import("../pages/Assistant"));
function VideoSummary() {
  const [url, setUrl] = useState(""),
    [text, setText] = useState(""),
    [reply, setReply] = useState(null),
    action = useAction();
  return (
    <Panel
      title="Summarize a video"
      subtitle="Paste a public YouTube link to summarize its captions. You can also paste a transcript from any video."
    >
      <form
        className="tool-form"
        onSubmit={(e) => {
          e.preventDefault();
          setReply(null);
          action.run(async () =>
            setReply(await ask({ mode: "video", url, text })),
          );
        }}
      >
        <label>
          Video link
          <input
            type="url"
            disabled={action.busy}
            value={url}
            placeholder="https://"
            onChange={(e) => {
              setUrl(e.target.value.trim());
              setReply(null);
            }}
          />
        </label>
        <label>
          Transcript or captions (optional, used instead of the link)
          <textarea
            rows={4}
            disabled={action.busy}
            placeholder="If captions are unavailable, paste the transcript here."
            maxLength={24000}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setReply(null);
            }}
          />
        </label>
        <small>
          The AI provider receives the transcript or, with Gemini, the video
          link. Long transcripts are sampled.
        </small>
        <Button
          disabled={!url && !text.trim()}
          icon={Video}
          loading={action.busy}
        >
          {action.busy ? "Preparing summary…" : "Summarize video"}
        </Button>
        {action.feedback}
      </form>
      <Answer reply={reply} />
    </Panel>
  );
}
function CoachChat({ profile }) {
  const mode = "coach";
  const history = useApi(entries(mode)),
    action = useAction(),
    log = useRef(null),
    recorder = useRef(null),
    [listening, setListening] = useState(false),
    [speechError, setSpeechError] = useState(""),
    [text, setText] = useState("");
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  useEffect(
    () => () => {
      if (recorder.current) {
        recorder.current.onend = null;
        recorder.current.onerror = null;
        recorder.current.onresult = null;
        recorder.current.abort();
      }
    },
    [],
  );
  function dictate() {
    if (listening) {
      recorder.current?.stop();
      return;
    }
    try {
      const rec = new Recognition();
      recorder.current = rec;
      rec.lang = "en-US";
      rec.onresult = (e) =>
        setText((old) =>
          (old + " " + e.results[0][0].transcript).trim().slice(0, 4000),
        );
      rec.onerror = () =>
        setSpeechError(
          "Speech input is unavailable. Check microphone permission or type your reply.",
        );
      rec.onend = () => setListening(false);
      setSpeechError("");
      rec.start();
      setListening(true);
    } catch {
      setSpeechError("Microphone unavailable. Type your reply below.");
    }
  }
  const items = [...(history.data?.items || [])].reverse();
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [history.data, history.loading]);
  return (
    <DataState resource={history}>
      <Panel
        title="Conversation practice"
        subtitle="Practise a conversation and review feedback on each message."
      >
        <div ref={log} className="chat-log" aria-live="polite">
          {items.map((i) => (
            <article key={i._id}>
              <strong>You</strong>
              <p className="prewrap">{i.data.question}</p>
              <Answer reply={i.data} />
              <div className="coach-feedback">
                <strong>Correction & feedback</strong>
                <p>{i.data.feedback}</p>
                <p>
                  <b>Revised sentence</b> · {i.data.improved}
                </p>
              </div>
            </article>
          ))}
        </div>
        {!items.length && (
          <p className="practice-prompt">
            {"Tell me about " +
              (profile?.hobbies?.[0] || "a hobby you enjoy") +
              ". What got you interested in it?"}
          </p>
        )}
        <form
          className="tool-form"
          onSubmit={(e) => {
            e.preventDefault();
            action.run(async () => {
              if (!text.trim() || listening) return;
              await ask({ mode, text: text.trim() });
              setText("");
              history.reload();
            });
          }}
        >
          <label>
            Your reply
            <textarea
              required
              rows={3}
              maxLength={4000}
              disabled={action.busy}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  text.trim() &&
                  !listening
                ) {
                  e.preventDefault();
                  e.currentTarget.form.requestSubmit();
                }
              }}
              placeholder="Type your reply"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>

          <Button
            type="button"
            variant="secondary"
            icon={Mic}
            disabled={!Recognition || action.busy}
            onClick={dictate}
          >
            {listening ? "Stop listening" : "Dictate reply"}
          </Button>
          {!Recognition && (
            <small>
              This browser supports typed practice. Speech input requires
              browser speech recognition.
            </small>
          )}
          {speechError && <p role="alert">{speechError}</p>}
          <Button
            icon={Send}
            disabled={!text.trim() || listening}
            loading={action.busy}
          >
            Send message
          </Button>
          {action.feedback}
        </form>
      </Panel>
    </DataState>
  );
}
export function scheduleTopics(text, profile, today, rounds = 1) {
  const topics = [
    ...new Set(
      text
        .split(/[\n;,]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ];
  if (
    !topics.length ||
    topics.length > 60 ||
    topics.some((t) => t.length > 160)
  )
    throw new Error("Enter 1–60 topics, each up to 160 characters.");
  if (!profile.days?.some((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    throw new Error("Choose a study day.");
  const day = new Date(today + "T12:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !Number.isFinite(day.getTime()))
    throw new Error("Select a valid start date.");
  const duration = Math.min(
    profile.sessionMinutes || 25,
    Math.max(1, Math.floor((profile.weeklyHours * 60) / profile.days.length)),
  );
  const phases = ["Learn", "Practice", "Review from memory"];
  if (topics.length * rounds > 60)
    throw new Error(
      "Choose fewer subjects or a single pass for up to 60 sessions.",
    );
  const sessions =
    rounds === 1
      ? topics
      : phases
          .slice(0, rounds)
          .flatMap((phase) => topics.map((t) => phase + " · " + t));
  if (sessions.some((t) => t.length > 160))
    throw new Error("Shorten the subject names to fit the routine.");
  return sessions.map((title) => {
    while (!profile.days.includes(day.getUTCDay()))
      day.setUTCDate(day.getUTCDate() + 1);
    const due = day.toISOString().slice(0, 10);
    day.setUTCDate(day.getUTCDate() + 1);
    return {
      title,
      due,
      minutes: duration,
      status: "Pending",
      source: "Syllabus",
    };
  });
}
function Syllabus({ guide }) {
  const [params] = useSearchParams();
  const lessonId = params.get("video");
  const lesson = /^[\w-]{11}$/.test(lessonId || "")
    ? "/learning?watch=" + lessonId
    : "";
  const [image, setImage] = useState(""),
    [text, setText] = useState(() =>
      lesson
        ? (params.get("lesson") || "").replace(/[;,\n]/g, " ").slice(0, 135)
        : "",
    ),
    [days, setDays] = useState(guide.profile?.days || [1, 3, 5]),
    [start, setStart] = useState(guide.plan?.timezoneDate || localDay()),
    [minutes, setMinutes] = useState(guide.profile?.sessionMinutes || 25),
    [rounds, setRounds] = useState(3),
    [source, setSource] = useState(""),
    [saved, setSaved] = useState(false),
    action = useAction();
  let plan = [],
    problem = "";
  if (text.trim())
    try {
      plan = scheduleTopics(
        text,
        {
          days,
          weeklyHours: guide.profile?.weeklyHours || 5,
          sessionMinutes: minutes,
        },
        start,
        rounds,
      );
    } catch (e) {
      problem = e.message;
    }
  return (
    <Panel
      title="Build your study routine"
      subtitle="Paste subjects for an instant timetable. Each round rotates through all subjects on your study days."
    >
      <div className="tool-form">
        {lesson && (
          <Link className="guide-link" to={lesson}>
            Return to linked video
          </Link>
        )}
        <label>
          Syllabus photo (optional, requires a vision model)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={action.busy}
            onChange={(e) => {
              const file = e.target.files[0];
              if (file)
                action.run(async () => {
                  setImage(
                    await readImage(file, { square: false, size: 1500 }),
                  );

                  setSaved(false);
                });
            }}
          />
        </label>
        {image && (
          <div className="guide-row">
            <img
              className="syllabus-thumb"
              src={image}
              alt="Uploaded syllabus"
            />
            <Button
              variant="secondary"
              loading={action.busy}
              onClick={() =>
                action.run(async () => {
                  const r = await ask({ mode: "syllabus", image, text });
                  setSource(r.source);
                  setText(r.answer);

                  setSaved(false);
                })
              }
            >
              Read topics from image
            </Button>
          </div>
        )}
        <label>
          Subjects and topics
          <textarea
            rows={6}
            maxLength={9000}
            value={text}
            disabled={action.busy}
            placeholder="DSA, Operating systems, Calculus"
            onChange={(e) => {
              setText(e.target.value);
              setSource("");
              setSaved(false);
            }}
          />
        </label>
        {source && <small>{source}</small>}
        <Button
          variant="secondary"
          disabled={!text.trim()}
          loading={action.busy}
          onClick={() =>
            action.run(async () => {
              const r = await ask({ mode: "outline", text });
              setText(r.answer);
              setRounds(1);
              setSource("AI outline · edit the topics above before saving.");
              setSaved(false);
            })
          }
        >
          Break subjects into topics with AI
        </Button>
        <fieldset
          className="routine-options"
          disabled={action.busy}
          onChange={() => setSaved(false)}
        >
          <legend>Study days</legend>
          <div className="guide-actions">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
              <button
                key={day}
                type="button"
                aria-pressed={days.includes(i)}
                className={"btn small " + (days.includes(i) ? "" : "secondary")}
                onClick={() => {
                  setSaved(false);
                  setDays(
                    days.includes(i)
                      ? days.filter((d) => d !== i)
                      : [...days, i],
                  );
                }}
              >
                {day}
              </button>
            ))}
          </div>
          <div className="tool-filters">
            <label>
              Start date
              <input
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              Session length
              <select
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
              >
                {[...new Set([15, 25, 30, 45, 60, 90, minutes])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option value={n} key={n}>
                      {n} min
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Routine
              <select
                value={rounds}
                onChange={(e) => setRounds(Number(e.target.value))}
              >
                <option value={3}>Learn, practice, review</option>
                <option value={2}>Learn and practice</option>
                <option value={1}>One pass</option>
              </select>
            </label>
          </div>
          <small>
            One session per study day, capped at{" "}
            {guide.profile?.weeklyHours || 5} hours per week.
          </small>
        </fieldset>
        {problem && <p role="alert">{problem}</p>}
        {action.feedback}
      </div>
      {plan.length > 0 && (
        <div className="guide-section">
          <h3>
            {plan.length} sessions ·{" "}
            {plan.reduce((sum, t) => sum + t.minutes, 0)} min · ends{" "}
            {plan.at(-1).due}
          </h3>
          {plan.map((t) => (
            <div className="workspace-row" key={t.title}>
              <div>
                <strong>{t.title}</strong>
                <p>
                  {new Date(t.due + "T12:00:00Z").toLocaleDateString(
                    undefined,
                    {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    },
                  )}{" "}
                  · {t.minutes} min
                </p>
              </div>
              {lesson ? (
                <Link className="guide-link" to={lesson}>Watch lesson</Link>
              ) : (
                <External href={channelLink(t.title)}>
                  {channelFor(t.title)}
                </External>
              )}
            </div>
          ))}
          {saved ? (
            <Link className="guide-link" to="/tasks">
              View scheduled tasks
            </Link>
          ) : (
            <Button
              loading={action.busy}
              onClick={() =>
                action.run(async () => {
                  await api.post("/workspace/syllabus", {
                    topics: lesson
                      ? plan.map((t) => ({ ...t, source: lesson }))
                      : plan,
                  });
                  setSaved(true);
                })
              }
            >
              Add to my timetable
            </Button>
          )}
        </div>
      )}
    </Panel>
  );
}
export default function Mentor({ coach = false }) {
  const [tab, nav] = useTabs({
    chat: "Conversation",
    syllabus: "Syllabus planner",
    video: "Video summary",
  });
  const guide = useApi(coach || tab === "syllabus" ? "/guidance" : null);
  return (
    <div className="guide-page">
      {(coach || tab !== "chat") && (
        <PageHeader
          eyebrow={coach ? "COMMUNICATION" : "STUDY TOOLS"}
          title={coach ? "English speaking coach" : "My study mentor"}
          description={
            coach
              ? "Build confidence one conversation at a time."
              : "Work through questions, plan your syllabus and revisit lessons."
          }
        />
      )}
      {!coach && nav}
      {!coach && tab === "chat" ? (
        <Assistant mentor />
      ) : !coach && tab === "video" ? (
        <VideoSummary />
      ) : (
        <DataState resource={guide}>
          {guide.data &&
            (coach ? (
              <CoachChat profile={guide.data.profile} />
            ) : (
              <Syllabus guide={guide.data} />
            ))}
        </DataState>
      )}
    </div>
  );
}
