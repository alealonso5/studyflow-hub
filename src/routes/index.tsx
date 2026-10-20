import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Clock3,
  FileText,
  FileType,
  Flame,
  Loader2,
  LogIn,
  LogOut,
  NotebookPen,
  Play,
  Sparkles,
  StickyNote,
  Target,
  Timer,
  Upload,
  type LucideIcon,
} from "lucide-react";

import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/useAuth";
import { cn } from "@/lib/utils";
import { subjectColorMap } from "@/lib/subject-colors";
import {
  student,
  focusToday,
  subjects,
  exams,
  recentDocs,
  weeklyActivity,
  todayPlan,
  type DocKind,
} from "@/lib/mock-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard · Academia" },
      {
        name: "description",
        content:
          "Tu panel de estudio: qué estudiar hoy, progreso semanal, próximos exámenes y documentos.",
      },
    ],
  }),
  component: Dashboard,
});

const docIcon: Record<DocKind, LucideIcon> = {
  pdf: FileText,
  doc: FileType,
  note: StickyNote,
};

const quickActions: { label: string; icon: LucideIcon; tone: string }[] = [
  { label: "Nuevo apunte", icon: NotebookPen, tone: "bg-primary-soft text-primary" },
  { label: "Subir PDF", icon: Upload, tone: "bg-success-soft text-success" },
  { label: "Pomodoro", icon: Timer, tone: "bg-warning-soft text-warning-foreground" },
  { label: "Nueva meta", icon: Target, tone: "bg-destructive-soft text-destructive" },
];

