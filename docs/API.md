# REST API

Base URL: `http://localhost:4000/api` in development. JSON except file uploads/downloads. All IDs are MongoDB ObjectId strings. All authenticated mutations require a valid `sc_session` cookie **and** `x-csrf-token` matching the token returned by login/register/me. The frontend handles these automatically. No bearer token is returned to browser storage.

## Authentication and errors

Login/register return `{ "user": {"_id", "name", "email", "role", "active"}, "csrfToken": "..." }` and set a 2-hour HttpOnly cookie. Use Postman’s cookie jar. Log in again after switching roles so both the session cookie and CSRF variable are refreshed. `/auth/me` refreshes the in-memory CSRF value after page reload.

Typical response codes: 200 success, 201 created, 400 invalid fields/file/token, 401 sign-in required or expired, 403 insufficient permission, 404 missing record, 409 duplicate/locked/conflicting operation, 429 rate limit, 503 optional service unavailable. Unexpected internal errors have generic messages and no client stack trace.

Error shape:

```json
{"error":{"message":"Please check the form fields.","details":[{"field":"email","message":"Invalid email address"}]}}
```

Passwords require 12–72 characters including a letter and number, with a 72-byte UTF-8 limit because of bcrypt. Public registration cannot set a role. Mutation schemas reject unknown fields, preventing role/owner injection. Unless specified, student IDs in query parameters are ignored: private views always use the authenticated user.

Default limits per process/IP: 1,000 API requests / 15 minutes; shared login/registration limit 20; shared forgot/reset limit 5; AI limit 20. JSON body limit 100 KiB; attachments 10 MiB. A production multi-instance deployment needs a shared limiter or gateway policy.

## Postman

Import `SmartClassroom.postman_collection.json`. Set collection variables `email` and `password`, then run Login. Response scripts save CSRF and created record IDs. There are no embedded secrets. Set `attendanceDate` to today in your campus timezone and `assignmentDeadline` to a future ISO timestamp. Defaults are filled only when blank; update them for later runs. Select files manually for multipart requests. Student and teacher role changes require signing in with the appropriate account.

## Endpoint index

### Video library

These endpoints use the signed-in student session. Include the existing CSRF token for writes.

