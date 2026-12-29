import { getStudyPlan, listStudyPlans } from "@/features/planning/persistence/persistence.api";
import type { ListStudyPlansInput, StudyPlanDetail } from "@/features/planning/persistence/types";

export type CalendarStudySession = {
  id: string;
  date: string;
  task: string;
  subject: string;
  subjectColor: string;
  minutes: number;
  position: number;
};

export async function loadAcceptedStudySessions(
  userId: string,
  listPlans: typeof listStudyPlans = listStudyPlans,
  getPlan: typeof getStudyPlan = getStudyPlan,
): Promise<CalendarStudySession[]> {
  if (!userId) throw new Error("Inicia sesión para consultar tus sesiones de estudio.");
  const plans: { id: string }[] = [];
  let cursor: ListStudyPlansInput["cursor"];
  do {
    const page = await listPlans({ status: "accepted", limit: 100, cursor });
    for (const plan of page.plans) {
      if (plan.user_id !== userId)
        throw new Error("No se pudieron comprobar las planificaciones de tu cuenta.");
      plans.push({ id: plan.id });
    }
    cursor = page.next_cursor ?? undefined;
  } while (cursor);

  const sessions: CalendarStudySession[] = [];
  for (let offset = 0; offset < plans.length; offset += 8) {
    const pagePlans = plans.slice(offset, offset + 8);
    const details = await Promise.all(pagePlans.map(({ id }) => getPlan(id)));
    for (const [index, detail] of details.entries()) {
      if (detail.plan.id !== pagePlans[index].id || detail.plan.user_id !== userId)
        throw new Error("No se pudieron comprobar las sesiones de tu cuenta.");
      if (detail.plan.status !== "accepted") continue;
      sessions.push(...sessionsFromDetail(detail));
    }
  }
  return sessions.sort(
    (left, right) => left.date.localeCompare(right.date) || left.position - right.position,
  );
}

export function sessionsFromDetail(detail: StudyPlanDetail): CalendarStudySession[] {
  if (detail.plan.status !== "accepted") return [];
  return detail.blocks.map((block) => ({
    id: block.id,
    date: block.block_date,
    task: block.task_title,
    subject: block.subject_name,
    subjectColor: block.subject_color,
    minutes: block.minutes,
    position: block.position,
  }));
}

export function calendarSessionsForDate(
  sessions: readonly CalendarStudySession[],
  date: string,
): CalendarStudySession[] {
  return sessions.filter((session) => session.date === date);
}

export function summarizeCalendarDay(sessions: readonly CalendarStudySession[]) {
  return {
    visibleSessions: sessions.slice(0, 2),
    moreCount: Math.max(0, sessions.length - 2),
    totalMinutes: sessions.reduce((total, session) => total + session.minutes, 0),
  };
}

export function formatCompactDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${minutes}m`;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

export function calendarSubjectAbbreviation(subject: string): string {
  return Array.from(subject.trim()).slice(0, 3).join("").toLocaleUpperCase("es");
}

export function calendarDayAccessibleLabel(
  day: number,
  monthLabel: string,
  sessions: readonly CalendarStudySession[],
  exams: readonly { name: string; subject: string }[] = [],
): string {
  const sessionLabel = sessions.length
    ? (() => {
        const { visibleSessions, moreCount, totalMinutes } = summarizeCalendarDay(sessions);
        const names = visibleSessions.map((session) => session.subject).join(" y ");
        const countLabel =
          sessions.length === 1 ? "1 bloque de estudio" : `${sessions.length} bloques de estudio`;
        return `${countLabel}, ${formatCompactDuration(totalMinutes)} en total, ${names}${moreCount ? ` y ${moreCount} más` : ""}`;
      })()
    : "sin bloques de estudio";
  const examLabel = exams.length
    ? `${exams.length === 1 ? "1 examen" : `${exams.length} exámenes`}: ${exams.map((exam) => `${exam.name}, ${exam.subject}`).join("; ")}`
    : "sin exámenes";
  return `${day} ${monthLabel}, ${sessionLabel}, ${examLabel}`;
}
