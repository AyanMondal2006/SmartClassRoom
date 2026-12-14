# SmartClassroom architecture — designed before implementation

## Runtime and trust boundaries

React 19 + Vite + Tailwind → Axios `/api` → Express 5 → Mongoose → MongoDB Atlas replica set.

The Node server can serve the compiled SPA on the same origin. In split hosting, Vite's `VITE_API_URL` points to the HTTPS API, and Express allows only configured client origins. MongoDB is never accessed from the browser. Cloudinary is accessed only by the server. SMTP handles password reset. Optional AI requests originate on the server.

JWTs live in HttpOnly cookies, with CSRF tokens and strict origin checking on mutations. Short expiration and a database token version invalidate sessions on password changes and deactivation. The server reloads the role for every request. Public registration always creates a student; teachers and admins are provisioned by an administrator or bootstrap CLI. Course membership is checked at the data boundary. Students cannot specify an arbitrary user for private records.

A course is a class offering: catalog code + term + section + department + assigned teacher. Enrollment joins a student to an offering. A physical classroom is a separate entity. Timetable slots have weekday, start/end minutes, and effective date range. Overlaps for a classroom, teacher, or enrolled student are rejected. A shared scheduling guard is updated within MongoDB transactions to serialize concurrent schedule/enrollment changes. MongoDB replica-set transactions are required, including in local tests.

## MongoDB schema design

All models use ObjectId references, strict schemas, field validation and timestamps. Foreign references are verified in services because MongoDB does not enforce relational foreign keys.

| Collection | Main fields / references | Constraints and indexes |
| --- | --- | --- |
| Users | name, email, passwordHash, role, active, tokenVersion, resetHash/resetExpires | unique normalized email; sensitive fields excluded by default |
| StudentProfiles | user→Users, rollNumber, department→Departments, semester | unique user, unique rollNumber |
| TeacherProfiles | user→Users, employeeId, department→Departments, availability[] | unique user, unique employeeId |
| Departments | name, code | unique name and code |
| Classrooms | name, building, capacity, type | unique name |
| Courses | title, code, term, section, teacher→Users, department→Departments, credits, active | unique (code, term, section); teacher index |
| Enrollments | course→Courses, student→Users, enrolledAt | unique (course, student); student index |
| AttendanceSessions | course→Courses, date, createdBy→Users, roster[], closed, qrNonceHash/qrExpires | unique (course, date); roster snapshot at creation |
| AttendanceRecords | session→AttendanceSessions, course→Courses, student→Users, status, source, markedBy→Users | unique (session, student); (student, course) |
| TimetableSlots | course→Courses, teacher→Users, classroom→Classrooms, day, startMinute, endMinute, validFrom, validTo | unique exact classroom slot; indexed overlap queries + transactional schedule guard |
| Assignments | course→Courses, title, description, dueAt, maxPoints, createdBy→Users | (course, dueAt) |
| Submissions | assignment→Assignments, course→Courses, student→Users, text, file, submittedAt, late | unique (assignment, student) |
| Grades | submission→Submissions, assignment→Assignments, course→Courses, student→Users, score, feedback, published, gradedBy→Users | unique submission; (student, course) |
| StudyMaterials | course→Courses, title, description, textContent, file, uploadedBy→Users | (course, createdAt); text search index |
| Announcements | title, body, scope, course→Courses, roles[], createdBy→Users | (course, createdAt) |
| Notifications | user→Users, title, body, link, readAt | (user, createdAt) |
| SystemLocks | key, revision | unique key; internal scheduling transaction guard |

QR codes are HS256 JWTs with a separate secret, explicit issuer/audience and 60-second expiry. Each rotation invalidates the previous nonce. A student's authenticated enrollment, session roster and unique attendance key provide per-student replay protection. QR codes support entry through the phone's camera or pasted code; physical presence cannot be guaranteed by QR alone.

Files are limited to 10 MiB and verified against supported signatures (PDF/PNG/JPEG) or safe UTF-8 text. Production uses private Cloudinary raw assets; downloads are authorized before creating an expiring signed URL. A private local driver is available only for local development and tests.


## Runtime topology

```mermaid
flowchart TD
  UI["React web client"] --> API["Express API"]
  API --> DB["MongoDB Atlas"]
  API --> Files["Private Cloudinary files"]
  API --> Email["SMTP password reset"]
  API --> AI["Optional AI provider"]
```

Authentication, course ownership, enrollment and record privacy are enforced inside the API before data or external-service access.

## Repository structure

- `client/src/components/` — shell, dialogs, inputs, shared states, tables
- `client/src/context/` — authentication, theme, notifications
- `client/src/pages/` — auth, overview, courses, people, attendance, timetable, assignments, resources, announcements, reports, profile/settings, AI
- `client/src/lib/` — Axios and formatting helpers
- `server/src/config/` — validated environment and MongoDB lifecycle
- `server/src/models/` — campus models, transaction guard, guidance profiles, study progress and sessions, cached career items and feed state
- `server/src/middleware/` — auth, role checks, validation, error handling, upload handling
- `server/src/controllers/` — REST orchestration
- `server/src/services/` — authorization, scheduling, attendance, storage, notifications, analytics, email and optional AI
- `server/src/routes/` — API endpoint definitions
- `server/src/scripts/` — seed, indexes and administrator bootstrap
- `server/tests/` — unit and real-MongoDB replica-set integration tests
- `docs/` — architecture, API reference, Postman collection, deployment and verification
- `scripts/` — cross-platform development and isolated demo launchers

## Implementation phases

1. MongoDB connection, schemas, secure authentication and role permissions.
2. Responsive React shell, authentication pages, protected routes and dashboards.
3. Departments, classrooms, users, course offerings and enrollment.
4. Transactional timetable scheduling, attendance and reports.
5. Assignments, private file submission, grading, materials and scoped messages.
6. Analytics, tests, production build, documentation and deployment configuration.
7. Short-lived QR attendance and an optional authorized AI study assistant.

The delivery includes real persistence and no production mock API. Atlas, SMTP, Cloudinary and AI credentials are deployment inputs, not bundled secrets. Local integration tests run against an isolated MongoDB replica set using the same models and API.

## Personalised student guidance

The protected student API combines a private learning profile, checkpoint evidence, time logs and enrolled coursework. The career worker reads public publishers and employer boards, persists snapshots and delivers deduplicated in-app notifications. The guidance module is independent of the optional AI service. [Module architecture, schema and planning rules](STUDENT-GUIDANCE.md)