function Dashboard() {
  const hour = new Date().getHours();
  const greeting = hour < 14 ? "Buenos días" : hour < 21 ? "Buenas tardes" : "Buenas noches";
  const todayLabel = new Intl.DateTimeFormat("es", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const completedToday = todayPlan.filter((task) => task.done).length;
  const totalTodayMinutes = todayPlan.reduce((total, task) => total + task.minutes, 0);
  const pendingMinutes = todayPlan
    .filter((task) => !task.done)
    .reduce((total, task) => total + task.minutes, 0);
  const nextSession = todayPlan.find((task) => !task.done) ?? todayPlan[0];
  const urgentExam = exams[0];

  return (
    <AppLayout>
      <div className="space-y-6">
        <header className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="min-w-0">
            <Badge className="rounded-full border-primary/[0.15] bg-primary-soft px-3 py-1 text-primary hover:bg-primary-soft">
              {todayLabel}
            </Badge>
            <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">
              {greeting}, {student.name}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
              Hoy tienes {todayPlan.length} bloques preparados, {completedToday} completado y{" "}
              {pendingMinutes} minutos pendientes. Mantén el ritmo con una sesión clara y corta.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:items-end">
            <HomeAuthAction />
            <div className="grid grid-cols-2 gap-3 sm:flex">
              <HeaderMetric icon={Flame} label="Racha" value={`${student.streak} días`} />
              <HeaderMetric icon={Clock3} label="Hoy" value={`${totalTodayMinutes} min`} />
            </div>
          </div>
        </header>

        <section className="grid grid-cols-12 gap-5">
          <div className="col-span-12 xl:col-span-8">
            <TodayFocus />
          </div>
          <div className="col-span-12 xl:col-span-4">
            <NextRecommendedSession
              subject={nextSession.subject}
              topic={nextSession.topic}
              minutes={nextSession.minutes}
            />
          </div>
        </section>

        <section className="grid grid-cols-12 gap-5">
          <div className="col-span-12 lg:col-span-4">
            <WeeklyProgress />
          </div>
          <div className="col-span-12 lg:col-span-4">
            <UpcomingExams urgentExamTitle={urgentExam.title} />
          </div>
          <div className="col-span-12 lg:col-span-4">
            <StudyStreak />
          </div>
        </section>

        <section className="grid grid-cols-12 gap-5">
          <div className="col-span-12 xl:col-span-8">
            <SubjectProgress />
          </div>
          <div className="col-span-12 xl:col-span-4">
            <QuickActions />
          </div>
        </section>

        <RecentDocuments />
      </div>
    </AppLayout>
  );
}

function HomeAuthAction() {
  const { loading, signOut, user } = useAuth();

  async function handleSignOut() {
    try {
      await signOut();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo cerrar sesión.");
    }
  }

  if (loading) {
    return (
      <Button className="rounded-xl" disabled type="button" variant="outline">
        <Loader2 className="size-4 animate-spin" />
        Comprobando sesión
      </Button>
    );
  }

  if (user) {
    return (
      <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
        <Link
          to="/asignaturas"
          className="max-w-[220px] truncate rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground shadow-soft transition-colors hover:bg-accent"
        >
          {user.email}
        </Link>
        <Button className="rounded-xl" onClick={handleSignOut} type="button" variant="outline">
          <LogOut className="size-4" />
          Cerrar sesión
        </Button>
      </div>
    );
  }

  return (
    <Button asChild className="rounded-xl shadow-primary">
      <Link to="/login">
        <LogIn className="size-4" />
        Iniciar sesión
      </Link>
    </Button>
  );
}

function HeaderMetric({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3 shadow-soft">
      <div className="flex items-center gap-3">
        <div className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
          <Icon className="size-4" />
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase text-muted-foreground">{label}</p>
          <p className="text-sm font-bold text-foreground">{value}</p>
        </div>
      </div>
    </div>
  );
}

function TodayFocus() {
  return (
    <div className="relative min-h-[300px] overflow-hidden rounded-3xl p-6 text-primary-foreground shadow-card sm:p-7 lg:p-8 bg-[var(--gradient-hero)]">
      <div className="relative z-10 flex h-full max-w-3xl flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.14] px-3 py-1 text-xs font-bold uppercase backdrop-blur">
            <Sparkles className="size-3.5" />
            Foco de hoy
          </span>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/[0.82]">
            {focusToday.minutes} min · {focusToday.subject}
          </span>
        </div>

        <h2 className="mt-6 max-w-2xl text-3xl font-bold leading-tight sm:text-4xl">
          {focusToday.topic}
        </h2>
        <p className="mt-4 max-w-xl text-sm leading-6 text-white/[0.82] sm:text-base">
          {focusToday.detail}
        </p>

        <div className="mt-auto flex flex-wrap items-center gap-3 pt-8">
          <Button className="h-11 rounded-2xl bg-white px-5 font-bold text-primary shadow-lg transition-transform hover:scale-[1.02] hover:bg-white active:scale-[0.98]">
            <Play className="size-4 fill-primary" />
            Empezar sesión
          </Button>
          <Button
            variant="ghost"
            className="h-11 rounded-2xl bg-white/10 px-5 font-bold text-white hover:bg-white/[0.16] hover:text-white"
          >
            Ver plan
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>

      <div className="absolute bottom-0 right-0 hidden h-full w-64 bg-[linear-gradient(135deg,transparent,oklch(1_0_0_/_0.16))] sm:block" />
    </div>
  );
}

function NextRecommendedSession({
  subject,
  topic,
  minutes,
}: {
  subject: string;
  topic: string;
  minutes: number;
}) {
  return (
    <div className="flex h-full min-h-[300px] flex-col rounded-3xl border border-border bg-card p-6 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase text-muted-foreground">Siguiente sesión</p>
          <h2 className="mt-2 text-xl font-bold text-foreground">Recomendación inteligente</h2>
        </div>
        <div className="grid size-11 place-items-center rounded-2xl bg-success-soft text-success">
          <BookOpenCheck className="size-5" />
        </div>
      </div>

      <div className="my-6 rounded-2xl bg-muted/70 p-4">
        <p className="text-sm font-bold text-foreground">{topic}</p>
        <p className="mt-1 text-xs font-medium text-muted-foreground">{subject}</p>
      </div>

      <div className="mt-auto grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-background p-3">
          <p className="text-[11px] font-bold uppercase text-muted-foreground">Duración</p>
          <p className="mt-1 text-lg font-bold text-foreground">{minutes} min</p>
        </div>
        <div className="rounded-2xl border border-border bg-background p-3">
          <p className="text-[11px] font-bold uppercase text-muted-foreground">Modo</p>
          <p className="mt-1 text-lg font-bold text-foreground">Deep work</p>
        </div>
      </div>

      <Button className="mt-4 h-11 rounded-2xl font-bold shadow-primary">
        <Timer className="size-4" />
        Preparar sesión
      </Button>
    </div>
  );
}

function WeeklyProgress() {
  return (
    <div className="flex h-full flex-col rounded-3xl border border-border bg-card p-6 shadow-card">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-bold uppercase text-muted-foreground">Progreso semanal</p>
          <h2 className="mt-1 text-xl font-bold text-foreground">
            {student.weeklyDoneHours}/{student.weeklyGoalHours} horas
          </h2>
        </div>
        <ProgressRing value={student.weeklyProgress} />
      </div>

      <div className="mt-6 grid grid-cols-7 gap-1.5">
        {weeklyActivity.map((day) => (
          <div key={day.day} className="flex flex-col items-center gap-2">
            <div
              className={cn(
                "h-16 w-full rounded-xl border transition-colors",
                day.done ? "border-success/20 bg-success" : "border-border bg-muted",
              )}
              title={`${day.hours} h`}
            />
            <span className="text-[11px] font-bold text-muted-foreground">{day.day}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function UpcomingExams({ urgentExamTitle }: { urgentExamTitle: string }) {
  return (
    <div className="flex h-full flex-col rounded-3xl border border-border bg-card p-6 shadow-card">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase text-muted-foreground">Próximos exámenes</p>
          <h2 className="mt-1 text-xl font-bold text-foreground">{urgentExamTitle}</h2>
        </div>
        <Link to="/calendario" className="text-sm font-bold text-primary hover:underline">
          Ver
        </Link>
      </div>

      <div className="space-y-3">
        {exams.map((exam) => (
          <div
            key={exam.id}
            className={cn(
              "flex items-center gap-3 rounded-2xl border p-3 transition-colors hover:bg-muted/60",
              exam.urgent
                ? "border-destructive/20 bg-destructive-soft/60"
                : "border-border bg-background",
            )}
          >
            <div
              className={cn(
                "grid size-12 shrink-0 place-items-center rounded-xl text-center leading-none",
                exam.urgent
                  ? "bg-destructive text-destructive-foreground"
                  : "bg-primary-soft text-primary",
              )}
            >
              <span className="text-base font-bold">{exam.day}</span>
              <span className="text-[10px] font-bold uppercase">{exam.month}</span>
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">{exam.title}</p>
              <p className="truncate text-xs font-medium text-muted-foreground">
                {exam.subject} · {exam.when}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function StudyStreak() {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-card">
      <div className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-muted-foreground">Racha activa</p>
            <h2 className="mt-1 text-4xl font-bold text-foreground">{student.streak}</h2>
          </div>
          <div className="grid size-14 place-items-center rounded-3xl bg-warning-soft text-warning-foreground">
            <Flame className="size-7" />
          </div>
        </div>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Días consecutivos de estudio. La constancia pesa más que una sesión perfecta.
        </p>
      </div>
      <div className="mt-auto grid grid-cols-7 gap-1.5 border-t border-border bg-muted/[0.45] p-4">
        {weeklyActivity.map((day) => (
          <div key={day.day} className="flex flex-col items-center gap-2">
            <span
              className={cn(
                "grid size-8 place-items-center rounded-full text-xs font-bold",
                day.done ? "bg-success text-success-foreground" : "bg-card text-muted-foreground",
              )}
            >
              {day.done ? <CheckCircle2 className="size-4" /> : day.day}
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">{day.day}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SubjectProgress() {
  return (
    <div className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase text-muted-foreground">Asignaturas</p>
          <h2 className="mt-1 text-xl font-bold text-foreground">Progreso por materia</h2>
        </div>
        <Link
          to="/asignaturas"
          className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline"
        >
          Todas
          <ArrowRight className="size-4" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {subjects.slice(0, 4).map((subject) => {
          const colors = subjectColorMap[subject.color];
          const percent = Math.round((subject.topicsDone / subject.topicsTotal) * 100);
          return (
            <Link
              key={subject.id}
              to="/asignaturas"
              className="card-lift rounded-2xl border border-border bg-background p-4"
            >
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "grid size-11 shrink-0 place-items-center rounded-2xl text-sm font-bold",
                    colors.soft,
                    colors.text,
                  )}
                >
                  {subject.code}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-sm font-bold text-foreground">{subject.name}</h3>
                    <span className="text-sm font-bold text-foreground">{percent}%</span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">
                    {subject.topicsDone}/{subject.topicsTotal} temas · {subject.docs} docs
                  </p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-700",
                        colors.bar,
                      )}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function QuickActions() {
  return (
    <div className="h-full rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
      <div className="mb-5">
        <p className="text-xs font-bold uppercase text-muted-foreground">Acciones rápidas</p>
        <h2 className="mt-1 text-xl font-bold text-foreground">Captura y organiza</h2>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {quickActions.map((action) => (
          <button
            key={action.label}
            type="button"
            className="card-lift flex min-h-28 flex-col items-start justify-between rounded-2xl border border-border bg-background p-4 text-left"
          >
            <span className={cn("grid size-10 place-items-center rounded-2xl", action.tone)}>
              <action.icon className="size-5" />
            </span>
            <span className="text-sm font-bold text-foreground">{action.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function RecentDocuments() {
  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase text-muted-foreground">Biblioteca</p>
          <h2 className="mt-1 text-xl font-bold text-foreground">Documentos recientes</h2>
        </div>
        <Link
          to="/documentos"
          className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline"
        >
          Abrir
          <ArrowRight className="size-4" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {recentDocs.map((doc) => {
          const Icon = docIcon[doc.kind];
          return (
            <div
              key={doc.id}
              className="card-lift flex min-h-24 items-center gap-3 rounded-2xl border border-border bg-background p-4"
            >
              <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
                <Icon className="size-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-foreground">{doc.name}</p>
                <p className="mt-1 truncate text-xs font-medium text-muted-foreground">
                  {doc.subject} · {doc.when}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ProgressRing({ value }: { value: number }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (value / 100) * circumference;

  return (
    <div className="relative grid size-20 place-items-center">
      <svg className="size-full -rotate-90" viewBox="0 0 64 64">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="var(--color-muted)"
          strokeWidth="7"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="var(--color-success)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.8s cubic-bezier(0.16, 1, 0.3, 1)" }}
        />
      </svg>
      <span className="absolute text-sm font-bold text-foreground">{value}%</span>
    </div>
  );
}
