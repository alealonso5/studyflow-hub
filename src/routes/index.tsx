import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Sparkles,
  Play,
  Clock,
  Flame,
  CalendarDays,
  ArrowRight,
  Upload,
  NotebookPen,
  Timer,
  Target,
  FileText,
  FileType,
  StickyNote,
} from "lucide-react";

import { AppLayout } from "@/components/layout/AppLayout";
import { cn } from "@/lib/utils";
import { subjectColorMap } from "@/lib/subject-colors";
import {
  student,
  focusToday,
  subjects,
  exams,
  recentDocs,
  weeklyActivity,
  type DocKind,
} from "@/lib/mock-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard · Academia" },
      { name: "description", content: "Tu panel de estudio: qué estudiar hoy, progreso semanal, próximos exámenes y documentos." },
    ],
  }),
  component: Dashboard,
});

const docIcon: Record<DocKind, typeof FileText> = {
  pdf: FileText,
  doc: FileType,
  note: StickyNote,
};

function Dashboard() {
  const greeting = new Date().getHours() < 14 ? "Buenos días" : new Date().getHours() < 21 ? "Buenas tardes" : "Buenas noches";

  return (
    <AppLayout>
      {/* Greeting */}
      <header className="mb-8 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {greeting}, {student.name} 👋
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
            Tienes 3 tareas para hoy y un examen en 4 días. Vamos a por ello.
          </p>
        </div>
        <div className="hidden items-center gap-2 rounded-full bg-card px-4 py-2 shadow-soft ring-1 ring-border sm:flex">
          <Flame className="size-4 text-amber-500" />
          <span className="text-sm font-bold text-foreground">{student.streak}</span>
          <span className="text-xs font-medium text-muted-foreground">días de racha</span>
        </div>
      </header>

      <div className="grid grid-cols-12 gap-5">
        {/* Focus card */}
        <section className="col-span-12 lg:col-span-8">
          <div className="relative h-full overflow-hidden rounded-3xl p-7 text-primary-foreground shadow-card sm:p-8" style={{ background: "var(--gradient-hero)" }}>
            <div className="relative z-10 flex h-full flex-col">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider backdrop-blur">
                <Sparkles className="size-3.5" /> Qué estudiar hoy
              </span>
              <h2 className="mt-4 text-pretty text-2xl font-bold leading-tight sm:text-3xl">{focusToday.topic}</h2>
              <p className="mt-3 max-w-md text-pretty text-sm text-white/80">{focusToday.detail}</p>
              <div className="mt-auto flex flex-wrap items-center gap-4 pt-7">
                <button className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-primary shadow-lg transition-transform hover:scale-[1.03] active:scale-95">
                  <Play className="size-4 fill-primary" /> Empezar a estudiar
                </button>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80">
                  <Clock className="size-4" /> {focusToday.minutes} min · {focusToday.subject}
                </span>
              </div>
            </div>
            <div className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-white/10 blur-2xl" />
          </div>
        </section>

        {/* Weekly progress */}
        <section className="col-span-12 lg:col-span-4">
          <div className="flex h-full flex-col rounded-3xl bg-card p-6 shadow-card ring-1 ring-border">
            <h3 className="text-sm font-semibold text-foreground">Progreso semanal</h3>
            <div className="mt-5 flex items-center justify-center">
              <ProgressRing value={student.weeklyProgress} />
            </div>
            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Objetivo semanal</span>
                <span className="font-semibold text-foreground">
                  {student.weeklyDoneHours} / {student.weeklyGoalHours} h
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-success transition-[width] duration-700" style={{ width: `${student.weeklyProgress}%` }} />
              </div>
            </div>
            <div className="mt-5 grid grid-cols-7 gap-1.5">
              {weeklyActivity.map((d, i) => (
                <div key={i} className="flex flex-col items-center gap-1.5">
                  <div
                    className={cn(
                      "h-9 w-full rounded-md transition-colors",
                      d.done ? "bg-success" : "bg-muted",
                    )}
                    title={`${d.hours} h`}
                  />
                  <span className="text-[10px] font-medium text-muted-foreground">{d.day}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Upcoming exams */}
        <section className="col-span-12 lg:col-span-5">
          <div className="flex h-full flex-col rounded-3xl bg-card p-6 shadow-card ring-1 ring-border">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <CalendarDays className="size-4 text-primary" /> Próximos exámenes
              </h3>
              <Link to="/calendario" className="text-xs font-semibold text-primary hover:underline">
                Ver todos
              </Link>
            </div>
            <div className="space-y-3">
              {exams.map((exam) => (
                <div
                  key={exam.id}
                  className={cn(
                    "flex items-center gap-4 rounded-2xl border-l-4 bg-muted/40 p-3 transition-colors hover:bg-muted",
                    exam.urgent ? "border-destructive" : "border-border",
                  )}
                >
                  <div
                    className={cn(
                      "grid size-12 shrink-0 place-items-center rounded-xl text-center leading-none",
                      exam.urgent ? "bg-destructive-soft text-destructive" : "bg-secondary text-secondary-foreground",
                    )}
                  >
                    <span className="text-base font-bold">{exam.day}</span>
                    <span className="text-[10px] font-semibold uppercase">{exam.month}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{exam.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{exam.subject} · {exam.when}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Quick actions */}
        <section className="col-span-12 lg:col-span-7">
          <div className="flex h-full flex-col rounded-3xl p-6 text-sidebar-foreground shadow-card" style={{ background: "var(--gradient-navy)" }}>
            <h3 className="text-sm font-semibold">Acciones rápidas</h3>
            <div className="mt-4 grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
              <QuickAction icon={NotebookPen} label="Nuevo apunte" />
              <QuickAction icon={Upload} label="Subir PDF" />
              <QuickAction icon={Timer} label="Pomodoro" />
              <QuickAction icon={Target} label="Nueva meta" />
            </div>
          </div>
        </section>

        {/* Subjects */}
        <section className="col-span-12">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Tus asignaturas</h3>
            <Link to="/asignaturas" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              Ver todas <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {subjects.slice(0, 4).map((s) => {
              const c = subjectColorMap[s.color];
              const pct = Math.round((s.topicsDone / s.topicsTotal) * 100);
              return (
                <Link
                  key={s.id}
                  to="/asignaturas"
                  className="card-lift rounded-2xl bg-card p-5 shadow-soft ring-1 ring-border"
                >
                  <div className={cn("grid size-10 place-items-center rounded-xl text-sm font-bold", c.soft, c.text)}>
                    {s.code}
                  </div>
                  <h4 className="mt-4 truncate text-sm font-semibold text-foreground">{s.name}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">{s.topicsDone}/{s.topicsTotal} temas · {s.docs} docs</p>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className={cn("h-full rounded-full transition-[width] duration-700", c.bar)} style={{ width: `${pct}%` }} />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Recent documents */}
        <section className="col-span-12">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Documentos recientes</h3>
            <Link to="/documentos" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              Ir a documentos <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentDocs.map((doc) => {
              const Icon = docIcon[doc.kind];
              return (
                <div
                  key={doc.id}
                  className="card-lift flex items-center gap-3 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-border"
                >
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                    <Icon className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{doc.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{doc.subject} · {doc.when}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </AppLayout>
  );
}

function ProgressRing({ value }: { value: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const offset = c - (value / 100) * c;
  return (
    <div className="relative grid size-36 place-items-center">
      <svg className="size-full -rotate-90" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--color-muted)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="var(--color-success)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.8s cubic-bezier(0.16,1,0.3,1)" }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-3xl font-bold text-foreground">{value}%</span>
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">completado</span>
      </div>
    </div>
  );
}

function QuickAction({ icon: Icon, label }: { icon: typeof Upload; label: string }) {
  return (
    <button className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/10 p-4 text-center transition-colors hover:bg-white/20">
      <Icon className="size-5" />
      <span className="text-xs font-semibold">{label}</span>
    </button>
  );
}
