import { HomePlan } from "../guidance/HomePlan";
import { Link } from "react-router-dom";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  BookOpen,
  ClipboardCheck,
  Users,
  ArrowUpRight,
  ArrowRight,
  Clock,
  Megaphone,
  Award,
  ChevronRight,
  FileCheck2,
  Plus,
} from "lucide-react";
import { useAuth } from "../context/Auth";
import { useApi } from "../lib/api";
import { localDay } from "../workspace/common";
import { date } from "../lib/format";
import { timeText } from "../guidance/format";
import {
  Panel,
  Stat,
  Badge,
  DataState,
  Empty,
  ErrorBox,
} from "../components/ui";
import {
  CourseShelf,
  EventCalendar,
  CompletionPanel,
} from "../components/OverviewCards";
import ActivityTracker from "../components/ActivityTracker";
export default function Dashboard({ guidance }) {
  const { user } = useAuth(),
    report = useApi("/analytics"),
    assignments = useApi("/assignments"),
    timetable = useApi("/timetable"),
    announcements = useApi("/announcements");
  const data = report.data,
    stats = data?.stats || {},
    student = user.role === "student",
    admin = user.role === "admin";
  const upcoming = (assignments.data?.assignments || [])
    .filter((a) => new Date(a.dueAt) >= new Date())
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))
    .slice(0, 4);
  const today = guidance?.plan.timezoneDate || localDay();
  return (
    <DataState resource={report}>
      <div className="overview-grid">
        <div className="overview-primary">
          <div className="overview-metrics">
            <Stat
              label={guidance ? "Study time" : "Active courses"}
              value={
                guidance
                  ? timeText(guidance.plan.recentMinutes) || "0m"
                  : stats.courses
              }
              icon={guidance ? Clock : BookOpen}
              caption={
                guidance ? "Logged in the last 7 days" : "This academic term"
              }
            />
            <Stat
              label={admin ? "Enrolled students" : "Attendance"}
              value={
                admin
                  ? stats.students
                  : stats.attendanceTotal
                    ? stats.attendance + "%"
                    : "—"
              }
              icon={admin ? Users : ClipboardCheck}
              color="teal"
              caption={
                admin
                  ? (stats.teachers || 0) + " active faculty"
                  : (stats.attendanceTotal || 0) + " recorded attendances"
              }
            />
            <Stat
              label="Average grade"
              value={stats.graded ? stats.performance + "%" : "—"}
              icon={Award}
              color="amber"
              caption={(stats.graded || 0) + " published grades"}
            />
          </div>
          <CourseShelf
            courses={data?.courses || []}
            assignments={assignments.data?.assignments}
            guidance={guidance}
            student={student}
          />
          <ActivityTracker onLogSaved={report.reload} />
          <Panel
            title="Attendance overview"
            subtitle="Your last ten recorded class days"
            action={
              <Link className="text-link" to="/analytics">
                View report <ArrowUpRight size={15} />
              </Link>
            }
          >
            <div className="chart-legend">
              <span>
                <i />
                Attendance rate
              </span>
            </div>
            {data?.trend?.length ? (
              <div className="chart-area">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={data.trend}
                    margin={{ top: 15, right: 16, left: -25, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient
                        id="attendanceGradient"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="var(--chart-line)"
                          stopOpacity={0.47}
                        />
                        <stop
                          offset="100%"
                          stopColor="var(--chart-line)"
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      vertical={false}
                      strokeDasharray="4 5"
                      stroke="var(--border)"
                    />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(d) => date(d)}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: "var(--muted)", fontSize: 11 }}
                      minTickGap={22}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => v + "%"}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: "var(--muted)", fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--panel)",
                        border: "1px solid var(--border)",
                        borderRadius: 12,
                      }}
                      labelFormatter={(d) => date(d)}
                      formatter={(v) => [v + "%", "Attendance"]}
                    />
                    <Area
                      isAnimationActive={false}
                      type="monotone"
                      dataKey="attendance"
                      stroke="var(--chart-line)"
                      strokeWidth={3}
                      fill="url(#attendanceGradient)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty
                title="Your progress starts here"
                description="Attendance trends appear after your first recorded class."
              />
            )}
          </Panel>

          {guidance && <HomePlan data={guidance} />}
          <Panel
            title="Coming up next"
            subtitle="Keep your next deadline in sight"
            action={
              <Link className="text-link" to="/assignments">
                All assignments <ArrowRight size={15} />
              </Link>
            }
          >
            {assignments.error ? (
              <ErrorBox message={assignments.error} />
            ) : upcoming.length ? (
              <div className="assignment-preview-list">
                {upcoming.map((a) => (
                  <Link
                    className="assignment-preview"
                    key={a._id}
                    to={`/assignments?open=${a._id}`}
                  >
                    <div className={`icon-box ${a.course.color}`}>
                      <FileCheck2 size={20} />
                    </div>
                    <div className="grow">
                      <h3>{a.title}</h3>
                      <p>{a.course.title}</p>
                    </div>
                    <div className="right">
                      <Badge color={a.mySubmission ? "teal" : "amber"}>
                        {a.mySubmission ? "Submitted" : "Upcoming"}
                      </Badge>
                      <small>
                        <Clock size={12} /> {date(a.dueAt)}
                      </small>
                    </div>
                    <ChevronRight size={16} />
                  </Link>
                ))}
              </div>
            ) : (
              <Empty
                title="You’re all caught up"
                description="New assignments will appear here."
              />
            )}
          </Panel>
        </div>
        <aside className="overview-rail">
          <DataState resource={timetable}>
            <DataState resource={assignments}>
              <EventCalendar
                today={today}
                slots={timetable.data?.slots || []}
                assignments={assignments.data?.assignments || []}
                plan={guidance?.plan}
                timezone={guidance?.timezone}
              />
            </DataState>
          </DataState>
          <CompletionPanel stats={stats} />
          <DataState resource={announcements}>
            {" "}
            <Panel
              title="Campus noticeboard"
              subtitle="The latest from your community"
              action={<Megaphone size={18} className="muted" />}
            >
              {(announcements.data?.announcements || [])
                .slice(0, 2)
                .map((a) => (
                  <Link
                    to="/announcements"
                    className="notice-preview"
                    key={a._id}
                  >
                    <div>
                      <Badge color={a.scope === "global" ? "violet" : "teal"}>
                        {a.scope === "global"
                          ? "Campus update"
                          : "Class update"}
                      </Badge>
                      <small>{date(a.createdAt)}</small>
                    </div>
                    <h3>{a.title}</h3>
                    <p>{a.body}</p>
                  </Link>
                ))}
              {!announcements.data?.announcements?.length && (
                <Empty
                  title="All quiet on campus"
                  description="Announcements will appear here."
                />
              )}
              <Link className="panel-footer-link" to="/announcements">
                Visit noticeboard <ArrowRight size={15} />
              </Link>
            </Panel>
          </DataState>
          {!student && (
            <Link className="btn" to={admin ? "/courses" : "/attendance"}>
              {admin ? <Plus size={17} /> : <ClipboardCheck size={17} />}{" "}
              {admin ? "Manage classes" : "Take attendance"}
            </Link>
          )}
        </aside>
      </div>
    </DataState>
  );
}
