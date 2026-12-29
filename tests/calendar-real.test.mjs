import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const calendar = await import("../src/features/calendar/calendar-sessions.ts");
const calendarEvents = await import("../src/features/calendar/calendar-exams.ts");
const userId = "10000000-0000-4000-8000-000000000001";

function summary(id, status = "accepted", owner = userId) {
  return {
    id,
    user_id: owner,
    status,
    start_date: "2026-11-02",
    end_date: "2026-11-08",
  };
}

function detail(id, status = "accepted", owner = userId) {
  return {
    plan: { id, user_id: owner, status },
    blocks: [
      {
        id: `block-${id}`,
        block_date: "2026-11-04",
        task_title: "Repaso de álgebra",
        subject_name: "Álgebra",
        subject_color: "#456789",
        minutes: 45,
        position: 2,
      },
    ],
  };
}

test("calendar loads paginated accepted plans and preserves exact date, labels and minutes", async () => {
  const calls = [];
  const sessions = await calendar.loadAcceptedStudySessions(
    userId,
    async (input) => {
      calls.push(input);
      return calls.length === 1
        ? {
            plans: [summary("plan-a")],
            next_cursor: { created_at: "2026-11-01T10:00:00Z", id: "plan-a" },
          }
        : { plans: [summary("plan-b")], next_cursor: null };
    },
    async (id) => detail(id),
  );
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.status === "accepted" && call.limit === 100));
  assert.deepEqual(
    calendar
      .calendarSessionsForDate(sessions, "2026-11-04")
      .map((session) => [
        session.date,
        session.task,
        session.subject,
        session.subjectColor,
        session.minutes,
      ]),
    [
      ["2026-11-04", "Repaso de álgebra", "Álgebra", "#456789", 45],
      ["2026-11-04", "Repaso de álgebra", "Álgebra", "#456789", 45],
    ],
  );
});

test("calendar excludes plans cancelled after listing and returns an empty result when none are accepted", async () => {
  const cancelledSinceList = await calendar.loadAcceptedStudySessions(
    userId,
    async () => ({ plans: [summary("plan-c")], next_cursor: null }),
    async (id) => detail(id, "cancelled"),
  );
  const empty = await calendar.loadAcceptedStudySessions(userId, async () => ({
    plans: [],
    next_cursor: null,
  }));
  assert.deepEqual(cancelledSinceList, []);
  assert.deepEqual(empty, []);
});

test("calendar fails closed when an accepted plan or detail belongs to another user", async () => {
  await assert.rejects(
    calendar.loadAcceptedStudySessions(userId, async () => ({
      plans: [summary("private-plan", "accepted", "20000000-0000-4000-8000-000000000002")],
      next_cursor: null,
    })),
    /cuenta/,
  );
  await assert.rejects(
    calendar.loadAcceptedStudySessions(
      userId,
      async () => ({ plans: [summary("private-plan")], next_cursor: null }),
      async (id) => detail(id, "accepted", "20000000-0000-4000-8000-000000000002"),
    ),
    /cuenta/,
  );
});

test("day summary caps visible sessions at two and totals every block duration", () => {
  const sessions = [
    {
      id: "a",
      date: "2026-11-04",
      subject: "Álgebra",
      task: "Repaso",
      subjectColor: "#112233",
      minutes: 45,
      position: 1,
    },
    {
      id: "b",
      date: "2026-11-04",
      subject: "Física",
      task: "Problemas",
      subjectColor: "#445566",
      minutes: 60,
      position: 2,
    },
    {
      id: "c",
      date: "2026-11-04",
      subject: "Historia",
      task: "Lectura",
      subjectColor: "#778899",
      minutes: 30,
      position: 3,
    },
  ];
  assert.deepEqual(calendar.summarizeCalendarDay([]), {
    visibleSessions: [],
    moreCount: 0,
    totalMinutes: 0,
  });
  assert.equal(calendar.summarizeCalendarDay(sessions.slice(0, 1)).moreCount, 0);
  const summary = calendar.summarizeCalendarDay(sessions);
  assert.deepEqual(
    summary.visibleSessions.map((session) => session.subject),
    ["Álgebra", "Física"],
  );
  assert.equal(summary.moreCount, 1);
  assert.equal(summary.totalMinutes, 135);
  assert.equal(calendar.formatCompactDuration(summary.totalMinutes), "2h 15m");
});

test("compact duration and accessible day text retain exact totals and long names", () => {
  assert.equal(calendar.formatCompactDuration(45), "45m");
  assert.equal(calendar.formatCompactDuration(120), "2h");
  const subject =
    "Asignatura con nombre deliberadamente largo para comprobar que el texto accesible lo conserva";
  const session = {
    id: "long",
    date: "2026-11-04",
    subject,
    task: "Trabajo largo",
    subjectColor: "not-a-hex-color",
    minutes: 75,
    position: 1,
  };
  assert.match(
    calendar.calendarDayAccessibleLabel(4, "noviembre de 2026", [session]),
    /1 bloque de estudio/,
  );
  assert.match(
    calendar.calendarDayAccessibleLabel(4, "noviembre de 2026", [session]),
    new RegExp(subject),
  );
  assert.match(
    calendar.calendarDayAccessibleLabel(5, "noviembre de 2026", []),
    /sin bloques de estudio/,
  );
});

test("subject abbreviation uses three uppercase characters without changing accessible names", () => {
  assert.equal(calendar.calendarSubjectAbbreviation("Matemáticas"), "MAT");
  assert.equal(calendar.calendarSubjectAbbreviation("Física"), "FÍS");
  assert.equal(calendar.calendarSubjectAbbreviation("  Álgebra lineal"), "ÁLG");
  const subject = "Matemáticas Aplicadas";
  const session = {
    id: "abbrev",
    date: "2026-11-04",
    subject,
    task: "Repaso",
    subjectColor: "#456789",
    minutes: 45,
    position: 1,
  };
  assert.match(
    calendar.calendarDayAccessibleLabel(4, "noviembre de 2026", [session]),
    /Matemáticas Aplicadas/,
  );
});

test("calendar maps only the signed-in user's real exams and preserves civil dates and full labels", () => {
  const exams = [
    {
      id: "exam-a",
      user_id: userId,
      subject_id: "subject-a",
      name: "Parcial completo",
      exam_date: "2027-01-03",
    },
    {
      id: "exam-b",
      user_id: userId,
      subject_id: "subject-a",
      name: "Recuperación",
      exam_date: "2026-11-04",
    },
    {
      id: "exam-private",
      user_id: "another-user",
      subject_id: "subject-a",
      name: "No mostrar",
      exam_date: "2026-11-04",
    },
  ];
  const subjects = [
    { id: "subject-a", user_id: userId, name: "Física Aplicada" },
    { id: "subject-private", user_id: "another-user", name: "Privada" },
  ];
  const mapped = calendarEvents.calendarExamsFromRecords(exams, subjects, userId);
  assert.deepEqual(
    mapped.map(({ date, name, subject }) => [date, name, subject]),
    [
      ["2026-11-04", "Recuperación", "Física Aplicada"],
      ["2027-01-03", "Parcial completo", "Física Aplicada"],
    ],
  );
  assert.deepEqual(
    calendarEvents.calendarExamsForDate(mapped, "2027-01-03").map((exam) => exam.name),
    ["Parcial completo"],
  );
  const label = calendar.calendarDayAccessibleLabel(4, "noviembre de 2026", [], [mapped[0]]);
  assert.match(label, /Recuperación, Física Aplicada/);
  assert.match(calendar.calendarDayAccessibleLabel(4, "noviembre de 2026", [], []), /sin exámenes/);
});
