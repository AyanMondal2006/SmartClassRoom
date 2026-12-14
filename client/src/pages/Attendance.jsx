import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import {
  Plus,
  QrCode,
  Check,
  Save,
  LockKeyhole,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  ClipboardCheck,
} from "lucide-react";
import { api, useApi, errorMessage } from "../lib/api";
import { date, options, days } from "../lib/format";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import {
  PageHeader,
  Button,
  DataState,
  Empty,
  FormModal,
  Modal,
  CourseSelect,
  Panel,
  Table,
  Badge,
  ErrorBox,
  useAction,
  Confirm,
} from "../components/ui";
import ActivityTracker from "../components/ActivityTracker";
export default function Attendance() {
  const { user } = useAuth(),
    { toast } = useUI(),
    [params, setParams] = useSearchParams(),
    sessions = useApi("/attendance/sessions"),
    records = useApi("/attendance/records"),
    courses = useApi("/courses"),
    settings = useApi("/settings");
  const [course, setCourse] = useState(""),
    [create, setCreate] = useState(false),
    [selected, setSelected] = useState(null),
    [checkIn, setCheckIn] = useState(params.get("token") || null),
    [month, setMonth] = useState(
      () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    );
  const student = user.role === "student";
  const rows = (records.data?.records || []).filter(
    (r) => !course || r.course._id === course,
  );
  const list = (sessions.data?.sessions || []).filter(
    (s) => !course || s.course._id === course,
  );
  const refresh = () => {
    sessions.reload();
    records.reload();
  };
  const monthly = rows.filter((r) =>
    r.session?.date?.startsWith(
      `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`,
    ),
  );
  return (
    <>
      <PageHeader
        title="Every class counts."
        description={
          student
            ? "Stay connected to your attendance, one day at a time."
            : "Record attendance and keep every student’s progress in view."
        }
      >
        {student ? (
          <Button icon={QrCode} onClick={() => setCheckIn("")}>
            QR check-in
          </Button>
        ) : (
          <Button icon={Plus} onClick={() => setCreate(true)}>
            Take attendance
          </Button>
        )}
      </PageHeader>
      <div className="toolbar">
        <CourseSelect
          courses={courses.data?.courses || []}
          value={course}
          onChange={setCourse}
        />
        <span className="muted">
          Present and late count as attended. Excused records are excluded.
        </span>
      </div>
      <ActivityTracker defaultView="attendance" />
      <div className="attendance-layout">
        <Panel
          title="Attendance calendar"
          action={
            <div className="calendar-controls">
              <button
                aria-label="Previous month"
                className="icon-button"
                onClick={() =>
                  setMonth(
                    new Date(month.getFullYear(), month.getMonth() - 1, 1),
                  )
                }
              >
                <ChevronLeft size={17} />
              </button>
              <strong>
                {date(month, { month: "long", year: "numeric" }).replace(
                  "1 ",
                  "",
                )}
              </strong>
              <button
                aria-label="Next month"
                className="icon-button"
                onClick={() =>
                  setMonth(
                    new Date(month.getFullYear(), month.getMonth() + 1, 1),
                  )
                }
              >
                <ChevronRight size={17} />
              </button>
            </div>
          }
        >
          <div className="calendar">
            <div className="calendar-days">
              {days.map((d) => (
                <span key={d}>{d.slice(0, 3)}</span>
              ))}
            </div>
            <div className="calendar-cells">
              {Array.from({ length: month.getDay() }, (_, i) => (
                <div key={"blank" + i} />
              ))}
              {Array.from(
                {
                  length: new Date(
                    month.getFullYear(),
                    month.getMonth() + 1,
                    0,
                  ).getDate(),
                },
                (_, i) => {
                  const day = i + 1,
                    key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
                    rs = monthly.filter((r) => r.session?.date === key),
                    present = rs.filter(
                      (r) => r.status === "present" || r.status === "late",
                    ).length;
                  return (
                    <div
                      key={day}
                      className={`calendar-cell ${rs.length ? (present === rs.length ? "all-present" : present ? "mixed" : "all-absent") : ""}`}
                      title={
                        rs.length
                          ? `${present} attended / ${rs.length} records`
                          : "No records"
                      }
                    >
                      <span>{day}</span>
                      {rs.length > 0 && (
                        <small>
                          {present}/{rs.length}
                        </small>
                      )}
                    </div>
                  );
                },
              )}
            </div>
          </div>
          <div className="calendar-legend">
            <span>
              <i className="dot teal" />
              Attended
            </span>
            <span>
              <i className="dot amber" />
              Mixed
            </span>
            <span>
              <i className="dot red" />
              Absent / excused
            </span>
          </div>
        </Panel>
        <Panel
          title="By subject"
          subtitle="Your recorded attendance at a glance"
        >
          <DataState resource={records}>
            {(courses.data?.courses || [])
              .filter((c) => !course || c._id === course)
              .map((c) => {
                const rs = rows.filter(
                    (r) => r.course._id === c._id && r.status !== "excused",
                  ),
                  p = rs.filter(
                    (r) => r.status === "present" || r.status === "late",
                  ).length,
                  percent = rs.length ? Math.round((p / rs.length) * 100) : 0;
                return (
                  <div className="subject-progress" key={c._id}>
                    <div>
                      <strong>{c.title}</strong>
                      <span>{rs.length ? percent + "%" : "—"}</span>
                    </div>
                    <div className={`progress-track ${c.color}`}>
                      <div style={{ width: percent + "%" }} />
                    </div>
                    <small>
                      {p} of {rs.length} recorded attendances
                    </small>
                  </div>
                );
              })}
          </DataState>
        </Panel>
      </div>
      <Panel
        title={student ? "Attendance history" : "Class sessions"}
        subtitle={
          student
            ? "Your personal record, across your courses."
            : "Open a session to mark attendance or display a QR code."
        }
      >
        <DataState resource={student ? records : sessions}>
          {student ? (
            rows.length ? (
              <Table headers={["Date", "Course", "Status", "Recorded via"]}>
                {rows.map((r) => (
                  <tr key={r._id}>
                    <td>{date(r.session?.date, { year: "numeric" })}</td>
                    <td>
                      <strong>{r.course.title}</strong>
                    </td>
                    <td>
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
                    </td>
                    <td>{r.source === "qr" ? "QR check-in" : "Instructor"}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty title="A fresh attendance record" />
            )
          ) : list.length ? (
            <Table headers={["Date", "Course", "Status", "Action"]}>
              {list.map((s) => (
                <tr key={s._id}>
                  <td>{date(s.date, { year: "numeric" })}</td>
                  <td>
                    <strong>{s.course.title}</strong>
                    <small>{s.course.code}</small>
                  </td>
                  <td>
                    <Badge color={s.closed ? "neutral" : "teal"}>
                      {s.closed ? "Closed" : "Open"}
                    </Badge>
                  </td>
                  <td>
                    <Button
                      variant="secondary small"
                      onClick={() => setSelected(s._id)}
                    >
                      {s.closed ? "View record" : "Open session"}
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty
              title="Ready for your first class"
              description="Create an attendance session to get started."
            />
          )}
        </DataState>
      </Panel>
      {create && (
        <FormModal
          title="Take attendance"
          fields={[
            {
              name: "course",
              label: "Course / class",
              type: "select",
              options: options(
                courses.data?.courses?.filter((c) => c.active),
                (c) => `${c.code} · ${c.title}`,
              ),
              required: true,
            },
            {
              name: "date",
              label: "Class date",
              type: "date",
              required: true,
              default:
                settings.data?.campusToday ||
                new Date().toLocaleDateString("en-CA"),
              max:
                settings.data?.campusToday ||
                new Date().toLocaleDateString("en-CA"),
            },
          ]}
          onClose={() => setCreate(false)}
          onSubmit={async (values) => {
            const r = await api.post("/attendance/sessions", values);
            setCreate(false);
            setSelected(r.data.session._id);
            refresh();
            toast("Attendance session opened.");
          }}
        />
      )}
      {selected && (
        <Session
          id={selected}
          onClose={() => {
            setSelected(null);
            refresh();
          }}
        />
      )}
      {checkIn !== null && (
        <FormModal
          title="Check in to your class"
          fields={[
            {
              name: "token",
              label: "Attendance code",
              type: "textarea",
              required: true,
              default: checkIn,
              help: "Scan the teacher’s QR with your phone camera, or paste the code. Codes expire after 60 seconds.",
            },
          ]}
          submitLabel="Mark me present"
          onClose={() => {
            setCheckIn(null);
            setParams({});
          }}
          onSubmit={async (values) => {
            await api.post("/attendance/check-in", values);
            setCheckIn(null);
            setParams({});
            refresh();
            toast("You’re marked present.");
          }}
        />
      )}
    </>
  );
}
function Session({ id, onClose }) {
  const resource = useApi(`/attendance/sessions/${id}`),
    { toast } = useUI(),
    [statuses, setStatuses] = useState({}),
    [qr, setQr] = useState(null),
    [count, setCount] = useState(0),
    [busy, setBusy] = useState(false),
    [close, setClose] = useState(false),
    action = useAction();
  useEffect(() => {
    if (resource.data)
      setStatuses(
        Object.fromEntries(
          resource.data.records.map((r) => [r.student, r.status]),
        ),
      );
  }, [resource.data]);
  useEffect(() => {
    if (!qr) return;
    const tick = () =>
      setCount(
        Math.max(0, Math.ceil((new Date(qr.expiresAt) - Date.now()) / 1000)),
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [qr]);
  const session = resource.data?.session;
  return (
    <Modal title={`Attendance · ${date(session?.date)}`} onClose={onClose} wide>
      <div className="form-fields">
        <DataState resource={resource}>
          {session && (
            <>
              <div className="toolbar">
                <Badge color={session.closed ? "neutral" : "teal"}>
                  {session.closed ? "Closed session" : "Open session"}
                </Badge>
                {!session.closed && (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setStatuses(
                          Object.fromEntries(
                            session.roster.map((s) => [s._id, "present"]),
                          ),
                        )
                      }
                      icon={Check}
                    >
                      All present
                    </Button>
                    <Button
                      variant="secondary"
                      icon={QrCode}
                      onClick={() =>
                        action(async () => {
                          const r = await api.post(
                            `/attendance/sessions/${id}/qr`,
                          );
                          setQr(r.data);
                        })
                      }
                    >
                      Generate QR
                    </Button>
                  </>
                )}
              </div>
              {qr && !session.closed && (
                <div className="qr-panel">
                  {count > 0 ? (
                    <QRCodeSVG
                      value={`${window.location.origin}/attendance?token=${encodeURIComponent(qr.token)}`}
                      size={180}
                      marginSize={2}
                    />
                  ) : (
                    <QrCode size={120} className="muted" />
                  )}
                  <div>
                    <h3>
                      {count > 0
                        ? `Code expires in ${count}s`
                        : "This code has expired"}
                    </h3>
                    <p>
                      Students can scan with their phone camera and sign in to
                      check in.
                    </p>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        action(
                          () => navigator.clipboard.writeText(qr.token),
                          "Code copied.",
                        )
                      }
                      disabled={!count}
                    >
                      Copy attendance code
                    </Button>
                    <p className="form-note">
                      Rotating the code invalidates the previous one. One
                      check-in per student.
                    </p>
                  </div>
                </div>
              )}
              <Table headers={["Student", "Email", "Attendance"]}>
                {session.roster.map((s) => (
                  <tr key={s._id}>
                    <td>
                      <strong>{s.name}</strong>
                    </td>
                    <td>{s.email}</td>
                    <td>
                      {session.closed ? (
                        <Badge
                          color={
                            statuses[s._id] === "present" ? "teal" : "neutral"
                          }
                        >
                          {statuses[s._id] || "absent"}
                        </Badge>
                      ) : (
                        <select
                          aria-label={`Attendance for ${s.name}`}
                          value={statuses[s._id] || ""}
                          onChange={(e) =>
                            setStatuses((v) => ({
                              ...v,
                              [s._id]: e.target.value,
                            }))
                          }
                        >
                          <option value="">Not marked</option>
                          {["present", "absent", "late", "excused"].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
              {!session.closed && (
                <p className="muted">
                  Save your changes before closing. Closing records unmarked
                  students as absent and locks the session.
                </p>
              )}
            </>
          )}
        </DataState>
      </div>
      {session && !session.closed && (
        <div className="modal-footer">
          <Button
            variant="secondary"
            icon={LockKeyhole}
            onClick={() => setClose(true)}
          >
            Close session
          </Button>
          <Button
            icon={Save}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const selected = Object.entries(statuses)
                .filter(([, v]) => v)
                .map(([student, status]) => ({ student, status }));
              if (!selected.length)
                toast("Mark at least one student.", "error");
              else if (
                await action(
                  () =>
                    api.post(`/attendance/sessions/${id}/records`, {
                      records: selected,
                    }),
                  "Attendance saved.",
                )
              )
                resource.reload();
              setBusy(false);
            }}
          >
            Save attendance
          </Button>
        </div>
      )}
      {close && (
        <Confirm
          title="Close this attendance session?"
          description="Saved attendance will be locked, and unmarked students will be recorded as absent. Save your changes before confirming."
          onClose={() => setClose(false)}
          onConfirm={async () => {
            await api.post(`/attendance/sessions/${id}/close`);
            setClose(false);
            setQr(null);
            resource.reload();
            toast("Session closed.");
          }}
        />
      )}
    </Modal>
  );
}
