import { useState, useEffect } from "react";
import {
  NavLink,
  Link,
  Outlet,
  useNavigate,
  useLocation,
} from "react-router-dom";
import {
  PanelLeftClose,
  PanelLeftOpen,
  BriefcaseBusiness,
  Mic,
  ListChecks,
  Library,
  MessagesSquare,
  Bot,
  GraduationCap,
  Compass,
  LayoutDashboard,
  BookOpen,
  ClipboardCheck,
  CalendarDays,
  FilePenLine,
  FolderOpen,
  ChartNoAxesCombined,
  Megaphone,
  Users,
  Building2,
  Network,
  Award,
  Sparkles,
  Settings,
  LogOut,
  Bell,
  Search,
  Sun,
  Moon,
  Menu,
  UserRound,
  X,
  ArrowUpRight,
} from "lucide-react";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import { useApi, errorMessage } from "../lib/api";
import { initials } from "../lib/format";
import Chat from "../career/Chat";
export function Brand({to="/"} = {}) {
  return (
    <Link to={to} className="brand" aria-label="SmartClassroom home">
      <span className="brand-icon">
        <GraduationCap size={26} />
      </span>
      <span>
        smart<span className="brand-light">classroom</span>
      </span>
    </Link>
  );
}
export default function Layout() {
  const { user, logout } = useAuth(),
    { theme, toggleTheme, toast } = useUI();
  const [mobile, setMobile] = useState(false),
    [query, setQuery] = useState(""),
    [compact, setCompact] = useState(
      () => localStorage.getItem("sc-compact") === "1",
    );
  const navigate = useNavigate(),
    location = useLocation(),
    notifications = useApi("/notifications");
  useEffect(() => {
    setMobile(false);
    notifications.reload();
  }, [location.pathname]);
  useEffect(() => {
    if (user.role !== "student") return;
    const timer = setInterval(() => {
      if (!document.hidden) notifications.reload();
    }, 120000);
    return () => clearInterval(timer);
  }, [user.role, notifications.reload]);
  const nav = [
    ["/classroom", LayoutDashboard, "Overview"],
    ["/profile", UserRound, "My profile"],
    ...(user.role === "student" ? [["/guidance", Compass, "My roadmap"]] : []),
    ["/courses", BookOpen, "Courses"],
    ["/attendance", ClipboardCheck, "Attendance"],
    ["/timetable", CalendarDays, "Timetable"],
    ["/assignments", FilePenLine, "Assignments"],
    ["/materials", FolderOpen, "Learning materials"],
    ["/results", Award, "Results & grades"],
  ];
  const studentNav =
    user.role === "student"
      ? [
          ["/dashboard/resumes", FilePenLine, "Resumes"],
          ["/dashboard/jobs", BriefcaseBusiness, "Job board"],
          ["/dashboard/community", MessagesSquare, "Community"],
          ["/dashboard/career-intelligence", ChartNoAxesCombined, "Career intelligence"],
          ["/mentor", Bot, "Study mentor"],
          ["/coach", Mic, "English coach"],
          ["/learning", Library, "Learning library"],
          ["/tasks", ListChecks, "Goals & tasks"],
        ]
      : [];
  const admin = [
    ["/people", Users, "People"],
    ["/classrooms", Building2, "Classrooms"],
    ["/departments", Network, "Departments"],
    ["/dashboard/community", MessagesSquare, "Community moderation"],
  ];
  return (
    <div className={"app-layout" + (compact ? " compact" : "")}>
      {mobile && (
        <div className="sidebar-scrim" onClick={() => setMobile(false)} />
      )}
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <div className="sidebar-brand">
          <Brand to="/classroom"/>
          <button
            className="mobile-close icon-button"
            onClick={() => setMobile(false)}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>
        <nav>
          <p className="nav-label">WORKSPACE</p>
          {nav.map(([path, Icon, label]) => (
            <NavLink end key={path} to={path} title={label} aria-label={label}>
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
          {studentNav.length > 0 && <p className="nav-label">STUDENT TOOLS</p>}
          {studentNav.map(([path, Icon, label]) => (
            <NavLink key={path} to={path} title={label} aria-label={label}>
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
          {user.role === "admin" && (
            <>
              <p className="nav-label">CAMPUS MANAGEMENT</p>
              {admin.map(([path, Icon, label]) => (
                <NavLink key={path} to={path} title={label} aria-label={label}>
                  <Icon size={19} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </>
          )}
          <p className="nav-label">CONNECT & GROW</p>
          {[
            ["/announcements", Megaphone, "Announcements"],
            ["/analytics", ChartNoAxesCombined, "Reports & analytics"],
            ["/assistant", Sparkles, "Study assistant"],
          ].map(([path, Icon, label]) => (
            <NavLink key={path} to={path} title={label} aria-label={label}>
              <Icon size={19} />
              <span>{label}</span>
              {path === "/assistant" && <span className="tiny-label">AI</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <NavLink to="/settings" title="Settings" aria-label="Settings">
            <Settings size={19} />
            <span>Settings</span>
          </NavLink>
          <div className="sidebar-user">
            <Link
              to="/profile"
              className="user-ident"
              title="Profile"
              aria-label="Profile"
            >
              <span className="avatar">
                {user.photo ? (
                  <img src={user.photo} alt="" />
                ) : (
                  initials(user.name)
                )}
              </span>
              <span>
                <strong>{user.name}</strong>
                <small title={user.email}>{user.email}</small>
              </span>
            </Link>
            <button
              className="icon-button"
              aria-label="Sign out"
              onClick={async () => {
                try {
                  await logout();
                  navigate("/login");
                } catch (e) {
                  toast(errorMessage(e), "error");
                }
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-layout">
        <header className="topbar">
          <div className="top-left">
            <button
              className="menu-button icon-button"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>
            <button
              type="button"
              className="desktop-toggle icon-button"
              aria-expanded={!compact}
              aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => {
                localStorage.setItem("sc-compact", compact ? "0" : "1");
                setCompact(!compact);
              }}
            >
              {compact ? (
                <PanelLeftOpen size={19} />
              ) : (
                <PanelLeftClose size={19} />
              )}
            </button>
            {location.pathname === "/classroom" ? (
              <div className="overview-greeting">
                <h1>
                  {user.role === "student"
                    ? `Mission control · ${user.name.split(" ")[0]}`
                    : `Hello, ${user.name.split(" ")[0]}!`}
                </h1>
                <p>
                  {new Intl.DateTimeFormat(undefined, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  }).format(new Date())}
                  {user.role === "student" ? " · Ready to build" : ""}
                </p>
              </div>
            ) : (
              <>
                <span>Workspace</span>
                <span className="breadcrumb-slash">/</span>
                <strong>
                  {[
                    ...nav,
                    ...admin,
                    ...studentNav,
                    ["/announcements", null, "Announcements"],
                    ["/analytics", null, "Reports & analytics"],
                    ["/assistant", null, "Study assistant"],
                  ].find((n) => n[0] === location.pathname)?.[2] ||
                    "My account"}
                </strong>
              </>
            )}
          </div>
          <div className="top-actions">
            <form
              className="global-search"
              onSubmit={(e) => {
                e.preventDefault();
                navigate(`/search?q=${encodeURIComponent(query)}`);
              }}
            >
              <Search size={17} />
              <input
                aria-label="Search workspace"
                placeholder="Search your workspace…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <kbd>↵</kbd>
            </form>
            <button
              className="icon-button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <Link
              to="/notifications"
              className="icon-button notification-bell"
              aria-label="Notifications"
            >
              <Bell size={20} />
              {notifications.data?.unread > 0 && <span />}
            </Link>
            <Link
              to="/profile"
              className="avatar small"
              aria-label="Your profile"
            >
              {user.photo ? (
                <img src={user.photo} alt="" />
              ) : (
                initials(user.name)
              )}
            </Link>
          </div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
        {user.role==="student" && <Chat/>}
        <footer className="app-footer">
          <span>SmartClassroom</span>
          <Link to="/settings">
            Workspace settings <ArrowUpRight size={13} />
          </Link>
        </footer>
      </div>
    </div>
  );
}
