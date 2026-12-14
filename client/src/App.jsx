import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./context/Auth";
import Layout from "./components/Layout";
import { Loading, Empty, DataState } from "./components/ui";
import { AppearanceSwitch, useUI } from "./context/UI";
import { useApi } from "./lib/api";
import Intake from "./guidance/Intake";
import { Brand } from "./components/Layout";
import AuthPage from "./pages/AuthPages";
import LandingPage from "./pages/LandingPage";
import Guidance, { Overview } from "./guidance/Guidance";
import Courses from "./pages/Courses";
import Management from "./pages/Management";
import Attendance from "./pages/Attendance";
import Timetable from "./pages/Timetable";
import Assignments from "./pages/Assignments";
import Materials from "./pages/Materials";
import Messages from "./pages/Messages";
import Reports from "./pages/Reports";
import Account from "./pages/Account";
import Search from "./pages/Search";
import "./career/career.css";
import Mentor from "./workspace/Mentor";
import Tasks from "./workspace/Tasks";
import Learning from "./workspace/Learning";
const Assistant = lazy(() => import("./pages/Assistant"));
const Resumes = lazy(() => import("./career/Resumes"));
const Editor = lazy(() => import("./career/Editor"));
const Jobs = lazy(() => import("./career/Jobs"));
const Audits = lazy(() => import("./career/Audits"));
const Discussions = lazy(() => import("./career/Discussions"));
function LegacyCareer() {
  const tab = new URLSearchParams(useLocation().search).get("tab");
  return (
    <Navigate
      replace
      to={
        tab === "jobs"
          ? "/dashboard/jobs"
          : tab === "review"
            ? "/dashboard/career-intelligence"
            : "/dashboard/resumes"
      }
    />
  );
}
function CampusCommunity() {
  return ["student", "admin"].includes(useAuth().user.role) ? (
    <Discussions />
  ) : (
    <Navigate to="/classroom" replace />
  );
}
function Protected() {
  const { user, loading } = useAuth(),
    location = useLocation();
  if (loading) return <Loading />;
  if (!user)
    return (
      <Navigate
        to="/login"
        state={{ from: location.pathname + location.search }}
        replace
      />
    );
  return user.role === "student" ? <StudentEntry key={user._id} /> : <Outlet />;
}
function StudentEntry() {
  const setup = useApi("/guidance/setup");
  const { logout } = useAuth();
  const { toast } = useUI();
  if (setup.data?.complete) return <Outlet />;
  return (
    <main className="setup-page">
      <header>
        <Brand />
        <div className="setup-controls">
          <AppearanceSwitch />
          <button
            onClick={() =>
              logout().catch(() =>
                toast("Sign-out failed. Please try again.", "error"),
              )
            }
          >
            Sign out
          </button>
        </div>
      </header>
      <DataState resource={setup}>
        {setup.data && (
          <Intake
            catalog={setup.data.catalog}
            profile={setup.data.profile}
            onSaved={() => setup.setData({ complete: true })}
          />
        )}
      </DataState>
    </main>
  );
}
function StudentOnly() {
  return useAuth().user.role === "student" ? (
    <Outlet />
  ) : (
    <Navigate to="/classroom" replace />
  );
}
function AdminOnly() {
  const { user } = useAuth();
  return user.role === "admin" ? (
    <Outlet />
  ) : (
    <Navigate to="/classroom" replace />
  );
}
export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<AuthPage key="login" />} />
        <Route
          path="/register"
          element={<AuthPage key="register" mode="register" />}
        />
        <Route
          path="/forgot-password"
          element={<AuthPage key="forgot" mode="forgot" />}
        />
        <Route
          path="/reset-password"
          element={<AuthPage key="reset" mode="reset" />}
        />
        <Route path="/" element={<LandingPage />} />
        <Route element={<Protected />}>
          <Route element={<Layout />}>
            <Route path="classroom" element={<Overview />} />
            <Route path="dashboard/community" element={<CampusCommunity />} />
            <Route path="guidance" element={<Guidance />} />
            <Route element={<StudentOnly />}>
              <Route path="career" element={<LegacyCareer />} />
              <Route path="dashboard/resumes" element={<Resumes />} />
              <Route path="editor/:resumeId" element={<Editor />} />
              <Route path="dashboard/jobs" element={<Jobs />} />
              <Route
                path="dashboard/career-intelligence"
                element={<Audits />}
              />
              <Route path="mentor" element={<Mentor />} />
              <Route path="coach" element={<Mentor coach />} />
              <Route path="learning" element={<Learning />} />
              <Route path="tasks" element={<Tasks />} />
              <Route
                path="community"
                element={<Navigate to="/dashboard/community" replace />}
              />
            </Route>
            <Route path="courses" element={<Courses />} />
            <Route path="attendance" element={<Attendance />} />
            <Route path="timetable" element={<Timetable />} />
            <Route path="assignments" element={<Assignments />} />
            <Route path="materials" element={<Materials />} />
            <Route path="results" element={<Reports results />} />
            <Route path="analytics" element={<Reports />} />
            <Route path="announcements" element={<Messages />} />
            <Route path="notifications" element={<Messages notifications />} />
            <Route path="profile" element={<Account />} />
            <Route path="settings" element={<Account settings />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="search" element={<Search />} />
            <Route element={<AdminOnly />}>
              <Route path="people" element={<Management kind="people" />} />
              <Route
                path="classrooms"
                element={<Management kind="classrooms" />}
              />
              <Route
                path="departments"
                element={<Management kind="departments" />}
              />
            </Route>
            <Route
              path="*"
              element={
                <Empty
                  title="This page has moved"
                  description="Choose a page from the sidebar to continue."
                />
              }
            />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
