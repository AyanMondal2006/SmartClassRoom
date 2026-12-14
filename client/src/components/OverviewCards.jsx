import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  BookOpen,
  FileCheck2,
} from "lucide-react";
import { Panel, Empty } from "./ui";
import { time, date } from "../lib/format";
import { CourseCoverArt } from "./TechArtworks";

export function CourseShelf({ courses, assignments, guidance, student }) {
  const cards = courses.slice(0, 3).map((course) => {
    const work = assignments?.filter((a) => a.course?._id === course._id);
    const submitted = work?.filter((a) => a.mySubmission).length || 0;
    return {
      key: course._id,
      code: course.name,
      title: course.title,
      metric: student ? "Assignments submitted" : "Grade average",
      progress: student
        ? work?.length
          ? Math.round((100 * submitted) / work.length)
          : null
        : course.graded
          ? course.performance
          : null,
      url: "/materials?course=" + course._id,
      action: "Open materials",
    };
  });
  if (guidance)
    for (const track of guidance.plan.roadmaps.slice(0, 3 - cards.length)) {
      const done = track.milestones.filter(
        (m) => m.status === "completed",
      ).length;
      cards.push({
        key: track.id,
        code: "Learning track",
        title: track.title,
        metric: "Milestones passed",
        progress: Math.round((100 * done) / track.milestones.length),
        url: "/guidance?tab=roadmap",
        action: "Open roadmap",
      });
    }
  return (
    <section className="course-shelf">
      <header className="shelf-heading">
        <h2>{student ? "Continue learning" : "Your courses"}</h2>
        <Link to="/courses">
          All courses <ChevronRight size={15} />
        </Link>
      </header>
      {cards.length ? (
        <div className="shelf-grid">
          {cards.map((card, i) => (
            <article className="shelf-card" key={card.key}>
              <div className={"shelf-cover cover-" + i}>
                <CourseCoverArt variant={i} />
              </div>
              <div className="shelf-card-copy">
                <small>{card.code}</small>
                <h3>{card.title}</h3>
                {card.progress !== null ? (
                  <div className="shelf-progress">
                    <div>
                      <span>{card.metric}</span>
                      <b>{card.progress}%</b>
                    </div>
                    <progress
                      max="100"
                      value={card.progress}
                      aria-label={card.title + " " + card.metric}
                    />
                  </div>
                ) : (
                  <p className="shelf-empty">
                    {student ? "Course materials" : "Awaiting grades"}
                  </p>
                )}
                <Link
                  to={card.url}
                  aria-label={card.action + " for " + card.title}
                >
                  {card.action}
                  <ArrowUpRight size={14} />
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="Your course shelf is ready"
          description="Your classes will appear here when they are assigned."
        />
      )}
    </section>
  );
}

export function CompletionPanel({ stats }) {
  const total = stats.completionDenominator || 0,
    done = stats.submissions || 0,
    pct = total ? stats.completion : 0;
  return (
    <Panel
      className="completion-widget"
      title="Assignment progress"
      action={
        <Link
          className="widget-action"
          aria-label="Open assignments"
          to="/assignments"
        >
          <ArrowUpRight size={17} />
        </Link>
      }
    >
      <div className="completion-gauge">
        <svg viewBox="0 0 220 120" aria-hidden="true">
          <path
            d="M 17 105 A 93 93 0 0 1 203 105"
            fill="none"
            stroke="var(--track)"
            strokeWidth="16"
            strokeLinecap="round"
          />
          {pct > 0 && (
            <path
              d="M 17 105 A 93 93 0 0 1 203 105"
              fill="none"
              stroke="var(--mint)"
              strokeWidth="16"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray={pct + " 100"}
            />
          )}
        </svg>
        <div>
          <strong>{total ? pct + "%" : "—"}</strong>
          <small>{total ? "submitted" : "No assignments yet"}</small>
        </div>
      </div>
      <div className="completion-key">
        <span>
          <i />
          {done} submitted
        </span>
        <span>
          <i />
          {Math.max(0, total - done)} remaining
        </span>
      </div>
    </Panel>
  );
}

function dateKey(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
const weekdays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
export function EventCalendar({ today, slots, assignments, plan, timezone }) {
  const [selected, setSelected] = useState(today);
  const current = new Date(selected + "T12:00:00"),
    year = current.getFullYear(),
    month = current.getMonth();
  const first = new Date(year, month, 1),
    count = new Date(year, month + 1, 0).getDate();
  const calendarDate = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: timezone,
  });
  const due = assignments.map((a) => {
    const parts = Object.fromEntries(
      calendarDate
        .formatToParts(new Date(a.dueAt))
        .map((p) => [p.type, p.value]),
    );
    return { ...a, day: [parts.year, parts.month, parts.day].join("-") };
  });
  function items(key) {
    const dow = new Date(key + "T12:00:00").getDay();
    return [
      ...slots
        .filter((s) => s.day === dow && s.validFrom <= key && key <= s.validTo)
        .sort((a, b) => a.startMinute - b.startMinute)
        .map((s) => ({
          id: s._id,
          title: s.course.title,
          detail: time(s.startMinute) + " · " + s.classroom.name,
          to: "/timetable",
          Icon: CalendarDays,
        })),
      ...due
        .filter((a) => a.day === key)
        .map((a) => ({
          id: a._id,
          title: a.title,
          detail: "Assignment due",
          to: "/assignments?open=" + a._id,
          Icon: FileCheck2,
        })),
      ...(plan?.week.find((d) => d.date === key)?.blocks || []).map((b, i) => ({
        id: "study" + i,
        title: b.title,
        detail: b.minutes + " min · Study plan",
        to: "/guidance",
        Icon: BookOpen,
      })),
    ];
  }
  const events = items(selected);
  const monthName = current.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
  const changeMonth = (delta) =>
    setSelected(dateKey(new Date(year, month + delta, 1, 12)));
  return (
    <Panel
      title="Event calendar"
      className="event-widget"
      action={
        <Link
          to="/timetable"
          className="widget-action"
          aria-label="View full timetable"
        >
          <ArrowUpRight size={17} />
        </Link>
      }
    >
      <div className="month-switch">
        <button onClick={() => changeMonth(-1)} aria-label="Previous month">
          <ChevronLeft size={16} />
        </button>
        <strong aria-live="polite">{monthName}</strong>
        <button onClick={() => changeMonth(1)} aria-label="Next month">
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="month-grid">
        {weekdays.map((d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from({ length: first.getDay() }, (_, i) => (
          <span key={"pad" + i} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const key = dateKey(new Date(year, month, i + 1, 12)),
            n = items(key).length;
          return (
            <button
              key={key}
              className={key === today ? "is-today" : ""}
              aria-label={
                date(key, { year: "numeric" }) + " · " + n + " scheduled items"
              }
              aria-current={key === today ? "date" : undefined}
              aria-pressed={selected === key}
              onClick={() => setSelected(key)}
            >
              {i + 1}
              {n > 0 && <i />}
            </button>
          );
        })}
      </div>
      <div className="agenda">
        <div className="agenda-title">
          <strong>
            {selected === today
              ? "Today’s schedule"
              : date(selected, { weekday: "short" })}
          </strong>
          {selected !== today && (
            <button onClick={() => setSelected(today)}>Today</button>
          )}
        </div>
        {events.length ? (
          events.map((e) => (
            <Link to={e.to} key={e.id}>
              <e.Icon size={15} />
              <div>
                <strong>{e.title}</strong>
                <small>{e.detail}</small>
              </div>
            </Link>
          ))
        ) : (
          <p>No scheduled items for this day.</p>
        )}
      </div>
    </Panel>
  );
}
