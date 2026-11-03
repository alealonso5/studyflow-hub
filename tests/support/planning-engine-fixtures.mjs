export const userId = "10000000-0000-4000-8000-000000000001";
export const uid = (group, number) =>
  String(group) + "0000000-0000-4000-8000-" + String(number).padStart(12, "0");
export const subject = (number, patch = {}) => ({
  id: uid(2, number),
  user_id: userId,
  name: "Asignatura " + number,
  ...patch,
});
export const topic = (number, patch = {}) => ({
  id: uid(3, number),
  user_id: userId,
  subject_id: uid(2, 1),
  title: "Tema " + number,
  difficulty: 3,
  importance: 3,
  mastery_level: null,
  ...patch,
});
export const exam = (number, patch = {}) => ({
  id: uid(4, number),
  user_id: userId,
  subject_id: uid(2, 1),
  name: "Examen " + number,
  exam_date: "2026-11-04",
  ...patch,
});
export const task = (number, patch = {}) => ({
  id: uid(5, number),
  user_id: userId,
  subject_id: uid(2, 1),
  topic_id: null,
  exam_id: null,
  title: "Tarea " + number,
  estimated_minutes: 90,
  completed_minutes: 0,
  importance: 3,
  deadline: null,
  status: "pending",
  ...patch,
});
export const weekly = (day, minutes = 120) => ({
  user_id: userId,
  iso_weekday: day,
  available_minutes: minutes,
});
export const override = (date, minutes) => ({
  user_id: userId,
  availability_date: date,
  available_minutes: minutes,
});
export const input = (patch = {}) => ({
  user_id: userId,
  start_date: "2026-11-02",
  subjects: [subject(1), subject(2)],
  exams: [],
  topics: [],
  tasks: [],
  weekly_availability: [1, 2, 3, 4, 5, 6, 7].map((day) => weekly(day)),
  availability_overrides: [],
  ...patch,
});
export function deepFreeze(value) {
  Object.freeze(value);
  for (const child of Object.values(value))
    if (child && typeof child === "object" && !Object.isFrozen(child)) deepFreeze(child);
  return value;
}
