import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  CalendarDays,
  CheckCircle,
  ExternalLink,
} from "lucide-react";
import { Button } from "../components/ui";
import { api } from "../lib/api";
import { Answer, ask, External, localDay, useAction } from "./common";

let youtube;
function playerAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtube)
    youtube = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = () => {
        youtube = null;
        script.remove();
        reject(new Error("Player controls unavailable"));
      };
      document.head.append(script);
    });
  return youtube;
}

function Player({ video, update, onMinutes }) {
  const host = useRef(null);
  const [warning, setWarning] = useState("");
  // Resume once, without reloading the frame on progress or bookmark updates.
  const [initial] = useState(video);
  useEffect(() => {
    const frame = document.createElement("iframe");
    const start = initial.completed ? 0 : initial.position || 0;
    const params = new URLSearchParams({
      enablejsapi: 1,
      origin: location.origin,
      playsinline: 1,
      start,
    });
    frame.src =
      "https://www.youtube-nocookie.com/embed/" + initial.id + "?" + params;
    frame.title = initial.title;
    frame.allow = "encrypted-media; picture-in-picture; fullscreen";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    host.current.replaceChildren(frame);
    let player,
      disposed = false,
      playing = false,
      timer,
      since,
      total = 0;
    function checkpoint(ended = false) {
      if (!playing && !ended) return;
      if (playing) {
        const now = performance.now();
        total += now - since;
        since = now;
        onMinutes(Math.min(480, Math.floor(total / 60000)));
      }
      const position = Math.floor(player?.getCurrentTime?.());
      if (ended || Number.isFinite(position))
        update(
          initial,
          ended
            ? { position: 0, completed: true }
            : { position: Math.max(0, Math.min(604800, position)) },
        );
    }
    function stop(ended) {
      clearInterval(timer);
      checkpoint(ended);
      playing = false;
    }
    playerAPI()
      .then((YT) => {
        if (disposed) return;
        player = new YT.Player(frame, {
          events: {
            onStateChange: ({ data }) => {
              if (disposed) return;
              if (data === YT.PlayerState.PLAYING) {
                if (playing) return;
                playing = true;
                since = performance.now();
                checkpoint();
                timer = setInterval(checkpoint, 20000);
              } else stop(data === YT.PlayerState.ENDED);
            },
            onError: () => {
              stop(false);
              setWarning(
                "Playback is unavailable here. Open the lesson on YouTube.",
              );
            },
          },
        });
      })
      .catch(() => {
        if (!disposed)
          setWarning(
            "Automatic progress tracking is unavailable. You can still log minutes manually.",
          );
      });
    const flush = () => checkpoint();
    window.addEventListener("pagehide", flush);
    return () => {
      disposed = true;
      window.removeEventListener("pagehide", flush);
      stop(false);
      player?.destroy?.();
      frame.remove();
    };
  }, [initial, update, onMinutes]);
  return (
    <>
      <div className="lesson-player" ref={host} />
      {warning && <p role="status">{warning}</p>}
    </>
  );
}

function Quiz({ questions, score, onScore }) {
  const [choices, setChoices] = useState({});
  const done = score != null;
  return (
    <form
      className="lesson-tools"
      onSubmit={(e) => {
        e.preventDefault();
        onScore(questions.filter((q, i) => choices[i] === q.answer).length);
      }}
    >
      {done && (
        <strong role="status">
          Score · {score} / {questions.length}
        </strong>
      )}
      {questions.map((q, i) => (
        <fieldset key={i}>
          <legend>
            {i + 1}. {q.question}
          </legend>
          {q.options.map((option, j) => (
            <label className="lesson-choice" key={j}>
              <input
                type="radio"
                name={"choice" + i}
                required
                checked={choices[i] === j}
                disabled={done}
                onChange={() => setChoices({ ...choices, [i]: j })}
              />
              {option}
            </label>
          ))}
          {done && (
            <p>
              <strong>
                {choices[i] === q.answer
                  ? "Correct"
                  : "Answer · " + q.options[q.answer]}
              </strong>{" "}
              {q.explanation}
            </p>
          )}
        </fieldset>
      ))}
      {done ? (
        <Button
          key="retry"
          type="button"
          variant="secondary"
          onClick={() => {
            setChoices({});
            onScore(null);
          }}
        >
          Try again
        </Button>
      ) : (
        <Button>Check answers</Button>
      )}
    </form>
  );
}

