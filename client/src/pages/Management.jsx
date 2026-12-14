import { useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Users,
  Building2,
  Network,
  CalendarDays,
} from "lucide-react";
import { api, useApi } from "../lib/api";
import { matches, options, initials, days, time, minutes } from "../lib/format";
import { useUI } from "../context/UI";
import {
  PageHeader,
  SearchBox,
  Button,
  DataState,
  Empty,
  FormModal,
  Table,
  Badge,
  Panel,
  Confirm,
  Modal,
  Field,
  ErrorBox,
} from "../components/ui";
export default function Management({ kind }) {
  const people = kind === "people",
    room = kind === "classrooms",
    endpoint = people ? "users" : kind,
    resource = useApi("/" + endpoint),
    departments = useApi(people ? "/departments" : null);
  const { toast } = useUI(),
    [q, setQ] = useState(""),
    [role, setRole] = useState("student"),
    [modal, setModal] = useState(null),
    [remove, setRemove] = useState(null),
    [availability, setAvailability] = useState(null);
  const items = (resource.data?.[endpoint] || []).filter(
    (i) =>
      (!people || i.role === role) &&
      matches(
        q,
        i.name,
        i.email,
        i.code,
        i.building,
        i.profile?.rollNumber,
        i.profile?.employeeId,
      ),
  );
  let fields = people
    ? [
        { name: "name", label: "Full name", required: true },
        ...(!modal?._id
          ? [
              {
                name: "email",
                label: "College email",
                type: "email",
                required: true,
              },
              {
                name: "password",
                label: "Temporary password",
                type: "password",
                required: true,
                help: "12–72 characters with letters and numbers. Share it securely; users can change it in Settings.",
              },
            ]
          : []),
        {
          name: "identifier",
          label: role === "student" ? "Roll number" : "Employee ID",
          required: true,
        },
        {
          name: "department",
          label: "Department",
          type: "select",
          options: options(departments.data?.departments),
        },
        ...(role === "student"
          ? [
              {
                name: "semester",
                label: "Semester",
                type: "number",
                min: 1,
                max: 12,
                default: 1,
              },
            ]
          : []),
        ...(modal?._id
          ? [
              {
                name: "active",
                label: "Active account",
                type: "checkbox",
                default: true,
              },
            ]
          : []),
      ]
    : room
      ? [
          { name: "name", label: "Room name", required: true },
          { name: "building", label: "Building", required: true },
          {
            name: "capacity",
            label: "Capacity",
            type: "number",
            min: 1,
            max: 1000,
            required: true,
            default: 40,
          },
          {
            name: "type",
            label: "Room type",
            type: "select",
            options: ["Lecture hall", "Laboratory", "Seminar room"],
            default: "Lecture hall",
            required: true,
          },
        ]
      : [
          { name: "name", label: "Department name", required: true },
          { name: "code", label: "Department code", required: true },
        ];
  const title = people
    ? "Good people. Great possibilities."
    : room
      ? "Make space for learning."
      : "Connected by curiosity.";
  return (
    <>
      <PageHeader
        title={title}
        description={
          people
            ? "Manage the students and faculty who bring your campus to life."
            : room
              ? "Organize teaching spaces, labs, and lecture halls."
              : "Create and organize the departments across your college."
        }
      >
        <Button icon={Plus} onClick={() => setModal({})}>
          {people ? `Add ${role}` : room ? "Add classroom" : "Add department"}
        </Button>
      </PageHeader>
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder={`Search ${kind}…`} />
        {people && (
          <div className="tabs">
            <button
              className={role === "student" ? "active" : ""}
              onClick={() => setRole("student")}
            >
              Students
            </button>
            <button
              className={role === "teacher" ? "active" : ""}
              onClick={() => setRole("teacher")}
            >
              Teachers
            </button>
          </div>
        )}
      </div>
      <Panel>
        <DataState resource={resource}>
          {items.length ? (
            <Table
              headers={
                people
                  ? ["Name", "Identifier", "Department", "Status", "Actions"]
                  : room
                    ? ["Classroom", "Building", "Capacity", "Type", "Actions"]
                    : ["Department", "Code", "Actions"]
              }
            >
              {items.map((i) => (
                <tr key={i._id}>
                  <td>
                    <div className="person-cell">
                      <span className={`avatar ${room ? "teal" : ""}`}>
                        {people ? (
                          initials(i.name)
                        ) : room ? (
                          <Building2 size={18} />
                        ) : (
                          <Network size={18} />
                        )}
                      </span>
                      <div>
                        <strong>{i.name}</strong>
                        {people && <small>{i.email}</small>}
                      </div>
                    </div>
                  </td>
                  {people ? (
                    <>
                      <td>
                        {i.profile?.rollNumber || i.profile?.employeeId || "—"}
                      </td>
                      <td>{i.profile?.department?.code || "—"}</td>
                      <td>
                        <Badge color={i.active ? "teal" : "neutral"}>
                          {i.active ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                    </>
                  ) : room ? (
                    <>
                      <td>{i.building}</td>
                      <td>{i.capacity} seats</td>
                      <td>
                        <Badge>{i.type}</Badge>
                      </td>
                    </>
                  ) : (
                    <td>
                      <Badge color="violet">{i.code}</Badge>
                    </td>
                  )}
                  <td>
                    <div className="row-actions">
                      {people && role === "teacher" && (
                        <button
                          className="icon-button"
                          aria-label={`Availability for ${i.name}`}
                          onClick={() => setAvailability(i)}
                        >
                          <CalendarDays size={16} />
                        </button>
                      )}
                      <button
                        className="icon-button"
                        aria-label={`Edit ${i.name}`}
                        onClick={() => setModal(i)}
                      >
                        <Pencil size={16} />
                      </button>
                      {!people && (
                        <button
                          className="icon-button"
                          aria-label={`Delete ${i.name}`}
                          onClick={() => setRemove(i)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty
              title={`No ${people ? role + "s" : kind} yet`}
              description="Add your first record to get started."
            />
          )}
        </DataState>
      </Panel>
      {modal && (
        <FormModal
          title={`${modal._id ? "Edit" : "Add"} ${people ? role : room ? "classroom" : "department"}`}
          fields={fields}
          initial={{
            ...modal,
            identifier: modal.profile?.rollNumber || modal.profile?.employeeId,
            department: modal.profile?.department?._id,
            semester: modal.profile?.semester,
          }}
          onClose={() => setModal(null)}
          onSubmit={async (values) => {
            await api[modal._id ? "patch" : "post"](
              `/${endpoint}${modal._id ? "/" + modal._id : ""}`,
              { ...values, ...(people && !modal._id ? { role } : {}) },
            );
            setModal(null);
            resource.reload();
            toast("Saved successfully.");
          }}
        />
      )}
      {remove && (
        <Confirm
          title={`Delete ${remove.name}?`}
          description="Records in use cannot be deleted. Reassign associated courses, people, or timetable slots first."
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api.delete(`/${endpoint}/${remove._id}`);
            setRemove(null);
            resource.reload();
            toast("Record deleted.");
          }}
        />
      )}
      {availability && (
        <Availability
          user={availability}
          onClose={() => setAvailability(null)}
          onSaved={() => {
            resource.reload();
            setAvailability(null);
            toast("Teacher availability saved.");
          }}
        />
      )}
    </>
  );
}
function Availability({ user, onClose, onSaved }) {
  const [windows, setWindows] = useState(user.profile?.availability || []),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal title={`${user.name} · Availability`} onClose={onClose}>
      <div className="form-fields">
        <p className="muted">
          No windows means available all week. Otherwise, every scheduled class
          must fit fully inside a window.
        </p>
        {windows.map((w, i) => (
          <div key={i} className="availability-row">
            <select
              aria-label="Weekday"
              value={w.day}
              onChange={(e) =>
                setWindows((a) =>
                  a.map((x, j) =>
                    i === j ? { ...x, day: Number(e.target.value) } : x,
                  ),
                )
              }
            >
              {days.map((d, j) => (
                <option value={j} key={d}>
                  {d}
                </option>
              ))}
            </select>
            <input
              aria-label="Available from"
              type="time"
              value={time(w.startMinute)}
              onChange={(e) =>
                setWindows((a) =>
                  a.map((x, j) =>
                    i === j
                      ? { ...x, startMinute: minutes(e.target.value) }
                      : x,
                  ),
                )
              }
            />
            <input
              aria-label="Available until"
              type="time"
              value={time(w.endMinute)}
              onChange={(e) =>
                setWindows((a) =>
                  a.map((x, j) =>
                    i === j ? { ...x, endMinute: minutes(e.target.value) } : x,
                  ),
                )
              }
            />
            <button
              className="icon-button"
              aria-label="Remove window"
              onClick={() => setWindows((a) => a.filter((_, j) => i !== j))}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <Button
          variant="secondary"
          icon={Plus}
          onClick={() =>
            setWindows((a) => [
              ...a,
              { day: 1, startMinute: 540, endMinute: 1020 },
            ])
          }
        >
          Add availability window
        </Button>
        <ErrorBox message={error} />
      </div>
      <div className="modal-footer">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api.patch(`/users/${user._id}`, {
                availability: windows.map(
                  ({ day, startMinute, endMinute }) => ({
                    day,
                    startMinute,
                    endMinute,
                  }),
                ),
              });
              onSaved();
            } catch (e) {
              setError(
                e.response?.data?.error?.message ||
                  "Could not save availability.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          Save availability
        </Button>
      </div>
    </Modal>
  );
}
