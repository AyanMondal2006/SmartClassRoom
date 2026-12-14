import { tracks, goals, fields, taskByKey } from "./curriculum.js";

const stages = ["Learn", "Practise", "Build"];
const minutesInDay = 86400000;
export function studyDates(today, selectedDays) {
  const start = Date.parse(today + "T00:00:00Z");
  return Array.from({ length: 7 }, (_, i) => new Date(start + i * minutesInDay))
    .filter((d) => selectedDays.includes(d.getUTCDay()))
    .map((d) => d.toISOString().slice(0, 10));
}
export function checkpointOutcome(task, entry) {
  if (entry.action === "practice")
    return {
      status: "practice",
      feedback:
        "Saved for another practice session. Your plan now makes room for a review.",
    };
  if (entry.answer !== task.answer)
    return { status: "practice", feedback: task.hint };
  return {
    status: "completed",
    feedback:
      "Checkpoint passed. Your evidence is saved and the next milestone is ready.",
  };
}
export function buildPlan(
  profile,
  progress,
  assignments,
  today,
  gradeReview = null,
  effort = [],
) {
  const studyMinutes = new Map(effort.map((row) => [row._id, row.total]));
  const todayMinutes = effort.reduce((n, row) => n + row.today, 0),
    recentMinutes = effort.reduce((n, row) => n + row.recent, 0);
  const records = new Map(progress.map((p) => [p.task, p]));
  const roadmaps = profile.interests.map((id) => {
    const t = tracks[id];
    const firstOpen = t.tasks.findIndex(
      (task) => records.get(id + "." + task.id)?.status !== "completed",
    );
    return {
      id,
      title: t.title,
      skills: t.skills,
      resource: t.resource,
      sector: t.sector,
      roles: t.roles,
      outlook: t.outlook,
      source: t.source,
      milestones: t.tasks.map((task, index) => {
        const key = id + "." + task.id,
          record = records.get(key),
          status = record?.status || "upcoming";
        let minutes = task.minutes;
        if (profile.familiar.includes(key)) minutes = Math.ceil(minutes / 2);
        if (status === "practice") minutes += 25;
        const logged = studyMinutes.get(key) || 0;
        const remaining = logged ? Math.max(10, minutes - logged) : minutes;
        return {
          key,
          logged,
          remaining,
          stage: stages[index],
          title: task.title,
          brief: task.brief,
          minutes,
          status,
          actionable: index === firstOpen,
          attempts: record?.attempts || 0,
          question: task.question,
          options: task.options,
          hint: status === "practice" ? task.hint : undefined,
        };
      }),
    };
  });
  const dates = studyDates(today, profile.days);
  const available = profile.weeklyHours * 60;
  const plan = dates.map((date, i) => ({
    date,
    capacity:
      Math.floor(available / dates.length) +
      Number(i < available % dates.length),
    blocks: [],
  }));
  for (const day of plan)
    if (day.date === today)
      day.capacity = Math.max(0, day.capacity - todayMinutes);
  function add(day, kind, title, minutes, extra = {}) {
    if (minutes > 0) day.blocks.push({ kind, title, minutes, ...extra });
  }
  const left = (day) =>
    day.capacity - day.blocks.reduce((n, b) => n + b.minutes, 0);
  const reasons = [];
  if (todayMinutes && dates.includes(today))
    reasons.push(
      "You already logged " +
        todayMinutes +
        " minutes today. Today’s remaining study budget has been adjusted.",
    );
  const due = [...assignments].sort((a, b) =>
    a.dueDate.localeCompare(b.dueDate),
  );
  let courseworkBudget = Math.floor(available * 0.35);
  let reserved = 0;
  const scheduledAssignments = new Set();
  for (const assignment of due) {
    const day = plan.find((d) => d.date <= assignment.dueDate && left(d) >= 10);
    if (!day || courseworkBudget < 10) continue;
    const mins = Math.min(
      30,
      Math.ceil(day.capacity / 2),
      left(day),
      courseworkBudget,
    );
    add(day, "assignment", assignment.title, mins, {
      dueDate: assignment.dueDate,
    });
    scheduledAssignments.add(assignment);
    courseworkBudget -= mins;
    reserved += mins;
  }
  if (reserved)
    reasons.push(
      reserved +
        " minutes are reserved for your unsubmitted classwork before its deadline.",
    );
  const reviewDay = gradeReview && plan.find((d) => left(d) >= 20);
  if (reviewDay) {
    add(
      reviewDay,
      "course review",
      "Rework one missed question from " + gradeReview.title,
      15,
    );
    reasons.push(
      "Your published score on “" +
        gradeReview.title +
        "” was " +
        gradeReview.percent +
        "%. Your plan reserves 15 minutes to revisit one missed question.",
    );
  }
  const queue = roadmaps
    .flatMap((r) =>
      r.milestones.map((m, stage) => ({
        ...m,
        minutes: m.remaining,
        track: r.id,
        stage,
      })),
    )
    .filter((m) => m.status !== "completed")
    .sort(
      (a, b) =>
        Number(b.status === "practice") - Number(a.status === "practice") ||
        a.stage - b.stage,
    );
  const completed = roadmaps
    .flatMap((r) => r.milestones)
    .filter((m) => m.status === "completed").length;
  const retry = queue.find((m) => m.status === "practice");
  if (retry)
    reasons.push(
      "Your checkpoint on “" +
        retry.title +
        "” needs another attempt. It gets the first skill block and 25 extra minutes.",
    );
  if (profile.familiar.some((key) => records.get(key)?.status !== "completed"))
    reasons.push(
      "You marked prior experience, so the exercises for those skills have shorter time estimates.",
    );
  const chunk = profile.sessionMinutes || (profile.year === 1 ? 30 : 45);
  if (queue.length)
    reasons.push(
      "Your schedule uses study blocks of up to " +
        chunk +
        " minutes. Your selected topics advance from a first exercise to a project.",
    );
  if (completed)
    reasons.push(
      completed +
        " completed " +
        (completed === 1 ? "milestone has" : "milestones have") +
        " been removed from future practice time.",
    );
  const goalDay = [...plan].reverse().find((d) => left(d) >= 15);
  let goalBlock;
  if (goalDay) {
    goalBlock = {
      kind: "goal",
      title: [
        goals[profile.goal].activity,
        profile.targetRole &&
          "Focus on the role of " + profile.targetRole + ".",
        profile.hobbies?.length &&
          "Use " + profile.hobbies[0] + " as the theme for your example.",
      ]
        .filter(Boolean)
        .join(" "),
      minutes: Math.min(20, Math.max(10, Math.floor(left(goalDay) / 4))),
    };
    goalDay.blocks.push(goalBlock);
  }
  let position = 0;
  for (const day of plan) {
    while (left(day) > 0 && position < queue.length) {
      const item = queue[position],
        mins = Math.min(left(day), chunk, item.minutes);
      add(
        day,
        item.status === "practice" ? "review" : "study",
        item.title,
        mins,
        { task: item.key, track: item.track },
      );
      item.minutes -= mins;
      if (!item.minutes) position++;
    }
  }
  if (goalDay) {
    goalDay.blocks = goalDay.blocks.filter((b) => b !== goalBlock);
    goalDay.blocks.push(goalBlock);
  }
  const notebook = progress
    .filter((p) => taskByKey.has(p.task))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .map((p) => {
      const t = taskByKey.get(p.task);
      return {
        task: p.task,
        title: t.title,
        track: tracks[t.track].title,
        status: p.status,
        attempts: p.attempts,
        note: p.note,
        projectUrl: p.projectUrl,
        date: p.updatedAt,
      };
    });
  return {
    recentMinutes,
    todayMinutes,
    field: fields[profile.field].branches[profile.branch],
    goal: goals[profile.goal].label,
    roadmaps,
    week: plan,
    reasons,
    notebook,
    completed,
    total: roadmaps.reduce((n, r) => n + r.milestones.length, 0),
    minutesPlanned: plan.reduce((n, d) => n + d.capacity - left(d), 0),
    timezoneDate: today,
    unscheduledAssignments: due
      .filter((a) => !scheduledAssignments.has(a))
      .map((a) => ({ title: a.title, dueDate: a.dueDate })),
  };
}
