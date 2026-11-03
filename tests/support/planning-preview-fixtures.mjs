import {
  input,
  task,
  topic,
  exam,
  subject,
  uid,
  userId,
  weekly,
  override,
} from "./planning-engine-fixtures.mjs";
export const previewUserA = userId,
  previewUserB = uid(1, 2);
export function previewDatabase() {
  const data = input({
    subjects: [
      subject(1, { name: "Álgebra", color: "#2563eb" }),
      subject(2, { name: "Historia", color: "#10b981" }),
    ],
    topics: [topic(1, { title: "Matrices", difficulty: 4, importance: 5 })],
    exams: [exam(1, { name: "Parcial de álgebra", exam_date: "2026-11-03" })],
    tasks: [
      task(1, {
        title: "Repasar matrices",
        estimated_minutes: 90,
        completed_minutes: 30,
        importance: 4,
        topic_id: uid(3, 1),
        exam_id: uid(4, 1),
      }),
      task(2, {
        title: "Preparar ensayo",
        subject_id: uid(2, 2),
        estimated_minutes: 150,
        deadline: "2026-11-05",
      }),
      task(3, { title: "Lectura libre", subject_id: uid(2, 2), estimated_minutes: 60 }),
    ],
    weekly_availability: [
      weekly(1, 90),
      weekly(2, 60),
      weekly(3, 120),
      weekly(5, 60),
      weekly(6, 0),
    ],
    availability_overrides: [override("2026-11-04", 0)],
  });
  const stamp = { created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z" };
  return {
    subjects: [
      ...data.subjects,
      subject(99, { user_id: previewUserB, name: "Biología de B", color: "#8b5cf6" }),
    ].map((row) => ({
      difficulty: 3,
      progress: 0,
      next_exam_date: null,
      estimated_hours: null,
      ...stamp,
      ...row,
    })),
    exams: data.exams.map((row) => ({ description: null, ...stamp, ...row })),
    subject_topics: data.topics.map((row) => ({ position: 0, ...stamp, ...row })),
    study_tasks: [
      ...data.tasks,
      task(99, {
        user_id: previewUserB,
        subject_id: uid(2, 99),
        title: "Tarea privada de B",
        estimated_minutes: 45,
      }),
    ].map((row) => ({ ...stamp, ...row })),
    study_availability: [...data.weekly_availability, weekly(1, 60)].map((row, index) => ({
      id: uid(6, index + 1),
      ...stamp,
      ...row,
      ...(index === data.weekly_availability.length ? { user_id: previewUserB } : {}),
    })),
    availability_overrides: data.availability_overrides.map((row, index) => ({
      id: uid(7, index + 1),
      ...stamp,
      ...row,
    })),
  };
}
export function snapshotFromDatabase(
  db = previewDatabase(),
  userId = previewUserA,
  startDate = "2026-11-02",
) {
  return {
    userId,
    startDate,
    endDate: "2026-11-08",
    subjects: db.subjects.filter((row) => row.user_id === userId),
    exams: db.exams.filter((row) => row.user_id === userId),
    topics: db.subject_topics.filter((row) => row.user_id === userId),
    tasks: db.study_tasks.filter((row) => row.user_id === userId),
    weekly: db.study_availability.filter((row) => row.user_id === userId),
    overrides: db.availability_overrides.filter((row) => row.user_id === userId),
  };
}
