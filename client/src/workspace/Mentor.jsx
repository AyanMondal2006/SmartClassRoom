import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Mic, Send, Video } from "lucide-react";
import { Button, DataState, PageHeader, Panel } from "../components/ui";
import { api, useApi } from "../lib/api";
import { readImage } from "../lib/image";
import { readResume } from "./resume";
import { useAction, Answer, entries, ask, useTabs, External } from "./common";
import { channelFor, channelLink } from "./resources";
function VideoSummary() {
  const [url, setUrl] = useState(""),
    [text, setText] = useState(""),
    [reply, setReply] = useState(null),
    action = useAction();
  return (
    <Panel
      title="Summarize a video"
      subtitle="Use a public YouTube link with Gemini, or paste captions from any video."
    >
      <form
        className="tool-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () =>
            setReply(await ask({ mode: "video", url, text })),
          );
        }}
      >
        <label>
          Video link
          <input
            type="url"
            required
            value={url}
            placeholder="https://"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <label>
          Transcript or captions
          <textarea
            rows={5}
            maxLength={24000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <Button icon={Video} loading={action.busy}>
          Summarize video
        </Button>
        {action.feedback}
      </form>
      <Answer reply={reply} />
    </Panel>
  );
}
function Chat({ mode, profile }) {
  const history = useApi(entries(mode)),
    action = useAction(),
    recorder = useRef(null),
    [listening, setListening] = useState(false),
    [speechError, setSpeechError] = useState(""),
    [text, setText] = useState(""),
    [notes, setNotes] = useState("");
  const coach = mode === "coach",
    Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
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
  return (
    <DataState resource={history}>
      <Panel
        title={coach ? "Conversation practice" : "Study conversation"}
        subtitle={
          coach
            ? "Practise a conversation and review feedback on each message."
            : "Ask about a topic, add class notes or revisit your recent study sessions."
        }
      >
        <div className="chat-log" aria-live="polite">
          {items.map((i) => (
            <article key={i._id}>
              <strong>You</strong>
              <p className="prewrap">{i.data.question}</p>
              <Answer reply={i.data} />
              {coach && (
                <div className="coach-feedback">
                  <strong>Correction & feedback</strong>
                  <p>{i.data.feedback}</p>
                  <p>
                    <b>Revised sentence</b> · {i.data.improved}
                  </p>
                </div>
              )}
            </article>
          ))}
        </div>
        {!items.length && (
          <p className="practice-prompt">
            {coach
              ? "Tell me about " +
                (profile?.hobbies?.[0] || "a hobby you enjoy") +
                ". What got you interested in it?"
              : "What would you like to work through today?"}
          </p>
        )}
        <form
          className="tool-form"
          onSubmit={(e) => {
            e.preventDefault();
            action.run(async () => {
              await ask({
                mode,
                text: text.trim() + (notes ? "\n\nClass notes\n" + notes : ""),
              });
              setText("");
              setNotes("");
              history.reload();
            });
          }}
        >
          <label>
            {coach ? "Your reply" : "Your question"}
            <textarea
              required
              rows={3}
              maxLength={4000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {!coach && (
            <label>
              Attach notes (PDF, DOCX or TXT)
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                disabled={action.busy}
                onChange={(e) => {
                  const f = e.target.files[0];
                  e.target.value = "";
                  if (f)
                    action.run(async () =>
                      setNotes((await readResume(f)).slice(0, 12000)),
                    );
                }}
              />
              {notes && <small>{notes.length} characters attached</small>}
            </label>
          )}
          {coach && (
            <>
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
            </>
          )}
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
export function scheduleTopics(text, profile, today) {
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
  const day = new Date(today + "T12:00:00Z");
  const duration = Math.min(
    profile.sessionMinutes || 25,
    Math.max(1, Math.floor((profile.weeklyHours * 60) / profile.days.length)),
  );
  return topics.map((title) => {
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
  const [image, setImage] = useState(""),
    [text, setText] = useState(""),
    [plan, setPlan] = useState([]),
    [source, setSource] = useState(""),
    [saved, setSaved] = useState(false),
    action = useAction();
  return (
    <Panel
      title="Syllabus to timetable"
      subtitle="Review the extracted topics, then schedule them on your preferred study days."
    >
      <div className="tool-form">
        <label>
          Syllabus photo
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
                  setPlan([]);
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
                  setPlan([]);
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
            placeholder="One topic per line"
            onChange={(e) => {
              setText(e.target.value);
              setSaved(false);
              setPlan([]);
            }}
          />
        </label>
        {source && <small>{source}</small>}
        <Button
          variant="secondary"
          disabled={!text.trim() || action.busy}
          onClick={() =>
            action.run(async () => {
              setPlan(
                scheduleTopics(text, guide.profile, guide.plan.timezoneDate),
              );
              setSaved(false);
            })
          }
        >
          Preview timetable
        </Button>
        {action.feedback}
      </div>
      {plan.length > 0 && (
        <div className="guide-section">
          {plan.map((t) => (
            <div className="workspace-row" key={t.title}>
              <div>
                <strong>{t.title}</strong>
                <p>
                  {t.due} · {t.minutes} min
                </p>
              </div>
              <External href={channelLink(t.title)}>
                {channelFor(t.title)}
              </External>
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
                  await api.post("/workspace/syllabus", { topics: plan });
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
  const guide = useApi("/guidance"),
    [tab, nav] = useTabs({
      chat: "Conversation",
      syllabus: "Syllabus planner",
      video: "Video summary",
    });
  return (
    <div className="guide-page">
      <PageHeader
        eyebrow={coach ? "COMMUNICATION" : "STUDY TOOLS"}
        title={coach ? "English speaking coach" : "My study mentor"}
        description={
          coach
            ? "Build confidence one conversation at a time."
            : "Work through questions, plan your syllabus and revisit lessons."
        }
      />
      {!coach && nav}
      <DataState resource={guide}>
        {guide.data &&
          (coach || tab === "chat" ? (
            <Chat
              key={coach ? "coach" : "mentor"}
              mode={coach ? "coach" : "mentor"}
              profile={guide.data.profile}
            />
          ) : tab === "syllabus" ? (
            <Syllabus guide={guide.data} />
          ) : (
            <VideoSummary />
          ))}
      </DataState>
    </div>
  );
}
