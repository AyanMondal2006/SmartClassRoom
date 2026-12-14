import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  BookOpen,
  Bot,
  BriefcaseBusiness,
  CalendarCheck2,
  CheckCircle2,
  Code2,
  Compass,
  Cpu,
  Flame,
  Lock,
  QrCode,
  Rocket,
  ShieldCheck,
  Sparkles,
  Terminal,
  Users,
} from "lucide-react";
import { Brand } from "../components/Layout";
import { DeepCosmosCanvas, OrbitalSphereCanvas } from "../components/TechArtworks";
import ActivityTracker from "../components/ActivityTracker";
import ResumeFeatures from "../career/ResumeFeatures";

function buildPreviewActivity(year = 2026) {
  const days = {};
  const courses = [
    { code: "AE301", title: "Orbital Mechanics & Propulsion" },
    { code: "EC204", title: "Embedded Systems & VHDL" },
    { code: "CS201", title: "Algorithms & Distributed Systems" },
  ];
  const topics = [
    "CubeSat Telemetry Packet Parser",
    "Verilog Finite State Machines",
    "Graph Shortest Path & Dijkstra",
    "Flight Control PID Tuning",
    "React Mission Dashboard Build",
  ];
  const d = new Date(Date.UTC(year, 0, 1, 12));
  const limit = year === 2026 ? 330 : 365;
  const seedShift = year === 2026 ? 0 : 7;
  let totalStudyMinutes = 0,
    activeStudyDays = 0,
    presentCount = 0,
    absentCount = 0,
    totalAttendanceRecords = 0,
    totalContributions = 0;

  for (let i = 0; i < limit; i++) {
    const iso = d.toISOString().slice(0, 10);
    const dow = d.getUTCDay();
    const wave = ((i + seedShift) * 17 + dow * 11) % 29;
    const studied =
      (year === 2025 || i > 45) && wave > 10
        ? wave > 24
          ? 135
          : wave > 19
            ? 80
            : wave > 14
              ? 45
              : 25
        : 0;
    const hasClass = (year === 2025 || i > 50) && [1, 3, 5].includes(dow) && i % 4 !== 0;
    const isAbsent = hasClass && (i + seedShift) % 19 === 0;
    const attStatus = hasClass ? (isAbsent ? "absent" : "present") : null;

    if (studied > 0 || hasClass) {
      totalStudyMinutes += studied;
      if (studied > 0) activeStudyDays += 1;
      if (hasClass) {
        totalAttendanceRecords += 1;
        if (isAbsent) absentCount += 1;
        else presentCount += 1;
      }
      totalContributions += (studied > 0 ? 1 : 0) + (hasClass && !isAbsent ? 1 : 0);
      const c = courses[i % courses.length];
      days[iso] = {
        date: iso,
        studyMinutes: studied,
        studyItems:
          studied > 0
            ? [
                {
                  label: topics[i % topics.length],
                  minutes: studied,
                  kind: "roadmap",
                },
              ]
            : [],
        attendance: {
          present: hasClass && !isAbsent ? 1 : 0,
          late: 0,
          absent: isAbsent ? 1 : 0,
          excused: 0,
          total: hasClass ? 1 : 0,
          status: attStatus,
          records: hasClass
            ? [
                {
                  courseCode: c.code,
                  courseTitle: c.title,
                  status: attStatus,
                  source: i % 2 === 0 ? "qr" : "manual",
                },
              ]
            : [],
        },
        sessions: [],
        checkpoints: wave > 25 ? 1 : 0,
        submissions: 0,
        tasksCompleted: 0,
        contributions: (studied > 0 ? 1 : 0) + (hasClass && !isAbsent ? 1 : 0),
      };
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }

  return {
    year,
    years: [2026, 2025],
    today: year === 2026 ? "2026-11-26" : "2025-12-31",
    role: "student",
    days,
    summary: {
      totalStudyMinutes,
      activeStudyDays,
      presentCount,
      lateCount: 0,
      absentCount,
      excusedCount: 0,
      totalAttendanceRecords,
      attendanceRate: totalAttendanceRecords
        ? Math.round((presentCount / totalAttendanceRecords) * 100)
        : 0,
      currentStreak: year === 2026 ? 9 : 14,
      longestStreak: year === 2026 ? 21 : 18,
      totalContributions,
    },
  };
}

const preview2026 = buildPreviewActivity(2026);
const preview2025 = buildPreviewActivity(2025);
const previewData = {
  ...preview2026,
  byYear: { 2026: preview2026, 2025: preview2025 },
};

const heroTracks = {
  aerospace: {
    label: "Space & Embedded",
    course: "EC204 · Avionics & Verilog RTL",
    streak: "14d",
    hours: "18h 40m",
    attendance: "95%",
    blocks: [
      ["45m", "STM32 Telemetry Interrupts", "Active"],
      ["30m", "Orbital Mechanics Assignment #3", "Due Thu"],
      ["25m", "NPTEL Embedded Systems Review", "Queued"],
    ],
  },
  software: {
    label: "Systems & Full-Stack",
    course: "CS201 · Distributed Systems",
    streak: "21d",
    hours: "22h 15m",
    attendance: "92%",
    blocks: [
      ["45m", "Graph BFS & Shortest Path (LeetCode)", "Active"],
      ["30m", "REST API Security Lab Submission", "Due Fri"],
      ["30m", "Docker & CI Pipeline Checkpoint", "Queued"],
    ],
  },
  ai: {
    label: "AI & Data Science",
    course: "AI302 · Neural Control Models",
    streak: "11d",
    hours: "16h 10m",
    attendance: "94%",
    blocks: [
      ["45m", "Kalman Filter & State Estimation", "Active"],
      ["30m", "Dataset Validation Report", "Due Wed"],
      ["25m", "MIT Engineering Feed Review", "Queued"],
    ],
  },
};

const roleShowcase = {
  student: {
    title: "For Students & Builders",
    desc: "Turn classes, late-night study sprints, and coding practice into measurable momentum.",
    points: [
      "Adaptive weekly study planner synced around assignment deadlines",
      "365-day GitHub-style study minutes & attendance heatmap",
      "60-second QR attendance check-in & personal timetable",
      "ATS resume analyzer, LeetCode/CodeChef links, and AI study mentor",
    ],
  },
  teacher: {
    title: "For Faculty & Mentors",
    desc: "Run crisp classes without spreadsheet overhead — with real-time attendance & grading.",
    points: [
      "Generate rotating 60-second QR attendance codes in one click",
      "Publish draft or final grades with rich written feedback",
      "Share course materials & study notes indexed for AI assistance",
      "View per-subject attendance trends and teaching session activity",
    ],
  },
  admin: {
    title: "For Campus Administrators",
    desc: "Conflict-aware campus scheduling and complete visibility across departments.",
    points: [
      "Automatic room, faculty, capacity, and student conflict detection",
      "Manage departments, classrooms, enrollments, and staff accounts",
      "Campus-wide announcements and role-targeted notifications",
      "Instant CSV exports and strict role-based data isolation",
    ],
  },
};

export default function LandingPage() {
  const [heroTrack, setHeroTrack] = useState("aerospace");
  const [roleTab, setRoleTab] = useState("student");
  const activeTrack = heroTracks[heroTrack];
  const activeRole = roleShowcase[roleTab];

  return (
    <div className="nx-landing">
      <header className="nx-nav">
        <Brand />
        <nav className="nx-nav-links" aria-label="Landing navigation">
          <a href="#features">Features</a>
          <a href="#tracker">Study Pulse</a>
          <a href="#roles">Campus</a>
        </nav>
        <div className="nx-nav-actions">
          <Link to="/login" className="nx-link-btn">
            Sign in
          </Link>
          <Link to="/register" className="btn nx-primary-btn">
            Launch workspace <ArrowRight size={15} />
          </Link>
        </div>
      </header>

      {/* Full-Viewport Cosmic Hero + Live Product Mission Console */}
      <section className="nx-hero" id="top">
        <DeepCosmosCanvas className="nx-hero-canvas" showLimb />
        <div className="nx-hero-inner">
          <div className="nx-badge-pill">
            <span className="nx-pulse-dot" />
            <span>STUDENT TECH &amp; SPACE LAB · MISSION CONTROL</span>
          </div>

          <h1>
            Your Campus, Engineered Like <span>Mission Control.</span>
          </h1>
          <p className="nx-hero-sub">
            Unify your college courses, 60-second QR attendance, adaptive
            coding &amp; hardware roadmaps, and GitHub-style study tracking in
            one fast workspace built for curious innovators.
          </p>

          <div className="nx-hero-ctas">
            <Link to="/dashboard/resumes" className="btn nx-primary-btn lg">Build my resume</Link>
            <a href="#resume-check" className="btn nx-ghost-btn lg">Explore resume analysis</a>
            <Link to="/register" className="btn nx-primary-btn lg">
              Create student account <ArrowRight size={17} />
            </Link>
            <Link to="/login" className="btn nx-ghost-btn lg">
              Sign in to workspace
            </Link>
          </div>

          {/* Interactive Live Product Preview Console */}
          <div className="nx-console" aria-label="Interactive workspace preview">
            <div className="nx-console-bar">
              <div className="nx-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
              <span className="nx-url">Example student workspace</span>
              <div className="nx-track-pills" role="tablist" aria-label="Preview track">
                {Object.entries(heroTracks).map(([k, item]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={heroTrack === k}
                    className={heroTrack === k ? "active" : ""}
                    onClick={() => setHeroTrack(k)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="nx-console-body">
              <div className="nx-console-kpis">
                <div>
                  <small>STUDY LOGGED (7D)</small>
                  <strong>{activeTrack.hours}</strong>
                </div>
                <div>
                  <small>ACTIVE STREAK</small>
                  <strong className="gold">{activeTrack.streak}</strong>
                </div>
                <div>
                  <small>ATTENDANCE</small>
                  <strong className="mint">{activeTrack.attendance}</strong>
                </div>
                <div>
                  <small>CURRENT FOCUS</small>
                  <strong className="cyan">{activeTrack.course}</strong>
                </div>
              </div>

              <div className="nx-console-grid">
                <div className="nx-console-plan">
                  <div className="nx-console-head">
                    <span>
                      <Rocket size={14} /> TODAY’S SPRINT QUEUE
                    </span>
                    <small>Adaptive schedule</small>
                  </div>
                  {activeTrack.blocks.map(([mins, title, status]) => (
                    <div className="nx-sprint-row" key={title}>
                      <span className="nx-min-pill">{mins}</span>
                      <strong>{title}</strong>
                      <span className="nx-status-chip">{status}</span>
                    </div>
                  ))}
                </div>

                <div className="nx-console-orbit">
                  <OrbitalSphereCanvas size={172} />
                  <div className="nx-orbit-caption">
                    <span>ORBITAL SYNC</span>
                    <strong>All deadlines &amp; labs tracked</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ResumeFeatures />
      {/* Modern Bento Feature Grid */}
      <section className="nx-section" id="features">
        <div className="nx-section-head">
          <span className="nx-kicker">SYSTEM CAPABILITIES</span>
          <h2>Everything a builder needs from Year 1 to launch.</h2>
          <p>
            No clutter, no static spreadsheets. Real tools wired directly into
            your classes, projects, and technical goals.
          </p>
        </div>

        <div className="nx-bento">
          {/* Bento Card 1: Adaptive Roadmaps (Wide) */}
          <article className="nx-card span-2">
            <div className="nx-card-copy">
              <span className="nx-card-tag">
                <Compass size={14} /> ADAPTIVE FLIGHT PLAN
              </span>
              <h3>Roadmaps that flex around real class deadlines</h3>
              <p>
                Select your branch, existing skills, and weekly hours. When an
                assignment deadline drops or a quiz score needs work, your
                weekly study plan automatically rebalances itself.
              </p>
            </div>
            <div className="nx-card-demo roadmap-demo" aria-hidden="true">
              <div className="demo-node done">
                <CheckCircle2 size={15} />
                <div>
                  <strong>Digital Logic &amp; Gates</strong>
                  <small>Passed · Saved to project notebook</small>
                </div>
                <span>100%</span>
              </div>
              <div className="demo-node active">
                <Cpu size={15} />
                <div>
                  <strong>Verilog RTL &amp; State Machines</strong>
                  <small>In progress · 35m remaining this week</small>
                </div>
                <span>65%</span>
              </div>
              <div className="demo-node locked">
                <Lock size={15} />
                <div>
                  <strong>FPGA Timing &amp; Verification</strong>
                  <small>Unlocks after checkpoint</small>
                </div>
                <span>Next</span>
              </div>
            </div>
          </article>

          {/* Bento Card 2: 60s QR Attendance */}
          <article className="nx-card">
            <div className="nx-card-copy">
              <span className="nx-card-tag">
                <QrCode size={14} /> VERIFIED PRESENCE
              </span>
              <h3>60-second QR check-in</h3>
              <p>
                Signed, rotating QR codes verify class presence instantly and
                feed your live subject attendance ledger.
              </p>
            </div>
            <div className="nx-card-demo qr-demo" aria-hidden="true">
              <div className="qr-ring">
                <QrCode size={34} />
              </div>
              <div className="qr-bars">
                <div>
                  <span>AE301 · Propulsion</span>
                  <b>96%</b>
                </div>
                <i style={{ "--w": "96%" }} />
                <div>
                  <span>EC204 · Embedded</span>
                  <b>91%</b>
                </div>
                <i style={{ "--w": "91%" }} />
              </div>
            </div>
          </article>

          {/* Bento Card 3: Coding & Career Launchpad */}
          <article className="nx-card">
            <div className="nx-card-copy">
              <span className="nx-card-tag">
                <BriefcaseBusiness size={14} /> CAREER LAUNCHPAD
              </span>
              <h3>Coding profiles &amp; ATS resume</h3>
              <p>
                Connect LeetCode &amp; CodeChef, build resumes from your
                completed projects, and match skills to live openings.
              </p>
            </div>
            <div className="nx-card-demo career-demo" aria-hidden="true">
              <div className="career-pills">
                <span>
                  <Code2 size={13} /> LeetCode
                </span>
                <span>
                  <Terminal size={13} /> CodeChef
                </span>
                <span className="gold">
                  <Award size={13} /> 92% ATS
                </span>
              </div>
              <div className="career-match">
                <small>TOP SKILL MATCH</small>
                <strong>Firmware &amp; Flight Software Intern</strong>
                <p>Matched: C/C++, Verilog, RTOS, Git</p>
              </div>
            </div>
          </article>

          {/* Bento Card 4: AI Study Mentor & Coach (Wide) */}
          <article className="nx-card span-2">
            <div className="nx-card-copy">
              <span className="nx-card-tag">
                <Bot size={14} /> GROUNDED AI LAB
              </span>
              <h3>AI study mentor, syllabus scanner &amp; English coach</h3>
              <p>
                Ask questions grounded strictly in your course notes, convert a
                syllabus photo into scheduled study tasks, summarize lecture
                videos, and practice technical speaking.
              </p>
            </div>
            <div className="nx-card-demo ai-demo" aria-hidden="true">
              <div className="ai-bubble user">
                Explain Hohmann transfer delta-v from Lecture 5 notes
              </div>
              <div className="ai-bubble bot">
                <Sparkles size={14} />
                <div>
                  <strong>Study Assistant · Grounded in AE301 Notes</strong>
                  <p>
                    A Hohmann transfer uses two tangent engine burns: Δv₁ enters
                    the elliptical transfer orbit at periapsis, and Δv₂
                    circularizes at apoapsis...
                  </p>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* GitHub-Style Activity Heatmap Section */}
      <section className="nx-section" id="tracker">
        <div className="nx-section-head">
          <span className="nx-kicker">
            <Flame size={13} /> 365-DAY FLIGHT RECORDER
          </span>
          <h2>Track how much you study &amp; every class you attend.</h2>
          <p>
            Every study sprint, completed milestone, and verified attendance
            record lights up your personal year grid — just like GitHub commits.
            Click any square below to inspect the day.
          </p>
        </div>

        <div className="nx-tracker-shell">
          <ActivityTracker previewData={previewData} />
        </div>
      </section>

      {/* Role Switcher Section */}
      <section className="nx-section" id="roles">
        <div className="nx-roles-box">
          <div className="nx-roles-left">
            <span className="nx-kicker">
              <Users size={13} /> DESIGNED FOR THE WHOLE CAMPUS
            </span>
            <h2>Built around how real colleges run.</h2>
            <div className="nx-role-tabs" role="tablist" aria-label="Campus roles">
              {[
                ["student", "Students"],
                ["teacher", "Faculty"],
                ["admin", "Administrators"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={roleTab === id}
                  className={roleTab === id ? "active" : ""}
                  onClick={() => setRoleTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="nx-roles-right">
            <h3>{activeRole.title}</h3>
            <p>{activeRole.desc}</p>
            <ul>
              {activeRole.points.map((pt) => (
                <li key={pt}>
                  <ShieldCheck size={16} />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Final Liftoff CTA */}
      <section className="nx-final">
        <DeepCosmosCanvas className="nx-final-canvas" showLimb={false} />
        <div className="nx-final-inner">
          <span className="nx-kicker">READY FOR LIFTOFF</span>
          <h2>Start tracking your craft today.</h2>
          <p>
            Create a student account in seconds, or sign in with your college
            credentials.
          </p>
          <div className="nx-hero-ctas">
            <Link to="/register" className="btn nx-primary-btn lg">
              Create student account <ArrowRight size={17} />
            </Link>
            <Link to="/login" className="btn nx-ghost-btn lg">
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <footer className="nx-footer">
        <div>
          <Brand />
          <p>
            Connected campus workspace, GitHub-grade study pulse, and adaptive
            engineering roadmaps.
          </p>
        </div>
        <div className="nx-footer-cols">
          <div>
            <h4>Explore</h4>
            <a href="#features">Features</a>
            <a href="#tracker">Study &amp; attendance graph</a>
            <a href="#roles">Campus roles</a>
          </div>
          <div>
            <h4>Account</h4>
            <Link to="/login">Sign in</Link>
            <Link to="/register">Create student account</Link>
            <Link to="/forgot-password">Reset password</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
