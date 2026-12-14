import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  Award,
  ClipboardCheck,
  FileCheck2,
  BookOpen,
  Download,
} from "lucide-react";
import { useApi } from "../lib/api";
import { date, matches } from "../lib/format";
import { useAuth } from "../context/Auth";
import {
  PageHeader,
  Panel,
  Stat,
  DataState,
  Empty,
  Table,
  Badge,
  SearchBox,
  Button,
  CourseSelect,
} from "../components/ui";
export default function Reports({ results = false }) {
  const { user } = useAuth(),
    report = useApi(results ? null : "/analytics"),
    grades = useApi(results ? "/grades" : null),
    courses = useApi("/courses");
  const [q, setQ] = useState(""),
    [course, setCourse] = useState("");
  const rows = (grades.data?.grades || []).filter(
    (g) =>
      (!course || g.course._id === course) &&
      matches(q, g.assignment?.title, g.course?.title, g.student?.name),
  );
  function exportCsv() {
    const data = results
      ? [
          ["Student", "Course", "Assignment", "Score", "Maximum", "Published"],
          ...rows.map((g) => [
            g.student.name,
            g.course.code,
            g.assignment.title,
            g.score,
            g.assignment.maxPoints,
            g.published,
          ]),
        ]
      : [
          [
            "Course",
            "Attendance %",
            "Performance %",
            "Students",
            "Published grades",
          ],
          ...(report.data?.courses || []).map((c) => [
            c.name,
            c.attendance,
            c.performance,
            c.students,
            c.graded,
          ]),
        ];
    const csv = data
      .map((row) =>
        row
          .map(
            (cell) =>
              '"' +
              String(cell ?? "")
                .replace(/^[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = results
      ? "smartclassroom-grades.csv"
      : "smartclassroom-report.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const stats = report.data?.stats || {};
  return (
    <>
      <PageHeader
        title={
          results ? "Progress you can be proud of." : "See the bigger picture."
        }
        description={
          results
            ? "Grades, feedback, and a clear path to what’s next."
            : "Turn everyday learning into meaningful insights."
        }
      >
        <Button
          variant="secondary"
          icon={Download}
          onClick={exportCsv}
          disabled={results ? !grades.data : !report.data}
        >
          Export CSV
        </Button>
      </PageHeader>
      {results ? (
        <>
          <div className="toolbar">
            <SearchBox value={q} onChange={setQ} placeholder="Search grades…" />
            <CourseSelect
              courses={courses.data?.courses || []}
              value={course}
              onChange={setCourse}
            />
          </div>
          <Panel>
            <DataState resource={grades}>
              {rows.length ? (
                <Table
                  headers={[
                    ...(user.role !== "student" ? ["Student"] : []),
                    "Assignment",
                    "Course",
                    "Score",
                    "Feedback",
                    "Status",
                  ]}
                >
                  {rows.map((g) => (
                    <tr key={g._id}>
                      {user.role !== "student" && (
                        <td>
                          <strong>{g.student.name}</strong>
                        </td>
                      )}
                      <td>
                        <strong>{g.assignment.title}</strong>
                        <small>{date(g.updatedAt)}</small>
                      </td>
                      <td>{g.course.code}</td>
                      <td>
                        <strong className="grade-score">
                          {g.score}
                          <span> / {g.assignment.maxPoints}</span>
                        </strong>
                      </td>
                      <td className="feedback-cell">{g.feedback || "—"}</td>
                      <td>
                        <Badge color={g.published ? "teal" : "amber"}>
                          {g.published ? "Published" : "Draft"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty
                  title="The next chapter is still being written"
                  description="Published grades and instructor feedback will appear here."
                />
              )}
            </DataState>
          </Panel>
        </>
      ) : (
        <DataState resource={report}>
          <div className="stats-grid">
            <Stat
              label="Recorded attendance"
              value={stats.attendanceTotal ? stats.attendance : "—"}
              suffix={stats.attendanceTotal ? "%" : ""}
              icon={ClipboardCheck}
              color="teal"
              caption={`${stats.attendanceTotal || 0} attendance records`}
            />
            <Stat
              label="Average performance"
              value={stats.graded ? stats.performance : "—"}
              suffix={stats.graded ? "%" : ""}
              icon={Award}
              caption="Published grades, normalized to 100"
            />
            <Stat
              label="Assignment completion"
              value={stats.completion}
              suffix="%"
              icon={FileCheck2}
              color="blue"
              caption={`${stats.submissions || 0} / ${stats.completionDenominator || 0} expected submissions`}
            />
            <Stat
              label="Active courses"
              value={stats.courses}
              icon={BookOpen}
              color="amber"
              caption="Across your authorized classes"
            />
          </div>
          <Panel
            title="Course performance"
            subtitle="Attendance and published grade averages, by subject"
          >
            {report.data?.courses?.length ? (
              <div className="report-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={report.data.courses}
                    margin={{ top: 20, right: 20, left: 0, bottom: 15 }}
                  >
                    <CartesianGrid
                      vertical={false}
                      stroke="var(--border)"
                      strokeDasharray="4 4"
                    />
                    <XAxis
                      dataKey="name"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: "var(--muted)", fontSize: 12 }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => v + "%"}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: "var(--muted)", fontSize: 12 }}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--panel)",
                        border: "1px solid var(--border)",
                        borderRadius: 10,
                      }}
                    />
                    <Legend />
                    <Bar
                      name="Attendance"
                      dataKey="attendance"
                      fill="#2DD4BF"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={42}
                    />
                    <Bar
                      name="Performance"
                      dataKey="performance"
                      fill="#FBD784"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={42}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty title="Your insights start with your first course" />
            )}
          </Panel>
          <Panel
            title="Subject breakdown"
            subtitle="An overview of the records available to you"
          >
            <Table
              headers={[
                "Course",
                "Attendance",
                "Performance",
                "Students",
                "Graded submissions",
              ]}
            >
              {(report.data?.courses || []).map((c) => (
                <tr key={c._id}>
                  <td>
                    <strong>{c.title}</strong>
                    <small>{c.name}</small>
                  </td>
                  <td>
                    <Badge color={c.attendance >= 75 ? "teal" : "amber"}>
                      {c.attendance}%
                    </Badge>
                  </td>
                  <td>{c.graded ? c.performance + "%" : "No grades yet"}</td>
                  <td>{c.students}</td>
                  <td>{c.graded}</td>
                </tr>
              ))}
            </Table>
          </Panel>
          <p className="report-note">
            Attendance uses recorded present + late / present + late + absent.
            Assignment completion uses current enrollment totals and is capped
            at 100%; historical withdrawals can affect the denominator. No grade
            is shown as “no grades yet.”
          </p>
        </DataState>
      )}
    </>
  );
}
