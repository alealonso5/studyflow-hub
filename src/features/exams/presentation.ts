import type { Exam } from "./types";

export function sortExams(exams: readonly Exam[]): Exam[] {
  return [...exams].sort(
    (a, b) => a.exam_date.localeCompare(b.exam_date) || a.id.localeCompare(b.id),
  );
}

export function getExamTiming(date: string, today: string): "past" | "today" | "upcoming" {
  return date < today ? "past" : date === today ? "today" : "upcoming";
}

export function getNextExamDate(
  exams: readonly Exam[],
  subjectId: string,
  today: string,
): string | null {
  return (
    sortExams(exams.filter((exam) => exam.subject_id === subjectId && exam.exam_date >= today))[0]
      ?.exam_date ?? null
  );
}