export default function Lesson({ video, update, back, today }) {
  const [tab, setTab] = useState("Summary");
  const [summary, setSummary] = useState(null),
    [captions, setCaptions] = useState("");
  const [question, setQuestion] = useState(""),
    [chat, setChat] = useState([]);
  const [quiz, setQuiz] = useState(null),
    [score, setScore] = useState(null);
  const [elapsed, setElapsed] = useState(0),
    [minutes, setMinutes] = useState(null),
    [logged, setLogged] = useState(0);
  const action = useAction();
  const url = "https://www.youtube.com/watch?v=" + video.id;
  const planner =
    "/mentor?" +
    new URLSearchParams({
      tab: "syllabus",
      video: video.id,
      lesson: video.title,
    });
  async function summarize() {
    const reply = await ask({ mode: "video", url, text: captions.trim() });
    setSummary(reply);
    setQuiz(null);
    setScore(null);
    return reply;
  }
  async function send(e) {
    e.preventDefault();
    action.run(async () => {
      const reply = await ask({
        mode: "mentor",
        style: "Auto",
        text: question.trim(),
        threadId: chat.at(-1)?.threadId,
        notes: (
          "Lesson: " +
          video.title +
          "\n" +
          (summary?.answer ||
            "Only the title is available. Do not claim to have seen the video.")
        ).slice(0, 12000),
      });
      setChat([...chat, { question, ...reply }]);
      setQuestion("");
    });
  }
  function log(e) {
    e.preventDefault();
    action.run(async () => {
      const amount = Number(minutes ?? elapsed);
      await api.post("/analytics/study-log", {
        date: today || localDay(),
        minutes: amount,
        subject: video.title.slice(0, 120),
        note: url + (score != null ? " · Quiz " + score + "/3" : ""),
      });
      setLogged(amount);
    });
  }
  return (
    <>
      <Link className="guide-link" to={back}>
        <ArrowLeft size={17} /> Back to videos
      </Link>
      <div className="lesson-layout">
        <section className="lesson-main">
          <Player video={video} update={update} onMinutes={setElapsed} />
          <h2>{video.title}</h2>
          <div className="video-actions">
            <strong>{video.channel}</strong>
            <External href={url}>
              Watch on YouTube <ExternalLink size={15} />
            </External>
          </div>
          <div className="video-actions">
            <button
              aria-pressed={!!video.saved}
              onClick={() => update(video, { saved: !video.saved })}
            >
              <Bookmark size={16} />
              {video.saved ? "Saved" : "Save lesson"}
            </button>
            <button
              aria-pressed={!!video.completed}
              onClick={() => update(video, { completed: !video.completed })}
            >
              <CheckCircle size={16} />
              {video.completed ? "Completed" : "Mark complete"}
            </button>
            <Link to={planner}>
              <CalendarDays size={16} /> Plan study sessions
            </Link>
          </div>
          <small>
            Playback progress is saved in Watch history. Use Log time to add
            minutes to your calendar.
          </small>
        </section>
        <section className="lesson-panel">
          <nav className="video-views" aria-label="Lesson tools">
            {["Summary", "Ask mentor", "Quiz", "Log time"].map((name) => (
              <button
                key={name}
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          <div className="lesson-tools" hidden={tab !== "Summary"}>
            <h3>Lesson notes</h3>
            <p>
              Send the public video link or pasted captions to Gemini for key
              ideas and takeaways.
            </p>
            <details>
              <summary>Use a transcript instead</summary>
              <textarea
                aria-label="Video captions"
                placeholder="Paste at least 30 characters of captions"
                maxLength={24000}
                rows={5}
                value={captions}
                onChange={(e) => setCaptions(e.target.value)}
              />
            </details>
            <Button loading={action.busy} onClick={() => action.run(summarize)}>
              {summary ? "Refresh summary" : "Generate summary"}
            </Button>
            <Answer reply={summary} />
          </div>
          <div className="lesson-tools" hidden={tab !== "Ask mentor"}>
            <h3>Ask about this lesson</h3>
            <small>
              {summary
                ? "Your mentor will use the summary."
                : "Your mentor has the title only. Generate a summary for video-specific answers."}{" "}
              Questions and replies appear in{" "}
              <Link className="guide-link" to="/mentor">
                Study mentor history
              </Link>
            </small>
            {chat.map((turn, i) => (
              <div key={i}>
                <strong>{turn.question}</strong>
                <Answer reply={turn} />
              </div>
            ))}
            <form className="lesson-tools" onSubmit={send}>
              <textarea
                aria-label="Lesson question"
                required
                disabled={action.busy}
                placeholder="What would you like explained?"
                rows={3}
                maxLength={3000}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <Button disabled={!question.trim()} loading={action.busy}>
                Ask question
              </Button>
            </form>
          </div>
          <div className="lesson-tools" hidden={tab !== "Quiz"}>
            <h3>Check your understanding</h3>
            {!quiz ? (
              <>
                <p>
                  {summary
                    ? "Use these notes to generate three practice questions."
                    : "Gemini will first summarize this video, then create three practice questions from the notes."}
                </p>
                <Button
                  loading={action.busy}
                  onClick={() =>
                    action.run(async () => {
                      const notes = summary || (await summarize());
                      const response = await ask({
                        mode: "quiz",
                        text: notes.answer,
                      });
                      setQuiz(response.questions);
                    })
                  }
                >
                  Create quiz
                </Button>
              </>
            ) : (
              <Quiz questions={quiz} score={score} onScore={setScore} />
            )}
          </div>
          <div className="lesson-tools" hidden={tab !== "Log time"}>
            <h3>Study activity</h3>
            {logged ? (
              <p role="status">
                {logged} minutes added to your study calendar.
                <Link className="guide-link" to="/tasks">
                  View study activity
                </Link>
              </p>
            ) : (
              <form className="lesson-tools" onSubmit={log}>
                <p>
                  Played for {elapsed} full minutes this session. Include time
                  spent reviewing or taking the quiz. Skip any minutes already
                  logged through tasks.
                </p>
                <label>
                  Study minutes
                  <input
                    type="number"
                    required
                    min={1}
                    max={480}
                    value={minutes ?? (elapsed || "")}
                    onChange={(e) => setMinutes(e.target.value)}
                  />
                </label>
                {score != null && <small>Quiz result · {score}/3</small>}
                <Button loading={action.busy}>Add to calendar</Button>
              </form>
            )}
          </div>
          {action.feedback}
        </section>
      </div>
    </>
  );
}
