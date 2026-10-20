import {
  LayoutDashboard,
  BookOpen,
  FolderClosed,
  Calendar,
  ListChecks,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
}

export const navItems: NavItem[] = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard },
  { label: "Asignaturas", to: "/asignaturas", icon: BookOpen },
  { label: "Documentos", to: "/documentos", icon: FolderClosed },
  { label: "Calendario", to: "/calendario", icon: Calendar },
  { label: "Plan de estudio", to: "/plan", icon: ListChecks },
];

// Fictional profile used only by the prototype's demonstration screens.
export const student = {
  name: "Demo",
  fullName: "Estudiante de ejemplo",
  degree: "Ingeniería Informática",
  initials: "DE",
  streak: 12,
  weeklyGoalHours: 25,
  weeklyDoneHours: 18,
  weeklyProgress: 72,
};

export type SubjectColor = "blue" | "green" | "amber" | "violet" | "rose" | "cyan";

export interface Subject {
  id: string;
  name: string;
  code: string;
  color: SubjectColor;
  topicsDone: number;
  topicsTotal: number;
  docs: number;
  nextExam?: string;
}

export const subjects: Subject[] = [
  {
    id: "algoritmos",
    name: "Algoritmos II",
    code: "AL",
    color: "blue",
    topicsDone: 12,
    topicsTotal: 15,
    docs: 23,
    nextExam: "22 Oct",
  },
  {
    id: "calculo",
    name: "Cálculo II",
    code: "CA",
    color: "violet",
    topicsDone: 5,
    topicsTotal: 15,
    docs: 14,
    nextExam: "27 Oct",
  },
  {
    id: "fisica",
    name: "Física Aplicada",
    code: "FA",
    color: "green",
    topicsDone: 8,
    topicsTotal: 12,
    docs: 18,
  },
  {
    id: "bases",
    name: "Bases de Datos",
    code: "BD",
    color: "amber",
    topicsDone: 6,
    topicsTotal: 10,
    docs: 9,
    nextExam: "3 Nov",
  },
  {
    id: "redes",
    name: "Redes",
    code: "RE",
    color: "cyan",
    topicsDone: 3,
    topicsTotal: 11,
    docs: 7,
  },
  {
    id: "ia",
    name: "Inteligencia Artificial",
    code: "IA",
    color: "rose",
    topicsDone: 9,
    topicsTotal: 14,
    docs: 12,
  },
];

export interface Exam {
  id: string;
  subject: string;
  title: string;
  day: string;
  month: string;
  when: string;
  urgent?: boolean;
}

export const exams: Exam[] = [
  {
    id: "e1",
    subject: "Algoritmos II",
    title: "Parcial: Grafos",
    day: "22",
    month: "Oct",
    when: "En 4 días · 09:00",
    urgent: true,
  },
  {
    id: "e2",
    subject: "Cálculo II",
    title: "Parcial: Series",
    day: "27",
    month: "Oct",
    when: "En 9 días · 11:30",
  },
  {
    id: "e3",
    subject: "Bases de Datos",
    title: "Final teórico",
    day: "03",
    month: "Nov",
    when: "En 16 días · 16:00",
  },
];

export type DocKind = "pdf" | "doc" | "note";

export interface RecentDoc {
  id: string;
  name: string;
  subject: string;
  kind: DocKind;
  when: string;
}

export const recentDocs: RecentDoc[] = [
  {
    id: "d1",
    name: "Apuntes_Grafos_U3.pdf",
    subject: "Algoritmos II",
    kind: "pdf",
    when: "Hace 2 horas",
  },
  { id: "d2", name: "Teoria_Series.docx", subject: "Cálculo II", kind: "doc", when: "Ayer" },
  {
    id: "d3",
    name: "Resumen_Termodinamica.pdf",
    subject: "Física Aplicada",
    kind: "pdf",
    when: "Lunes",
  },
  {
    id: "d4",
    name: "Esquema_Normalizacion.note",
    subject: "Bases de Datos",
    kind: "note",
    when: "12 Oct",
  },
];

export interface StudyTask {
  id: string;
  subject: string;
  topic: string;
  minutes: number;
  done: boolean;
}

export const todayPlan: StudyTask[] = [
  {
    id: "t1",
    subject: "Algoritmos II",
    topic: "Repaso: recorridos BFS y DFS",
    minutes: 45,
    done: false,
  },
  {
    id: "t2",
    subject: "Cálculo II",
    topic: "Ejercicios de series de potencias",
    minutes: 30,
    done: false,
  },
  {
    id: "t3",
    subject: "Física Aplicada",
    topic: "Lectura: segundo principio",
    minutes: 20,
    done: true,
  },
];

export const focusToday = {
  subject: "Algoritmos II",
  topic: "Recorridos en grafos: BFS y DFS",
  detail:
    "Repaso intensivo de cara al parcial del viernes. Incluye 15 ejercicios prácticos resueltos.",
  minutes: 45,
};

export interface FolderInfo {
  name: "Apuntes" | "Exámenes" | "Tipo test";
  count: number;
  comingSoon?: boolean;
}

export const subjectFolders: FolderInfo[] = [
  { name: "Apuntes", count: 12 },
  { name: "Exámenes", count: 4 },
  { name: "Tipo test", count: 0, comingSoon: true },
];

export const weeklyActivity = [
  { day: "L", hours: 3.5, done: true },
  { day: "M", hours: 2.0, done: true },
  { day: "X", hours: 4.0, done: true },
  { day: "J", hours: 3.0, done: true },
  { day: "V", hours: 2.5, done: true },
  { day: "S", hours: 3.0, done: true },
  { day: "D", hours: 0, done: false },
];

export const studyPlanWeeks = [
  {
    week: "Esta semana",
    range: "14 – 20 Oct",
    progress: 72,
    tasks: [
      {
        id: "p1",
        subject: "Algoritmos II",
        topic: "Grafos: BFS, DFS y caminos mínimos",
        done: true,
      },
      {
        id: "p2",
        subject: "Cálculo II",
        topic: "Series numéricas y criterios de convergencia",
        done: true,
      },
      {
        id: "p3",
        subject: "Física Aplicada",
        topic: "Segundo principio de la termodinámica",
        done: false,
      },
      { id: "p4", subject: "Bases de Datos", topic: "Normalización hasta 3FN", done: false },
    ],
  },
  {
    week: "Próxima semana",
    range: "21 – 27 Oct",
    progress: 0,
    tasks: [
      { id: "p5", subject: "Algoritmos II", topic: "Programación dinámica", done: false },
      { id: "p6", subject: "Cálculo II", topic: "Series de potencias y Taylor", done: false },
      { id: "p7", subject: "Redes", topic: "Capa de transporte: TCP/UDP", done: false },
    ],
  },
];

export const calendarEvents: Record<number, { label: string; type: "exam" | "study" | "class" }[]> =
  {
    18: [{ label: "Algoritmos II", type: "study" }],
    20: [{ label: "Cálculo II", type: "class" }],
    22: [{ label: "Parcial Grafos", type: "exam" }],
    24: [{ label: "Física", type: "study" }],
    27: [{ label: "Parcial Series", type: "exam" }],
  };
