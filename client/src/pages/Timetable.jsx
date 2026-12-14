import { useState } from "react";
import { PersonalTimetable, CodingLinks } from "../workspace/Tasks";
import { entries } from "../workspace/common";
import {
  Plus,
  MapPin,
  Pencil,
  Trash2,
  CalendarDays,
  Clock,
} from "lucide-react";
import { api, useApi } from "../lib/api";
import { days, time, minutes, options, date } from "../lib/format";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import {
  PageHeader,
  Button,
  DataState,
  Empty,
  FormModal,
  CourseSelect,
  Badge,
  Confirm,
} from "../components/ui";
export default function Timetable() {
  const { user } = useAuth(),
    { toast } = useUI(),
    resource = useApi("/timetable"),
    courses = useApi("/courses"),
    coding = useApi(user.role === "student" ? entries("coding") : null),
    rooms = useApi(user.role === "admin" ? "/classrooms" : null);
  const [course, setCourse] = useState(""),
    [modal, setModal] = useState(null),
    [remove, setRemove] = useState(null),
    [referenceDate, setReferenceDate] = useState(
      new Date().toISOString().slice(0, 10),
    );
  const slots = (resource.data?.slots || []).filter(
    (s) =>
      (!course || s.course._id === course) &&
      s.validFrom <= referenceDate &&
      s.validTo >= referenceDate,
  );
  const fields = [
    {
      name: "course",
      label: "Course / class",
      type: "select",
      options: options(
        courses.data?.courses?.filter((c) => c.active),
        (c) => `${c.code} · ${c.title} · ${c.section}`,
      ),
      required: true,
    },
    {
      name: "classroom",
      label: "Classroom",
      type: "select",
      options: options(
        rooms.data?.classrooms,
        (c) => `${c.name} (${c.capacity} seats)`,
      ),
      required: true,
    },
    {
      name: "day",
      label: "Weekday",
      type: "select",
      options: days.map((d, i) => ({ value: i, label: d })),
      required: true,
    },
    {
      name: "start",
      label: "Starts at",
      type: "time",
      required: true,
      default: "09:00",
    },
    {
      name: "end",
      label: "Ends at",
      type: "time",
      required: true,
      default: "10:00",
    },
    {
      name: "validFrom",
      label: "Effective from",
      type: "date",
      required: true,
      default: referenceDate,
    },
    {
      name: "validTo",
      label: "Effective until",
      type: "date",
      required: true,
      default: `${new Date().getFullYear()}-12-31`,
    },
  ];
  return (
    <>
      <PageHeader
        title="A little structure. More possibility."
        description="Your week, thoughtfully organized. All times are campus local time."
      >
        {user.role === "admin" && (
          <Button icon={Plus} onClick={() => setModal({})}>
            Schedule a class
          </Button>
        )}
      </PageHeader>
      <div className="toolbar">
        <CourseSelect
          courses={courses.data?.courses || []}
          value={course}
          onChange={setCourse}
        />
        <label className="inline-label">
          Effective on{" "}
          <input
            type="date"
            value={referenceDate}
            onChange={(e) => setReferenceDate(e.target.value)}
          />
        </label>
        <Badge color="teal">Conflict-aware scheduling</Badge>
      </div>
      <DataState resource={resource}>
        {slots.length ? (
          <div className="timetable-grid">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <section className="day-column" key={d}>
                <div
                  className={`day-heading ${d === new Date().getDay() ? "today" : ""}`}
                >
                  <span>{days[d].slice(0, 3).toUpperCase()}</span>
                  <span>{slots.filter((s) => s.day === d).length} classes</span>
                </div>
                <div className="day-slots">
                  {slots
                    .filter((s) => s.day === d)
                    .map((s) => (
                      <article
                        className={`timetable-card ${s.course.color}`}
                        key={s._id}
                      >
                        <span className="time-label">
                          <Clock size={12} />
                          {time(s.startMinute)} – {time(s.endMinute)}
                        </span>
                        <h3>{s.course.title}</h3>
                        {user.role === "student" && (
                          <CodingLinks
                            title={s.course.title}
                            links={coding.data?.items[0]?.data}
                          />
                        )}
                        <span className="slot-code">
                          {s.course.code} · {s.course.section}
                        </span>
                        <p>
                          <MapPin size={12} />
                          {s.classroom.name}
                        </p>
                        <small>{s.teacher.name}</small>
                        {user.role === "admin" && (
                          <div className="row-actions">
                            <button
                              aria-label={`Edit ${s.course.title} slot`}
                              className="icon-button"
                              onClick={() => setModal(s)}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              aria-label={`Delete ${s.course.title} slot`}
                              className="icon-button"
                              onClick={() => setRemove(s)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  {!slots.some((s) => s.day === d) && (
                    <div className="free-day">Room to recharge</div>
                  )}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <Empty
            title="Your week is open"
            description="Scheduled classes for the selected date and course will appear here."
          />
        )}
      </DataState>
      {user.role === "student" && <PersonalTimetable date={referenceDate} />}
      {modal && (
        <FormModal
          title={modal._id ? "Edit class schedule" : "Schedule a class"}
          fields={fields}
          initial={{
            ...modal,
            course: modal.course?._id,
            classroom: modal.classroom?._id,
            start: modal._id ? time(modal.startMinute) : undefined,
            end: modal._id ? time(modal.endMinute) : undefined,
          }}
          onClose={() => setModal(null)}
          onSubmit={async (values) => {
            const { start, end, ...body } = values;
            await api[modal._id ? "patch" : "post"](
              `/timetable${modal._id ? "/" + modal._id : ""}`,
              { ...body, startMinute: minutes(start), endMinute: minutes(end) },
            );
            setModal(null);
            resource.reload();
            toast("Class scheduled successfully.");
          }}
        />
      )}
      {remove && (
        <Confirm
          title="Remove this class time?"
          description="This removes the timetable slot. The course and its academic records remain available."
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api.delete(`/timetable/${remove._id}`);
            setRemove(null);
            resource.reload();
            toast("Timetable slot removed.");
          }}
        />
      )}
    </>
  );
}
