import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { UIProvider } from "../context/UI";
import ActivityTracker, {studyHeatLevel} from "./ActivityTracker";
import LandingPage from "../pages/LandingPage";
import AuthPage from "../pages/AuthPages";
import { AuthProvider } from "../context/Auth";

const sampleData = {
  year: 2026,
  years: [2026, 2025],
  today: "2026-11-25",
  role: "student",
  days: {
    "2026-11-24": {
      date: "2026-11-24",
      studyMinutes: 75,
      studyItems: [
        { label: "Dynamic Programming Lab", minutes: 75, kind: "roadmap" },
      ],
      attendance: {
        present: 1,
        late: 0,
        absent: 1,
        excused: 0,
        total: 2,
        status: "mixed",
        records: [
          {
            courseCode: "CS201",
            courseTitle: "Data Structures",
            status: "present",
            source: "qr",
          },
          {
            courseCode: "EC204",
            courseTitle: "Digital Logic",
            status: "absent",
            source: "manual",
          },
        ],
      },
      sessions: [],
      checkpoints: 1,
      submissions: 0,
      tasksCompleted: 0,
      contributions: 2,
    },
  },
  summary: {
    totalStudyMinutes: 75,
    activeStudyDays: 1,
    presentCount: 1,
    lateCount: 0,
    absentCount: 1,
    excusedCount: 0,
    totalAttendanceRecords: 2,
    attendanceRate: 50,
    currentStreak: 1,
    longestStreak: 1,
    totalContributions: 2,
  },
};

describe("ActivityTracker and LandingPage", () => {
  it("renders GitHub-style study and attendance grid and inspects day details on click", () => {
    render(
      <UIProvider>
        <ActivityTracker previewData={sampleData} />
      </UIProvider>,
    );

    expect(screen.getByText(/1h 15m studied/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2026" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2025" })).toBeInTheDocument();

    const dayCell = screen.getByRole("button", {
      name: /Nov 24, 2026: 1h 15m studied, attendance mixed/,
    });
    fireEvent.click(dayCell);

    expect(screen.getByText("DAY ACTIVITY BREAKDOWN")).toBeInTheDocument();
    expect(screen.getByText("Dynamic Programming Lab")).toBeInTheDocument();
    expect(screen.getByText(/CS201 · Data Structures/)).toBeInTheDocument();
    expect(screen.getByText(/EC204 · Digital Logic/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Attendance" }));
    expect(screen.getByLabelText("Attendance color key")).toBeInTheDocument();
  });

  it("renders landing page sections and auth links", () => {
    render(
      <MemoryRouter>
        <UIProvider>
          <LandingPage />
        </UIProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: /Your Campus, Engineered Like/ }),
    ).toBeInTheDocument();

    expect(screen.getByText("Readiness score")).toBeInTheDocument();
    expect(screen.getByText("Job skill match")).toBeInTheDocument();
    expect(screen.getByText("Bullet point feedback")).toBeInTheDocument();
    expect(screen.queryByLabelText("Resume file")).not.toBeInTheDocument();
    expect(screen.queryByText("Example bullet review")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Systems & Full-Stack" }));
    expect(screen.getByText(/CS201 · Distributed Systems/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Faculty" }));
    expect(screen.getByText("For Faculty & Mentors")).toBeInTheDocument();

    expect(
      screen.getAllByRole("link", { name: /Create student account/i }).length,
    ).toBeGreaterThan(0);
  });

  it("resets stale auth errors and renders live password rules across auth modes", () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={["/register"]}>
        <UIProvider>
          <AuthProvider>
            <AuthPage key="register" mode="register" />
          </AuthProvider>
        </UIProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText("12+ chars")).toBeInTheDocument();
    expect(screen.getByText("Letter")).toBeInTheDocument();
    expect(screen.getByText("Number")).toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={["/login"]}>
        <UIProvider>
          <AuthProvider>
            <AuthPage key="login" mode="login" />
          </AuthProvider>
        </UIProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: /Welcome back\./ }),
    ).toBeInTheDocument();
  });
});

it("uses four increasing shades and gives completed checkpoints a green day",()=>{
  expect([0,1,29,30,60,120].map(m=>studyHeatLevel(m,null,"study"))).toEqual(["lvl-0","lvl-1","lvl-1","lvl-2","lvl-3","lvl-4"]);
  expect(studyHeatLevel(0,null,"study",1)).toBe("lvl-1");
});
