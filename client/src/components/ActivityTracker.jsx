import { useMemo, useState } from "react";
import {
  CalendarCheck2,
  Clock,
  Flame,
  Plus,
  Sparkles,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import { api, errorMessage, useApi } from "../lib/api";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import { Badge, Button, DataState, ErrorBox, Modal, Panel } from "./ui";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatMinutes(total) {
  const mins = Math.max(0, Math.round(total || 0));
  if (!mins) return "0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function formatReadableDate(iso) {
  if (!iso) return "";
  const dt = new Date(iso + "T12:00:00Z");
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function buildCalendarMatrix(year) {
  const jan1 = new Date(Date.UTC(year, 0, 1, 12));
  const dec31 = new Date(Date.UTC(year, 11, 31, 12));
  const start = new Date(jan1);
  start.setUTCDate(start.getUTCDate() - jan1.getUTCDay());
  const end = new Date(dec31);
  end.setUTCDate(end.getUTCDate() + (6 - dec31.getUTCDay()));

  const weeks = [];
  const monthLabels = [];
  let cursor = new Date(start);
  let lastMonth = -1;

  while (cursor <= end) {
    const col = [];
    for (let dow = 0; dow < 7; dow++) {
      const iso = cursor.toISOString().slice(0, 10);
      const inYear = cursor.getUTCFullYear() === year;
      if (inYear && cursor.getUTCDate() <= 7 && cursor.getUTCMonth() !== lastMonth && dow === 0) {
        lastMonth = cursor.getUTCMonth();
        monthLabels.push({ weekIdx: weeks.length, label: MONTHS[lastMonth] });
      } else if (inYear && cursor.getUTCDate() === 1 && cursor.getUTCMonth() !== lastMonth) {
        lastMonth = cursor.getUTCMonth();
        monthLabels.push({ weekIdx: weeks.length, label: MONTHS[lastMonth] });
      }
      col.push({ iso, inYear });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(col);
  }
  return { weeks, monthLabels };
}

export function studyHeatLevel(minutes, attendance, view, checkpoints = 0) {
  if (view === "attendance") {
    const st = attendance?.status;
    if (!st) return "att-none";
    if (st === "present") return "att-present";
    if (st === "late" || st === "mixed") return "att-mixed";
    if (st === "absent") return "att-absent";
    if (st === "excused") return "att-excused";
    return "att-none";
  }

  let effective = minutes || (checkpoints ? 1 : 0);
  if (view === "all" && effective === 0 && (attendance?.present > 0 || attendance?.late > 0)) {
    effective = 15;
  }
  if (effective <= 0) return "lvl-0";
  if (effective < 30) return "lvl-1";
  if (effective < 60) return "lvl-2";
  if (effective < 120) return "lvl-3";
  return "lvl-4";
}

function StudyLogModal({ defaultDate, maxDate, onClose, onSaved }) {
  const { toast } = useUI();
  const [date, setDate] = useState(defaultDate || maxDate);
  const [subject, setSubject] = useState("");
  const [minutes, setMinutes] = useState(45);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/analytics/study-log", {
        date,
        minutes: Number(minutes),
        subject,
        note,
      });
      toast("Study session logged to your activity graph.");
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Log study session" onClose={onClose}>
      <form className="form-fields" onSubmit={submit}>
        <label className="field">
          <span>Subject or topic</span>
          <input
            required
            maxLength={120}
            placeholder="e.g., Data Structures · Graph BFS & DFS"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </label>
        <div className="guide-two">
          <label className="field">
            <span>Date</span>
            <input
              type="date"
              required
              max={maxDate}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Minutes studied</span>
            <input
              type="number"
              required
              min={1}
              max={480}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
        </div>
        <div className="preset-pills" role="group" aria-label="Quick duration presets">
          {[25, 45, 60, 90, 120].map((m) => (
            <button
              key={m}
              type="button"
              className={Number(minutes) === m ? "active" : ""}
              onClick={() => setMinutes(m)}
            >
              {formatMinutes(m)}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Session note (optional)</span>
          <textarea
            rows={2}
            maxLength={300}
            placeholder="What did you build, solve, or review?"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <ErrorBox message={error} />
        <div className="modal-footer" style={{ padding: "12px 0 0", borderTop: 0 }}>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} icon={Plus}>
            Save to tracker
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function ActivityTracker({
  defaultView = "all",
  compact = false,
  previewData = null,
  onLogSaved,
}) {
  const auth = useAuth();
  const user = auth?.user;
  const { toast } = useUI();
  const [year, setYear] = useState(
    () => previewData?.year || new Date().getFullYear(),
  );
  const [view, setView] = useState(defaultView);
  const [selectedDay, setSelectedDay] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [logModalDate, setLogModalDate] = useState(null);

  const resource = useApi(previewData ? null : `/analytics/activity?year=${year}`);
  const data = previewData?.byYear
    ? previewData.byYear[year] || previewData
    : previewData || resource.data;
  const student = (data?.role || user?.role) === "student";
  const activeYear = data?.year || year;
  const { weeks, monthLabels } = useMemo(
    () => buildCalendarMatrix(activeYear),
    [activeYear],
  );

  const days = data?.days || {};
  const summary = data?.summary || {};
  const inspectIso = hovered || selectedDay || data?.today;
  const inspectInfo = inspectIso ? days[inspectIso] : null;
  const isInstructor = !student && !previewData;

  async function removeLog(id) {
    try {
      await api.delete(`/analytics/study-log/${id}`);
      toast("Study entry removed.");
      resource.reload();
      onLogSaved?.();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  const headline = isInstructor
    ? `${summary.totalContributions || 0} teaching sessions & actions in ${activeYear}`
    : `${formatMinutes(summary.totalStudyMinutes)} studied · ${
        summary.totalAttendanceRecords
          ? `${summary.attendanceRate}% attendance`
          : "No classes recorded yet"
      } in ${activeYear}`;

  const body = (
    <div className={"activity-tracker" + (compact ? " compact-tracker" : "")}>
      <div className="tracker-topbar">
        <div className="tracker-headline">
          <strong>{headline}</strong>
          <small>
            {isInstructor
              ? `${summary.activeStudyDays || 0} active days · ${summary.presentCount || 0} sessions held`
              : `${summary.activeStudyDays || 0} study days · ${summary.presentCount || 0} present · ${summary.absentCount || 0} absent`}
          </small>
        </div>
        <div className="tracker-controls">
          <div className="tracker-modes" role="tablist" aria-label="Activity view">
            {[
              ["all", "All activity"],
              ["study", isInstructor ? "Teaching" : "Study time"],
              ["attendance", isInstructor ? "Sessions" : "Attendance"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                className={view === id ? "active" : ""}
                onClick={() => setView(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {!previewData && student && (
            <Button
              variant="secondary"
              className="small"
              icon={Plus}
              onClick={() => setLogModalDate(selectedDay && selectedDay <= data?.today ? selectedDay : data?.today)}
            >
              Log study
            </Button>
          )}
        </div>
      </div>

      {!compact && (
        <div className="tracker-kpi-strip">
          <div className="tracker-kpi">
            <Clock size={16} />
            <div>
              <b>{formatMinutes(summary.totalStudyMinutes)}</b>
              <span>{isInstructor ? "Teaching time" : "Total study"}</span>
            </div>
          </div>
          <div className="tracker-kpi">
            <CalendarCheck2 size={16} />
            <div>
              <b>
                {summary.totalAttendanceRecords
                  ? `${summary.presentCount + (summary.lateCount || 0)}/${summary.totalAttendanceRecords}`
                  : "—"}
              </b>
              <span>{isInstructor ? "Sessions conducted" : "Classes attended"}</span>
            </div>
          </div>
          <div className="tracker-kpi">
            <Flame size={16} />
            <div>
              <b>{summary.currentStreak || 0}d</b>
              <span>Current streak</span>
            </div>
          </div>
          <div className="tracker-kpi">
            <Sparkles size={16} />
            <div>
              <b>{summary.longestStreak || 0}d</b>
              <span>Longest streak</span>
            </div>
          </div>
        </div>
      )}

      <div className="tracker-body">
        <div className="tracker-grid-wrap">
          <div className="tracker-scroll">
            <div className="tracker-months" style={{ gridTemplateColumns: `28px repeat(${weeks.length}, 1fr)` }}>
              <span />
              {weeks.map((_, idx) => {
                const m = monthLabels.find((x) => x.weekIdx === idx);
                return (
                  <span key={idx} className="tracker-month-label">
                    {m ? m.label : ""}
                  </span>
                );
              })}
            </div>
            <div className="tracker-matrix-row">
              <div className="tracker-weekdays" aria-hidden="true">
                <span />
                <span>Mon</span>
                <span />
                <span>Wed</span>
                <span />
                <span>Fri</span>
                <span />
              </div>
              <div
                className="tracker-weeks"
                style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(11px, 1fr))` }}
                role="grid"
                aria-label={`${activeYear} study and attendance grid`}
              >
                {weeks.map((col, wIdx) => (
                  <div className="tracker-week" key={wIdx}>
                    {col.map((cell) => {
                      if (!cell.inYear)
                        return <span key={cell.iso} className="tracker-cell pad" aria-hidden="true" />;
                      const info = days[cell.iso];
                      const level = studyHeatLevel(
                        info?.studyMinutes,
                        info?.attendance,
                        view,
                        info?.checkpoints,
                      );
                      const attStatus = info?.attendance?.status;
                      const isSelected = selectedDay === cell.iso;
                      const isToday = data?.today === cell.iso;
                      const label = `${formatReadableDate(cell.iso)}: ${formatMinutes(
                        info?.studyMinutes || 0,
                      )} studied${
                        attStatus ? `, attendance ${attStatus}` : ""
                      }`;

                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          aria-label={label}
                          aria-pressed={isSelected}
                          className={`tracker-cell ${level}${isSelected ? " selected" : ""}${
                            isToday ? " is-today" : ""
                          }`}
                          onMouseEnter={() => setHovered(cell.iso)}
                          onMouseLeave={() => setHovered(null)}
                          onFocus={() => setHovered(cell.iso)}
                          onClick={() =>
                            setSelectedDay((old) => (old === cell.iso ? null : cell.iso))
                          }
                        >
                          {view !== "attendance" && attStatus && (
                            <i className={`att-pip ${attStatus}`} aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="tracker-legend-row">
            <span className="tracker-hover-readout">
              {inspectIso ? (
                <>
                  <strong>{formatReadableDate(inspectIso)}</strong>
                  <span>
                    {inspectInfo?.studyMinutes
                      ? ` · ${formatMinutes(inspectInfo.studyMinutes)} studied`
                      : " · 0m studied"}
                    {inspectInfo?.attendance?.total
                      ? ` · ${inspectInfo.attendance.present + inspectInfo.attendance.late}/${inspectInfo.attendance.total} ${
                          isInstructor ? "sessions" : "present"
                        }`
                      : ""}
                  </span>
                </>
              ) : (
                "Hover or click any day to inspect study hours and attendance."
              )}
            </span>

            {view === "attendance" ? (
              <div className="tracker-scale" aria-label="Attendance color key">
                <span className="scale-key">
                  <i className="tracker-cell att-present" /> Present
                </span>
                <span className="scale-key">
                  <i className="tracker-cell att-mixed" /> Late / Mixed
                </span>
                <span className="scale-key">
                  <i className="tracker-cell att-absent" /> Absent
                </span>
                <span className="scale-key">
                  <i className="tracker-cell att-excused" /> Excused
                </span>
              </div>
            ) : (
              <div className="tracker-scale" aria-label="Study activity scale">
                <span>Less</span>
                {["lvl-0", "lvl-1", "lvl-2", "lvl-3", "lvl-4"].map((lvl) => (
                  <i key={lvl} className={`tracker-cell ${lvl}`} />
                ))}
                <span>More</span>
                <span>1–29 · 30–59 · 60–119 · 120+ min</span>
                {view === "all" && (
                  <span className="pip-legend">
                    <b className="att-pip present" /> Present
                    <b className="att-pip absent" /> Absent
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {(data?.years?.length || 0) > 0 && (
          <div className="tracker-years" aria-label="Filter activity by year">
            {(data?.years || [activeYear]).map((y) => (
              <button
                key={y}
                type="button"
                className={y === activeYear ? "active" : ""}
                onClick={() => {
                  setYear(y);
                  setSelectedDay(null);
                }}
              >
                {y}
              </button>
            ))}
          </div>
        )}
      </div>

      {selectedDay && (
        <div className="tracker-day-detail">
          <div className="tracker-detail-head">
            <div>
              <small>DAY ACTIVITY BREAKDOWN</small>
              <h3>{formatReadableDate(selectedDay)}</h3>
            </div>
            <div className="tracker-detail-actions">
              {!previewData && student && selectedDay <= data?.today && (
                <Button
                  variant="secondary"
                  className="small"
                  icon={Plus}
                  onClick={() => setLogModalDate(selectedDay)}
                >
                  Add study time
                </Button>
              )}
              <button
                type="button"
                className="text-link"
                onClick={() => setSelectedDay(null)}
              >
                Close
              </button>
            </div>
          </div>

          <div className="tracker-detail-cols">
            <div className="tracker-detail-card">
              <h4>
                <Clock size={15} /> Study time ({formatMinutes(days[selectedDay]?.studyMinutes)})
              </h4>
              {days[selectedDay]?.studyItems?.length ? (
                <ul>
                  {days[selectedDay].studyItems.map((item, idx) => (
                    <li key={item.id || idx}>
                      <div>
                        <strong>{item.label}</strong>
                        <small>
                          {formatMinutes(item.minutes)} ·{" "}
                          {item.kind === "roadmap"
                            ? "Roadmap milestone"
                            : item.kind === "task"
                              ? "Completed task"
                              : item.kind === "teaching"
                                ? "Teaching"
                                : "Study session"}
                          {item.note ? ` — ${item.note}` : ""}
                        </small>
                      </div>
                      {!previewData && item.kind === "studylog" && item.id && (
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Delete study entry ${item.label}`}
                          onClick={() => removeLog(item.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No study sessions logged on this day.</p>
              )}
            </div>

            <div className="tracker-detail-card">
              <h4>
                <CalendarCheck2 size={15} />{" "}
                {isInstructor ? "Conducted sessions" : "Class attendance"}
              </h4>
              {isInstructor ? (
                days[selectedDay]?.sessions?.length ? (
                  <ul>
                    {days[selectedDay].sessions.map((s, i) => (
                      <li key={i}>
                        <div>
                          <strong>
                            {s.courseCode} · {s.courseTitle}
                          </strong>
                          <small>{s.closed ? "Session closed" : "Session open"}</small>
                        </div>
                        <Badge color={s.closed ? "neutral" : "teal"}>
                          {s.closed ? "Closed" : "Open"}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No attendance sessions recorded on this date.</p>
                )
              ) : days[selectedDay]?.attendance?.records?.length ? (
                <ul>
                  {days[selectedDay].attendance.records.map((r, i) => (
                    <li key={i}>
                      <div className="att-detail-item">
                        {r.status === "present" ? (
                          <CheckCircle2 size={15} className="status-ok" />
                        ) : r.status === "absent" ? (
                          <XCircle size={15} className="status-bad" />
                        ) : (
                          <AlertTriangle size={15} className="status-warn" />
                        )}
                        <div>
                          <strong>
                            {r.courseCode ? `${r.courseCode} · ` : ""}
                            {r.courseTitle}
                          </strong>
                          <small>
                            {r.source === "qr" ? "QR check-in" : "Marked by instructor"}
                          </small>
                        </div>
                      </div>
                      <Badge
                        color={
                          r.status === "present"
                            ? "teal"
                            : r.status === "absent"
                              ? "red"
                              : "amber"
                        }
                      >
                        {r.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No class attendance recorded on this day.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {logModalDate && (
        <StudyLogModal
          defaultDate={logModalDate}
          maxDate={data?.today || new Date().toISOString().slice(0, 10)}
          onClose={() => setLogModalDate(null)}
          onSaved={() => {
            resource.reload();
            onLogSaved?.();
          }}
        />
      )}
    </div>
  );

  if (previewData) {
    return <div className="panel tracker-panel preview-panel">{body}</div>;
  }

  return (
    <Panel
      className="tracker-panel"
      title={isInstructor ? "Teaching & campus activity" : "Study & attendance pulse"}
      subtitle={
        isInstructor
          ? "Daily attendance sessions, materials and grading activity across the year"
          : "Completed tasks add their minutes on the day you finish them. Longer sessions earn a deeper green."
      }
    >
      <DataState resource={resource}>{data && body}</DataState>
    </Panel>
  );
}
