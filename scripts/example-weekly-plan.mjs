// Offline, synthetic example only. No credentials, network or database.
import { generateWeeklyPlan } from "../src/features/planning/engine/index.ts";

const user = "10000000-0000-4000-8000-000000000001";
const algebra = "20000000-0000-4000-8000-000000000001";
const history = "20000000-0000-4000-8000-000000000002";
const topic = "30000000-0000-4000-8000-000000000001";
const exam = "40000000-0000-4000-8000-000000000001";
const task = (number, patch) => ({
  id: "50000000-0000-4000-8000-" + String(number).padStart(12, "0"),
  user_id: user,
  subject_id: history,
  topic_id: null,
  exam_id: null,
  title: "",
  estimated_minutes: 60,
  completed_minutes: 0,
  importance: 3,
  deadline: null,
  status: "pending",
  ...patch,
});
const input = {
  user_id: user,
  start_date: "2026-11-02",
  max_block_minutes: 60,
  subjects: [
    { id: algebra, user_id: user, name: "Álgebra" },
    { id: history, user_id: user, name: "Historia" },
  ],
  exams: [
    { id: exam, user_id: user, subject_id: algebra, name: "Parcial", exam_date: "2026-11-03" },
  ],
  topics: [
    {
      id: topic,
      user_id: user,
      subject_id: algebra,
      title: "Matrices",
      difficulty: 4,
      importance: 5,
      mastery_level: null,
    },
  ],
  tasks: [
    task(1, {
      subject_id: algebra,
      topic_id: topic,
      exam_id: exam,
      title: "Repasar matrices",
      estimated_minutes: 90,
      completed_minutes: 30,
      importance: 4,
    }),
    task(2, { title: "Preparar ensayo", estimated_minutes: 150, deadline: "2026-11-05" }),
    task(3, { title: "Lectura libre", estimated_minutes: 60 }),
  ],
  weekly_availability: [
    { user_id: user, iso_weekday: 1, available_minutes: 90 },
    { user_id: user, iso_weekday: 2, available_minutes: 60 },
    { user_id: user, iso_weekday: 3, available_minutes: 120 },
    { user_id: user, iso_weekday: 5, available_minutes: 60 },
    { user_id: user, iso_weekday: 6, available_minutes: 0 },
  ],
  availability_overrides: [
    { user_id: user, availability_date: "2026-11-04", available_minutes: 0 },
  ],
};
console.log(JSON.stringify({ input, proposal: generateWeeklyPlan(input) }, null, 2));
