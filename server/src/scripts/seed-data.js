import bcrypt from "bcrypt";
import mongoose from "mongoose";
import * as M from "../models/index.js";
export async function seedDemo(password) {
  if (!password || password.length < 12)
    throw new Error("Set DEMO_PASSWORD to at least 12 characters.");
  for (const model of Object.values(M.models))
    if (
      ![M.SystemLock, M.FeedState, M.CareerItem].includes(model) &&
      (await model.exists({}))
    )
      throw new Error(
        "Seed refused: use a new, empty database. Existing data is never deleted.",
      );
  const passwordHash = await bcrypt.hash(password, 12);
  let result;
  await mongoose.connection.transaction(async (session) => {
    const create = (Model, data) =>
      Model.create(data, { session, ordered: true });
    const departments = await create(M.Department, [
      { name: "Electronics & Communication", code: "ECE" },
      { name: "Computer Science & Engineering", code: "CSE" },
      { name: "Applied Sciences", code: "AS" },
    ]);
    const rooms = await create(M.Classroom, [
      {
        name: "A-201",
        building: "Academic Block A",
        capacity: 60,
        type: "Lecture hall",
      },
      {
        name: "Innovation Lab",
        building: "Technology Block",
        capacity: 30,
        type: "Laboratory",
      },
      {
        name: "B-104",
        building: "Academic Block B",
        capacity: 45,
        type: "Seminar room",
      },
    ]);
    const names = [
      "Ayan Mondal",
      "Priya Sharma",
      "Arjun Sen",
      "Ananya Das",
      "Rohan Gupta",
      "Ishita Roy",
      "Dev Patel",
      "Meera Nair",
      "Kunal Bose",
      "Sneha Ghosh",
      "Aditya Rao",
      "Tara Mukherjee",
    ];
    const [admin, ...people] = await create(M.User, [
      {
        name: "Campus Administrator",
        email: "admin@smartclassroom.demo",
        passwordHash,
        role: "admin",
      },
      {
        name: "Dr. Maya Sen",
        email: "teacher@smartclassroom.demo",
        passwordHash,
        role: "teacher",
      },
      {
        name: "Prof. Arjun Mehta",
        email: "arjun.mehta@smartclassroom.demo",
        passwordHash,
        role: "teacher",
      },
      {
        name: "Dr. Neha Rao",
        email: "neha.rao@smartclassroom.demo",
        passwordHash,
        role: "teacher",
      },
      ...names.map((name, i) => ({
        name,
        email:
          i === 0
            ? "student@smartclassroom.demo"
            : `student${i + 1}@smartclassroom.demo`,
        passwordHash,
        role: "student",
      })),
    ]);
    const teachers = people.slice(0, 3),
      students = people.slice(3);
    await create(
      M.TeacherProfile,
      teachers.map((u, i) => ({
        user: u._id,
        employeeId: `FAC-00${i + 1}`,
        department: departments[i % 2]._id,
      })),
    );
    await create(
      M.StudentProfile,
      students.map((u, i) => ({
        user: u._id,
        rollNumber: `ECE-2026-${String(i + 1).padStart(3, "0")}`,
        department: departments[0]._id,
        semester: 3,
      })),
    );
    const now = new Date(),
      year = now.getUTCFullYear();
    const courses = await create(
      M.Course,
      [
        {
          title: "Digital System Design",
          code: "ECE-203",
          teacher: teachers[0]._id,
          color: "violet",
        },
        {
          title: "Data Structures & Algorithms",
          code: "CS-201",
          teacher: teachers[1]._id,
          color: "blue",
        },
        {
          title: "Signals & Systems",
          code: "ECE-205",
          teacher: teachers[0]._id,
          color: "teal",
        },
        {
          title: "Network Theory",
          code: "ECE-201",
          teacher: teachers[2]._id,
          color: "amber",
        },
      ].map((c) => ({
        ...c,
        term: `Autumn ${year}`,
        section: "ECE · A",
        department: departments[0]._id,
        credits: 3,
        description:
          "Explore the fundamentals through lectures, guided practice, and hands-on assignments.",
      })),
    );
    await create(
      M.Enrollment,
      courses.flatMap((c) =>
        students.map((s) => ({
          course: c._id,
          student: s._id,
          enrolledAt: new Date(now.getTime() - 50 * 86400000),
        })),
      ),
    );
    await create(
      M.TimetableSlot,
      [
        {
          course: courses[0]._id,
          teacher: teachers[0]._id,
          classroom: rooms[0]._id,
          day: 1,
          startMinute: 540,
          endMinute: 600,
        },
        {
          course: courses[1]._id,
          teacher: teachers[1]._id,
          classroom: rooms[1]._id,
          day: 1,
          startMinute: 630,
          endMinute: 720,
        },
        {
          course: courses[2]._id,
          teacher: teachers[0]._id,
          classroom: rooms[0]._id,
          day: 2,
          startMinute: 600,
          endMinute: 660,
        },
        {
          course: courses[3]._id,
          teacher: teachers[2]._id,
          classroom: rooms[2]._id,
          day: 2,
          startMinute: 690,
          endMinute: 750,
        },
        {
          course: courses[0]._id,
          teacher: teachers[0]._id,
          classroom: rooms[1]._id,
          day: 4,
          startMinute: 540,
          endMinute: 630,
        },
        {
          course: courses[1]._id,
          teacher: teachers[1]._id,
          classroom: rooms[0]._id,
          day: 5,
          startMinute: 600,
          endMinute: 690,
        },
      ].map((s) => ({
        ...s,
        validFrom: `${year}-01-01`,
        validTo: `${year}-12-31`,
      })),
    );
    for (let day = 1; day <= 10; day++)
      for (let ci = 0; ci < courses.length; ci++) {
        const c = courses[ci];
        const [as] = await create(M.AttendanceSession, [
          {
            course: c._id,
            date: new Date(now.getTime() - day * 86400000)
              .toISOString()
              .slice(0, 10),
            createdBy: c.teacher,
            roster: students.map((s) => s._id),
            closed: true,
          },
        ]);
        await create(
          M.AttendanceRecord,
          students.map((s, i) => ({
            session: as._id,
            course: c._id,
            student: s._id,
            status:
              (day + i + ci) % 9 === 0
                ? "absent"
                : (day + i) % 13 === 0
                  ? "late"
                  : "present",
            source: "manual",
            markedBy: c.teacher,
          })),
        );
      }
    const assignmentNames = [
      "Combinational circuit design",
      "Stacks, queues & applications",
      "Fourier series problem set",
      "Circuit analysis lab report",
    ];
    const assignments = await create(
      M.Assignment,
      courses.map((c, i) => ({
        course: c._id,
        title: assignmentNames[i],
        description: [
          "Design a 4-bit magnitude comparator. Include a truth table, minimized Boolean expressions and circuit diagram.",
          "Implement a stack and a circular queue. Analyze time complexity and explain two applications.",
          "Find Fourier series coefficients for periodic waveforms. Show each integration step and comment on symmetry.",
          "Apply Thevenin’s theorem to a two-loop circuit. Verify calculations with a simulation.",
        ][i],
        dueAt: new Date(now.getTime() + (i + 2) * 86400000),
        maxPoints: 100,
        createdBy: c.teacher,
      })),
    );
    const past = await create(
      M.Assignment,
      courses.map((c, i) => ({
        course: c._id,
        title: `${["Boolean algebra", "Complexity analysis", "Signal classification", "Kirchhoff’s laws"][i]} — practice`,
        description: "Complete the practice exercises, explaining each step.",
        dueAt: new Date(now.getTime() - 2 * 86400000),
        maxPoints: 100,
        createdBy: c.teacher,
      })),
    );
    for (let ai = 0; ai < past.length; ai++)
      for (let si = 0; si < students.length; si++) {
        if ((si + ai) % 7 === 6) continue;
        const a = past[ai];
        const [s] = await create(M.Submission, [
          {
            assignment: a._id,
            course: a.course,
            student: students[si]._id,
            text: "Completed all exercises with worked solutions and reflection.",
            submittedAt: new Date(now.getTime() - 3 * 86400000),
            late: false,
          },
        ]);
        await create(M.Grade, [
          {
            submission: s._id,
            assignment: a._id,
            course: a.course,
            student: students[si]._id,
            score: 72 + ((si * 3 + ai * 5) % 27),
            feedback:
              "Clear reasoning and organized work. Check intermediate calculations and label diagrams.",
            published: true,
            gradedBy: courses[ai].teacher,
          },
        ]);
      }
    const notes = [
      [
        "Logic gates & Boolean algebra",
        "Boolean algebra uses 0 and 1. AND outputs 1 when both inputs are 1. OR outputs 1 when at least one input is 1. NOT inverts its input. De Morgan’s laws: NOT(A AND B) = NOT A OR NOT B; NOT(A OR B) = NOT A AND NOT B. Karnaugh maps simplify Boolean expressions by grouping adjacent minterms in powers of two.",
      ],
      [
        "A practical guide to data structures",
        "A stack is last-in, first-out. A queue is first-in, first-out. Linked-list insertion is O(1) when the insertion position is known. Binary search on a sorted array is O(log n). A balanced binary search tree supports O(log n) lookup, insertion and deletion.",
      ],
      [
        "Understanding signals and systems",
        "An LTI system is linear and time-invariant. Output is convolution of input with the impulse response. A cos(ωt + φ) has amplitude A, angular frequency ω and phase φ. A periodic signal repeats after positive period T. Fundamental frequency is 1/T.",
      ],
      [
        "Network theorems: quick reference",
        "Kirchhoff’s current law: the algebraic sum of currents at a node is zero. Kirchhoff’s voltage law: the algebraic sum of voltages around a closed loop is zero. Thevenin’s theorem replaces a linear two-terminal circuit with a voltage source in series with a resistance.",
      ],
    ];
    await create(
      M.StudyMaterial,
      notes.map(([title, textContent], i) => ({
        course: courses[i]._id,
        title,
        textContent,
        description: "Lecture notes · Unit 1",
        uploadedBy: courses[i].teacher,
      })),
    );
    await create(M.Announcement, [
      {
        title: "Welcome to a new semester",
        body: "Your classroom, all in one place. Check your timetable, explore course materials, and keep track of assignments. Have a productive semester!",
        scope: "global",
        roles: ["admin", "teacher", "student"],
        createdBy: admin._id,
      },
      {
        title: "Digital design lab: bring your ideas",
        body: "For our next lab, sketch a real-world application for a combinational logic circuit. We’ll discuss your ideas in small groups.",
        scope: "course",
        course: courses[0]._id,
        roles: ["student", "teacher"],
        createdBy: teachers[0]._id,
      },
    ]);
    await create(
      M.Notification,
      students.flatMap((s) => [
        {
          user: s._id,
          title: "Welcome to SmartClassroom",
          body: "Your courses and timetable are ready.",
          link: "/courses",
        },
        {
          user: s._id,
          title: "New assignments available",
          body: "Check this week’s coursework.",
          link: "/assignments",
        },
      ]),
    );
    result = { admin, teachers, students, courses, assignments };
  });
  return result;
}