- `GET /api/workspace/videos/search?q=Digital%20Electronics` accepts optional `language` (en, hi or bn), `level` (beginner, intermediate or advanced) and `page` (the previous response's `next` token). Returns `items`, `next` and the shared app counter `searchesToday`. The server caches pages for 24 hours. Each new page counts toward the daily search cap.
- `GET /api/workspace/videos/library` returns curriculum `picks` and the student's `lessons`.
- `PUT /api/workspace/videos/library` accepts a YouTube video `id`, `title`, `channel` and updates to `saved`, `completed` or `position` in seconds. Use `forget: true` to clear playback history while keeping the bookmark.
- `POST /api/workspace/tutor` accepts `mode: "video"` with a YouTube URL or captions, `mode: "mentor"` with the question and optional notes and thread ID, or `mode: "quiz"` with summary text. Quiz responses include three questions with four options, a zero-based answer index and an explanation.
- `POST /api/analytics/study-log` records confirmed minutes separately from playback checkpoints.

### Career workspace

The base URL for the following paths is `/api/career`. For a student analysis, send a multipart `file` or `text` to `POST /resume-analysis`. The response includes the extracted `document` and `analysis` with score, checks and suggestions. With the optional multipart field `history=true`, the server also returns a private `taskId` for 24 hours. Without it, the check is transient. The public checker never saves analysis history. The public checker runs at `POST /api/public/resume-check`. It accepts a multipart `file` or `text` and returns a readiness rubric. Career routes use the existing session and CSRF token. Students access their own private records. Admins can moderate shared discussions and read operational metrics. Use the **Career workspace** folder of the Postman collection with a local student session.

`POST /resume-analysis/gemini` accepts a signed-in student’s JSON request with `consent: true`, `resume` (6–32,000 characters) and optional `jobDescription` (up to 8,000 characters). This separate request sends the two text fields to Gemini and returns `model` and `review` with feedback, rewrites, grammar, skillGaps, careerSteps and optional jobMatch. Career AI requests share a limit of 25 per minute per authenticated student, in addition to the network limits and usage budgets. The optional `destination` accepts either `{taskId}` for a current analysis or `{resumeId, revision}` for a saved resume. The response includes `stored`. The app records usage counters and leaves the resume content and ATS score unchanged. A quota error (429) or provider failure (502/503) leaves the local report available.

| Operation | Routes and contract |
| --- | --- |
| Resume library | `GET/POST /resumes`, `GET/PATCH/DELETE /resumes/:id`, `PUT /preferences/primary-resume`. List supports title search and cursor pagination. Create accepts an optional owned source ID/revision. An optional `taskId` links a completed analysis or import to its saved document and replaces the temporary text with a link. The list includes estimated ATS scores. PATCH requires expectedRevision and a UUID mutationId. A stale revision returns 409. |
| Import and export | `POST /resume-imports` accepts PDF, DOCX or TXT up to 5 MB, PDFs up to ten pages. `POST /resumes/:id/exports` accepts a saved revision. Both return 202 and a taskId. Repeat with the same Idempotency-Key and input to recover the original task. Use `GET /tasks`, `GET/DELETE /tasks/:id` and `GET /tasks/:id/download`. Temporary data expires after 24 hours. |
| Openings and applications | `GET /jobs`, `GET /jobs/:id`, `PUT /jobs/:id/application`, `GET /applications`, `GET/PUT /preferences/alerts`. Use resumeId to select context. Filter with saved=true or type=job, internship, Full-time, Part-time or Contract. A PUT to the application route with only the boolean bookmarked toggles a private bookmark and preserves existing applications and notes. The detail returns the posting hash, evidence, source observations and status history. Salary sorting requires a currency and period. |
| Assistant and tailoring | `POST /ai/actions`, `GET/POST /chat/messages`, `POST /jobs/semantic`. The action accepts a baseRevision and bullet ID or job ID/hash. Chat accepts optional owned resume, audit, posting or accessible course IDs. An Idempotency-Key on chat or rewrite prevents a duplicate provider call on retry. Semantic comparison requires explicit provider configuration. |
| Profile audits | `GET/POST /audits`, `GET/DELETE /audits/:id`. Send a canonical public GitHub profile or user-supplied LinkedIn text, with optional target role and resume revision. A LinkedIn PDF can be imported, reviewed and submitted as text. |
| Learning | `GET /learning/recommendations`, `GET/POST /learning/plans`, `PUT /learning/plans/:id/evidence`. Saving a plan requires a returned resource ID. Evidence updates specify the plan version and a zero-based week. |
| Community | `GET/POST /posts`, `GET/PATCH/DELETE /posts/:id`, `POST /posts/:id/comments`, `PATCH/DELETE /posts/:id/comments/:commentId`, `PUT/DELETE /posts/:id/vote` and `/bookmark`. `POST /snapshots` creates an owner-only preview to confirm before attaching to a post. `POST /posts/:id/reports` reports content. Admins use `GET /reports` and `PUT /reports/:id`. |
| Operations and erasure | `GET /operations` returns aggregate queue and source metrics for admins. The student-only `DELETE /my-data` removes their saved career data, authored community posts, selected tracking preferences and outstanding tasks. |

Public-web chat is an opt-in provider feature. The client checks `webSearchAvailable` from the chat history endpoint. Set `publicWeb: true` and send only the question. The server requires citations backed by retrieved source URLs and returns clickable citation ranges. The deployment sets the monthly tool-call allowance with `CAREER_MONTHLY_WEB_SEARCH_LIMIT`.

### Classroom and guidance

| Method | Path | Authorized actor |
| --- | --- | --- |
| GET | `/health` | Public |
| POST | `/auth/register` | Public |
| POST | `/auth/login` | Public |
| GET | `/auth/me` | All signed-in users |
| POST | `/auth/logout` | All signed-in users |
| POST | `/auth/forgot-password` | Public |
| POST | `/auth/reset-password` | Public |
| PATCH | `/auth/profile` | All signed-in users |
| POST | `/auth/change-password` | All signed-in users |
| GET | `/users?role=student` | Admin |
| POST | `/users` | Admin |
| POST | `/users` | Admin |
| PATCH | `/users/{{userId}}` | Admin |
| GET | `/departments` | All signed-in users |
| POST | `/departments` | Admin |
| PATCH | `/departments/{{departmentId}}` | Admin |
| DELETE | `/departments/{{departmentId}}` | Admin |
| GET | `/classrooms` | All signed-in users |
| POST | `/classrooms` | Admin |
| PATCH | `/classrooms/{{classroomId}}` | Admin |
| DELETE | `/classrooms/{{classroomId}}` | Admin |
| GET | `/courses` | All signed-in users |
| POST | `/courses` | Admin |
| PATCH | `/courses/{{courseId}}` | Admin |
| GET | `/courses/{{courseId}}/enrollments` | Admin or assigned teacher |
| POST | `/courses/{{courseId}}/enrollments` | Admin |
| DELETE | `/courses/{{courseId}}/enrollments/{{studentId}}` | Admin |
| GET | `/timetable` | All signed-in users |
| POST | `/timetable` | Admin |
| PATCH | `/timetable/{{slotId}}` | Admin |
| DELETE | `/timetable/{{slotId}}` | Admin |
| GET | `/attendance/sessions` | All signed-in users |
| POST | `/attendance/sessions` | Admin or assigned teacher |
| GET | `/attendance/sessions/{{sessionId}}` | Admin or assigned teacher |
| POST | `/attendance/sessions/{{sessionId}}/records` | Admin or assigned teacher |
| POST | `/attendance/sessions/{{sessionId}}/close` | Admin or assigned teacher |
| POST | `/attendance/sessions/{{sessionId}}/qr` | Admin or assigned teacher |
| POST | `/attendance/check-in` | Enrolled student on snapshot roster |
| GET | `/attendance/records` | All signed-in users |
| GET | `/assignments` | All signed-in users |
| POST | `/assignments` | Admin or assigned teacher |
| PATCH | `/assignments/{{assignmentId}}` | Admin or assigned teacher |
| DELETE | `/assignments/{{assignmentId}}` | Admin or assigned teacher |
| GET | `/assignments/{{assignmentId}}/submissions` | Course member |
| POST | `/assignments/{{assignmentId}}/submissions` | Enrolled student |
| POST | `/assignments/{{assignmentId}}/submissions` | Enrolled student |
| GET | `/submissions/{{submissionId}}/file` | Owner student or authorized instructor |
| POST | `/submissions/{{submissionId}}/grade` | Admin or assigned teacher |
| GET | `/grades` | All signed-in users |
| GET | `/materials` | All signed-in users |
| POST | `/materials` | Admin or assigned teacher |
| POST | `/materials` | Admin or assigned teacher |
| GET | `/materials/{{materialId}}/file` | Authorized course member |
| DELETE | `/materials/{{materialId}}` | Admin or assigned teacher |
| GET | `/announcements` | All signed-in users |
| POST | `/announcements` | Admin or assigned teacher |
| DELETE | `/announcements/{{announcementId}}` | Admin or author |
| GET | `/notifications` | All signed-in users |
| POST | `/notifications/{{notificationId}}/read` | Notification owner |
| POST | `/notifications/read-all` | All signed-in users |
| GET | `/analytics` | All signed-in users |
| GET | `/settings` | All signed-in users |
| POST | `/ai/ask` | Signed in, course permission when selected |
| GET | `/ai/chats`, `/ai/chats/:id` | Owner with current course permission |
| DELETE | `/ai/chats/:id` | Owner |

## Authentication

### Health

`GET /health` — Public.

200 when MongoDB is connected; 503 otherwise.

### Register student

`POST /auth/register` — Public.

Strict schema rejects role and other extra fields; atomically creates User and StudentProfile.

```json
{
  "name": "New Student",
  "email": "new.student@college.edu",
  "password": "{{password}}"
}
```

### Login

`POST /auth/login` — Public.

Sets an HttpOnly sc_session cookie and returns csrfToken plus the public user. Save both cookie and CSRF token.

```json
{
  "email": "{{email}}",
  "password": "{{password}}"
}
```

### Current user

`GET /auth/me` — All signed-in users.

Returns public user, role-specific profile, and csrfToken.

### Logout

`POST /auth/logout` — All signed-in users.

Clears the session cookie.

```json
{}
```

### Forgot password

`POST /auth/forgot-password` — Public.

Generic response for known/unknown active accounts. SMTP or explicit development outbox is required.

```json
{
  "email": "{{email}}"
}
```

### Reset password

`POST /auth/reset-password` — Public.

Single-use 15-minute token; revokes existing sessions.

```json
{
  "token": "{{resetToken}}",
  "password": "{{newPassword}}"
}
```

### Update profile

`PATCH /auth/profile` — All signed-in users.

Only the display name is editable here.

```json
{
  "name": "Updated Name"
}
```

### Change password

`POST /auth/change-password` — All signed-in users.

Requires current password and revokes every existing session.

```json
{
  "currentPassword": "{{password}}",
  "password": "{{newPassword}}"
}
```

## People

### List users

`GET /users?role=student` — Admin.

Optional role=student or role=teacher; embeds profile. No password/reset fields are returned.

### Create teacher

`POST /users` — Admin.

Creates teacher profile in a transaction. role must be teacher or student.

```json
{
  "name": "Dr. Maya Sen",
  "email": "maya@college.edu",
  "password": "{{password}}",
  "role": "teacher",
  "identifier": "FAC-001",
  "department": "{{departmentId}}"
}
```

### Create student

`POST /users` — Admin.

Creates student profile in a transaction.

```json
{
  "name": "Ayan Mondal",
  "email": "ayan@college.edu",
  "password": "{{password}}",
  "role": "student",
  "identifier": "ECE-001",
  "department": "{{departmentId}}",
  "semester": 3
}
```

### Update user / availability

`PATCH /users/{{userId}}` — Admin.

Optional name, active, identifier, department, semester, availability. Teacher deactivation is blocked while active courses are assigned. Availability changes cannot exclude scheduled slots.

```json
{
  "name": "Updated Faculty",
  "active": true,
  "availability": [
    {
      "day": 1,
      "startMinute": 540,
      "endMinute": 1020
    }
  ]
}
```

## Departments

### List departments

`GET /departments` — All signed-in users.



### Create department

`POST /departments` — Admin.



```json
{
  "name": "Electronics & Communication",
  "code": "ECE"
}
```

### Update department

`PATCH /departments/{{departmentId}}` — Admin.

Full replacement of editable fields; relationship constraints remain enforced.

```json
{
  "name": "Electronics & Communication",
  "code": "ECE"
}
```

### Delete department

`DELETE /departments/{{departmentId}}` — Admin.

409 if in use; classrooms must have no schedule slots, departments no linked courses/profiles.

## Classrooms

### List classrooms

`GET /classrooms` — All signed-in users.



### Create classroom

`POST /classrooms` — Admin.



```json
{
  "name": "A-201",
  "building": "Academic Block A",
  "capacity": 60,
  "type": "Lecture hall"
}
```

### Update classroom

`PATCH /classrooms/{{classroomId}}` — Admin.

Full replacement of editable fields; relationship constraints remain enforced.

```json
{
  "name": "A-201",
  "building": "Academic Block A",
  "capacity": 60,
  "type": "Lecture hall"
}
```

### Delete classroom

`DELETE /classrooms/{{classroomId}}` — Admin.

409 if in use; classrooms must have no schedule slots, departments no linked courses/profiles.

## Courses

### List authorized courses

`GET /courses` — All signed-in users.

Admin: all. Teacher: assigned. Student: enrolled. Includes instructor, department and enrollment count.

### Create class

`POST /courses` — Admin.



```json
{
  "title": "Digital System Design",
  "code": "ECE-203",
  "term": "Autumn 2026",
  "section": "ECE-A",
  "department": "{{departmentId}}",
  "teacher": "{{teacherId}}",
  "credits": 3,
  "color": "violet",
  "active": true,
  "description": "Digital logic and circuit design."
}
```

### Update / archive class

`PATCH /courses/{{courseId}}` — Admin.

To archive, set active=false. Slots are removed and open attendance sessions are finalized. Teacher reassignment requires removing existing slots.

```json
{
  "title": "Digital System Design",
  "code": "ECE-203",
  "term": "Autumn 2026",
  "section": "ECE-A",
  "department": "{{departmentId}}",
  "teacher": "{{teacherId}}",
  "credits": 3,
  "color": "violet",
  "active": true,
  "description": "Digital logic and circuit design."
}
```

### Class roster

`GET /courses/{{courseId}}/enrollments` — Admin or assigned teacher.



### Enroll student

`POST /courses/{{courseId}}/enrollments` — Admin.

Checks active student/course, schedule conflicts and room capacity. Unique course/student index prevents duplicates.

```json
{
  "student": "{{studentId}}"
}
```

### Unenroll student

`DELETE /courses/{{courseId}}/enrollments/{{studentId}}` — Admin.

Retains historical academic records; removes ongoing student access to the course.

## Timetable

### Personal / authorized timetable

`GET /timetable` — All signed-in users.

Populates course, teacher and classroom. Filtered by authorized courses.

### Schedule class

`POST /timetable` — Admin.

day: 0 Sunday to 6 Saturday. Minutes since midnight. Inclusive effective date range. Overlaps serialized with MongoDB transactions.

```json
{
  "course": "{{courseId}}",
  "classroom": "{{classroomId}}",
  "day": 1,
  "startMinute": 540,
  "endMinute": 600,
  "validFrom": "2026-01-01",
  "validTo": "2026-12-31"
}
```

### Update slot

`PATCH /timetable/{{slotId}}` — Admin.

Same constraints as creating a slot; excludes the current slot from overlap checks.

```json
{
  "course": "{{courseId}}",
  "classroom": "{{classroomId}}",
  "day": 1,
  "startMinute": 540,
  "endMinute": 600,
  "validFrom": "2026-01-01",
  "validTo": "2026-12-31"
}
```

### Delete slot

`DELETE /timetable/{{slotId}}` — Admin.



## Attendance

### List sessions

`GET /attendance/sessions` — All signed-in users.

Latest 500 authorized sessions. Students see only sessions whose snapshot roster contains them.

### Open session

`POST /attendance/sessions` — Admin or assigned teacher.

One session per course/date. No future campus date; snapshot of current enrollment.

```json
{
  "course": "{{courseId}}",
  "date": "{{attendanceDate}}"
}
```

### Session roster and records

`GET /attendance/sessions/{{sessionId}}` — Admin or assigned teacher.



### Save attendance

`POST /attendance/sessions/{{sessionId}}/records` — Admin or assigned teacher.

Each status is present, absent, late or excused. Max 1,000 rows. IDs must be in the roster. Open sessions only; all writes are transactional.

```json
{
  "records": [
    {
      "student": "{{studentId}}",
      "status": "present"
    }
  ]
}
```

### Close session

`POST /attendance/sessions/{{sessionId}}/close` — Admin or assigned teacher.

Fills unmarked students as absent, invalidates QR and locks the session.

```json
{}
```

### Generate / rotate QR

`POST /attendance/sessions/{{sessionId}}/qr` — Admin or assigned teacher.

Returns token and expiresAt. Signed for 60 seconds with independent key, issuer and audience. A new nonce invalidates the previous code.

```json
{}
```

### Student QR check-in

`POST /attendance/check-in` — Enrolled student on snapshot roster.

201 once per session/student. Reuse returns 409; expired/rotated codes return 400; nonmembers return 403.

```json
{
  "token": "{{qrToken}}"
}
```

### Attendance records

`GET /attendance/records` — All signed-in users.

Students see only their own rows regardless of query parameters. Staff see authorized courses. Latest 10,000 rows plus summary.

## Assignments

### List assignments

`GET /assignments` — All signed-in users.

Only authorized courses. Students receive own submission summary; staff receive submission counts.

### Create assignment

`POST /assignments` — Admin or assigned teacher.

Deadline must be in the future.

```json
{
  "course": "{{courseId}}",
  "title": "Combinational circuit design",
  "description": "Design a 4-bit comparator. Include truth table and circuit diagram.",
  "dueAt": "{{assignmentDeadline}}",
  "maxPoints": 100
}
```

### Update assignment

`PATCH /assignments/{{assignmentId}}` — Admin or assigned teacher.

Cannot move between courses or reduce maximum points below any existing grade.

```json
{
  "course": "{{courseId}}",
  "title": "Combinational circuit design",
  "description": "Design a 4-bit comparator. Include truth table and circuit diagram.",
  "dueAt": "{{assignmentDeadline}}",
  "maxPoints": 100
}
```

### Delete assignment

`DELETE /assignments/{{assignmentId}}` — Admin or assigned teacher.

409 when submissions exist.

### Review submissions

`GET /assignments/{{assignmentId}}/submissions` — Course member.

Student: own submission and published grade only. Assigned teacher/admin: all submissions and draft grades.

### Submit text work

`POST /assignments/{{assignmentId}}/submissions` — Enrolled student.

Insert or replace own submission before deadline; graded work is locked.

```json
{
  "text": "My worked solution."
}
```

### Submit file work

`POST /assignments/{{assignmentId}}/submissions` — Enrolled student.

multipart/form-data. One file <=10 MiB; optional text. PDF/PNG/JPEG/TXT only. At least text or file required.

Form fields:

- `text`: Please review the attached work.
- `file`: selected local file

### Download submission file

`GET /submissions/{{submissionId}}/file` — Owner student or authorized instructor.

Authorization enforced before private file delivery. Returns attachment, not JSON.

## Grades

### Grade / publish

`POST /submissions/{{submissionId}}/grade` — Admin or assigned teacher.

Upsert one grade per submission; 0 <= score <= assignment maxPoints. published=false saves a private draft.

```json
{
  "score": 88,
  "feedback": "Clear reasoning. Label all circuit diagrams.",
  "published": true
}
```

### List grades

`GET /grades` — All signed-in users.

Students: own published grades only. Teachers: assigned-course grades. Admin: all.

## Materials

### List resources

`GET /materials` — All signed-in users.

Authorized course materials only. Includes notes and attachment metadata; no public file URL.

### Share text notes

`POST /materials` — Admin or assigned teacher.

At least textContent or file required. textContent max 30,000 characters.

```json
{
  "course": "{{courseId}}",
  "title": "Logic gates",
  "description": "Unit 1 notes",
  "textContent": "An AND gate outputs 1 only when both inputs are 1."
}
```

### Upload material file

`POST /materials` — Admin or assigned teacher.

multipart/form-data. PDF/PNG/JPEG/TXT <=10 MiB. Optional textContent for AI and reading.

Form fields:

- `course`: {{courseId}}
- `title`: Unit 1 reference
- `description`: Lecture notes
- `file`: selected local file

### Download material

`GET /materials/{{materialId}}/file` — Authorized course member.

Private authorized attachment delivery. 404 if material has no file.

### Delete material

`DELETE /materials/{{materialId}}` — Admin or assigned teacher.

Deletes attached storage object and material metadata.

## Messages

### List announcements

`GET /announcements` — All signed-in users.

Latest 200 matching global/course and role scopes. Authors can see their own announcements; admins see all.

### Post announcement

`POST /announcements` — Admin or assigned teacher.

For scope=global, omit course; only admin may publish globally. Creates per-user notifications.

```json
{
  "title": "Lab preparation",
  "body": "Bring your circuit sketches.",
  "scope": "course",
  "course": "{{courseId}}",
  "roles": [
    "student",
    "teacher"
  ]
}
```

### Delete announcement

`DELETE /announcements/{{announcementId}}` — Admin or author.



### My notifications

`GET /notifications` — All signed-in users.

Latest 200 notifications for the authenticated user; unread includes all unread records.

### Read one notification

`POST /notifications/{{notificationId}}/read` — Notification owner.



```json
{}
```

### Read all notifications

`POST /notifications/read-all` — All signed-in users.



```json
{}
```

## Insights and AI

### Analytics

`GET /analytics` — All signed-in users.

Authorized stats, course summaries and attendance trend. Student private metrics use only own attendance/submissions/published grades.

### Workspace settings

`GET /settings` — All signed-in users.

aiEnabled, storage mode, uploadLimitMB, campusTimezone and current campusToday.

### Ask study assistant

`POST /ai/ask` accepts a question up to 4,000 characters. Omit course or send an empty string for general chat. For follow-ups send the returned threadId with the same course. Optional style values are Auto, Brief, Step by step and Quiz me. GET /ai/chats returns the latest 100 authorized summaries. GET /ai/chats/:id returns item.data.turns. DELETE /ai/chats/:id permanently removes the owner's chat.

```json
{
  "course": "{{courseId}}",
  "question": "Explain De Morgan\u2019s laws with an example."
}
```

## List response envelopes

| Endpoint | Response properties |
| --- | --- |
| `/users` | `users[]` with `profile` |
| `/departments`, `/classrooms`, `/courses` | matching plural array |
| `/courses/:id/enrollments` | `enrollments[]` with populated `student` |
| `/timetable` | `slots[]` with course, teacher, classroom |
| `/attendance/sessions` | `sessions[]` |
| `/attendance/sessions/:id` | `session`, `records[]` |
| `/attendance/records` | `records[]`, `summary: {total,attended,percentage}` |
| `/assignments` | `assignments[]` with submissionCount and student mySubmission |
| `/assignments/:id/submissions` | `assignment`, `submissions[]` with grade when authorized |
| `/grades`, `/materials`, `/announcements` | matching plural array |
| `/notifications` | `notifications[]`, `unread` |
| `/analytics` | `stats`, `courses[]`, `trend[]` |
| `/ai/ask` | `threadId`, `answer`, `sources[]` (notes supplied as context) |

Creates return singular envelopes such as `{course: {...}}`. Deletes and completion actions return `{message: "..."}`. File downloads return an attachment and `Cache-Control: private, no-store`.

Lists do not currently implement cursor pagination. Attendance records are bounded to 10,000, sessions to 500, messages to 200. See README operating limits before relying on these lists for long-term audit exports.

## Student guidance

All endpoints under `/api/guidance` require a student session. Mutations require the session's `x-csrf-token`. The cookie supplies student identity. Unknown request fields are rejected.

| Method | Endpoint under `/api` | Purpose |
| --- | --- | --- |
| GET | `/guidance` | Returns the curriculum and either a null profile for intake or the student's profile, roadmap, seven-day plan, reasons, time totals and notebook. The catalog supplies valid branches, goal keys, topics and skill keys. |
| PUT | `/guidance/profile` | Creates or replaces the signed-in student's learning preferences. Re-enabling alerts establishes a new opt-in time. |
| POST | `/guidance/progress` | Records practice or grades a checkpoint server-side. Returns `status` and `feedback`. A correct check unlocks the next milestone. |
| POST | `/guidance/study-sessions` | Logs 1–120 minutes for an available milestone using a client-generated UUID. Repeat the same body and UUID to retry safely. |
| GET | `/guidance/market` | Recent matching headlines, eligible open jobs, source states and refresh interval. |
| GET | `/guidance/openings/:id` | Retrieves a specific currently eligible opening from an alert. Returns 404 when it has closed, become stale or stopped matching the student's preferences. |

Example body for a first-year ECE student saving their profile:

```json
{
  "field": "engineering", "branch": "electronics", "year": 1, "goal": "internship",
  "interests": ["chips", "embedded"], "familiar": ["chips.mux"],
  "weeklyHours": 4, "days": [3, 6, 0], "region": "India",
  "openingTypes": ["internship", "job"], "alerts": true
}
```

Days run from 0 for Sunday through 6 for Saturday. Select 1–3 distinct interests and 1–20 study hours. A blank region matches all locations. For a checkpoint, send a task key, `action` of `practice` or `check`, a 10–900 character work note and an optional HTTPS `projectUrl`. A check also needs the zero-based `answer` from the displayed options. The API returns 409 for unmet prerequisites. Example study log:

```json
{"task":"chips.mux","minutes":25,"requestId":"8fcc89ce-c06b-4ea0-9d57-60b6283c9748"}
```

For repeatable student examples, import the **Student guidance** folder in the included Postman collection after signing in as a student. [Planner and feed behaviour](STUDENT-GUIDANCE.md)
