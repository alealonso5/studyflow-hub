import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Clock3,
  Edit3,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { type FormEvent, type ReactNode, useMemo, useState } from "react";

import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  createSubject,
  deleteSubject,
  getSubjects,
  updateSubject,
} from "@/features/subjects/subjects.api";
import { useAuth } from "@/features/auth/useAuth";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import type { CreateSubjectInput, Subject } from "@/features/subjects/types";

export const Route = createFileRoute("/asignaturas")({
  head: () => ({
    meta: [
      { title: "Asignaturas - Academia" },
      {
        name: "description",
        content: "Todas tus asignaturas con su progreso, documentos y proximos examenes.",
      },
    ],
  }),
  component: Asignaturas,
});

type SubjectFormValues = {
  name: string;
  color: string;
  difficulty: string;
  progress: string;
  next_exam_date: string;
  estimated_hours: string;
};

type SubjectFormErrors = Partial<Record<keyof SubjectFormValues | "form", string>>;

const emptyForm: SubjectFormValues = {
  name: "",
  color: "#2563eb",
  difficulty: "3",
  progress: "0",
  next_exam_date: "",
  estimated_hours: "",
};

const difficultyLabels = ["Muy baja", "Baja", "Media", "Alta", "Muy alta"];

function Asignaturas() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [formValues, setFormValues] = useState<SubjectFormValues>(emptyForm);
  const [formErrors, setFormErrors] = useState<SubjectFormErrors>({});
  const { error: authError, loading: authLoading, user } = useAuth();

  const subjectsQuery = useQuery({
    queryKey: ["subjects", user?.id],
    queryFn: () => getSubjects(user!.id),
    enabled: Boolean(isSupabaseConfigured && user?.id),
  });

  const saveMutation = useMutation({
    mutationFn: (input: CreateSubjectInput) => {
      if (!user) {
        throw new Error("Inicia sesion para gestionar tus asignaturas.");
      }

      if (editingSubject) {
        return updateSubject(editingSubject.id, input);
      }

      return createSubject(user.id, input);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["subjects", user?.id] });
      closeDialog();
    },
    onError: (error) => {
      setFormErrors({ form: error.message });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSubject,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["subjects", user?.id] });
    },
  });

  const subjects = useMemo(() => subjectsQuery.data ?? [], [subjectsQuery.data]);
  const isInitialLoading = authLoading || subjectsQuery.isLoading;
  const pageError = authError ?? subjectsQuery.error?.message;

  const totalProgress = useMemo(() => {
    if (subjects.length === 0) {
      return 0;
    }

    return Math.round(
      subjects.reduce((sum, subject) => sum + subject.progress, 0) / subjects.length,
    );
  }, [subjects]);

  function openCreateDialog() {
    setEditingSubject(null);
    setFormValues(emptyForm);
    setFormErrors({});
    setDialogOpen(true);
  }

  function openEditDialog(subject: Subject) {
    setEditingSubject(subject);
    setFormValues({
      name: subject.name,
      color: subject.color,
      difficulty: String(subject.difficulty),
      progress: String(subject.progress),
      next_exam_date: subject.next_exam_date ?? "",
      estimated_hours: subject.estimated_hours === null ? "" : String(subject.estimated_hours),
    });
    setFormErrors({});
    setDialogOpen(true);
  }

  function closeDialog() {
    setDialogOpen(false);
    setEditingSubject(null);
    setFormValues(emptyForm);
    setFormErrors({});
  }

  function updateField(field: keyof SubjectFormValues, value: string) {
    setFormValues((current) => ({ ...current, [field]: value }));
    setFormErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseSubjectForm(formValues);

    if ("errors" in parsed) {
      setFormErrors(parsed.errors);
      return;
    }

    saveMutation.mutate(parsed.input);
  }

  function handleDelete(subject: Subject) {
    const confirmed = window.confirm(
      `Eliminar "${subject.name}"? Esta accion no se puede deshacer.`,
    );

    if (confirmed) {
      deleteMutation.mutate(subject.id);
    }
  }

  const headerAction = (
    <Button
      className="rounded-xl shadow-primary transition-transform hover:scale-[1.03] active:scale-95"
      disabled={!user || !isSupabaseConfigured}
      onClick={openCreateDialog}
      type="button"
    >
      <Plus className="size-4" />
      Nueva asignatura
    </Button>
  );

  return (
    <AppLayout>
      <PageHeader
        title="Asignaturas"
        subtitle="Gestiona tus asignaturas reales, su dificultad, progreso y proximos examenes."
        action={headerAction}
      />

      {!isSupabaseConfigured ? (
        <ConfigState />
      ) : authError ? (
        <ErrorState
          message={pageError ?? "No se pudo comprobar la sesion."}
          onRetry={() => window.location.reload()}
        />
      ) : authLoading ? (
        <LoadingGrid />
      ) : !user ? (
        <SignedOutState />
      ) : (
        <div className="space-y-6">
          <section className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Asignaturas" value={String(subjects.length)} />
            <StatCard label="Progreso medio" value={`${totalProgress}%`} />
            <StatCard
              label="Horas estimadas"
              value={formatTotalHours(subjects)}
              muted={subjects.every((subject) => subject.estimated_hours === null)}
            />
          </section>

          {subjectsQuery.isError ? (
            <ErrorState
              message={pageError ?? "No se pudieron cargar las asignaturas."}
              onRetry={subjectsQuery.refetch}
            />
          ) : isInitialLoading ? (
            <LoadingGrid />
          ) : subjects.length === 0 ? (
            <EmptyState onCreate={openCreateDialog} />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {subjects.map((subject) => (
                <SubjectCard
                  key={subject.id}
                  subject={subject}
                  isDeleting={deleteMutation.isPending && deleteMutation.variables === subject.id}
                  onDelete={handleDelete}
                  onEdit={openEditDialog}
                />
              ))}
            </div>
          )}

          {deleteMutation.isError ? (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertTitle>No se pudo borrar la asignatura</AlertTitle>
              <AlertDescription>{deleteMutation.error.message}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      )}

      <SubjectDialog
        errors={formErrors}
        isEditing={Boolean(editingSubject)}
        isSaving={saveMutation.isPending}
        onClose={closeDialog}
        onFieldChange={updateField}
        onSubmit={handleSubmit}
        open={dialogOpen}
        values={formValues}
      />
    </AppLayout>
  );
}

function SubjectCard({
  subject,
  isDeleting,
  onDelete,
  onEdit,
}: {
  subject: Subject;
  isDeleting: boolean;
  onDelete: (subject: Subject) => void;
  onEdit: (subject: Subject) => void;
}) {
  return (
    <Card className="card-lift overflow-hidden rounded-3xl border-border shadow-card">
      <CardContent className="flex h-full flex-col p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="grid size-12 shrink-0 place-items-center rounded-2xl text-sm font-bold text-white shadow-soft"
              style={{ backgroundColor: subject.color }}
            >
              {getSubjectCode(subject.name)}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-lg font-bold tracking-tight text-foreground">
                {subject.name}
              </h3>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <BookOpen className="size-3.5" />
                Dificultad {subject.difficulty}/5 - {difficultyLabels[subject.difficulty - 1]}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 gap-1">
            <Button
              aria-label={`Editar ${subject.name}`}
              onClick={() => onEdit(subject)}
              size="icon"
              type="button"
              variant="ghost"
            >
              <Edit3 className="size-4" />
            </Button>
            <Button
              aria-label={`Eliminar ${subject.name}`}
              disabled={isDeleting}
              onClick={() => onDelete(subject)}
              size="icon"
              type="button"
              variant="ghost"
            >
              {isDeleting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
            </Button>
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Progreso</span>
            <span className="font-semibold text-foreground">{subject.progress}%</span>
          </div>
          <Progress value={subject.progress} className="h-2" />
        </div>

        <div className="mt-5 grid gap-2 text-sm text-muted-foreground">
          <InfoRow
            icon={<CalendarClock className="size-4" />}
            label={
              subject.next_exam_date
                ? `Proximo examen: ${formatDate(subject.next_exam_date)}`
                : "Sin proximo examen"
            }
          />
          <InfoRow
            icon={<Clock3 className="size-4" />}
            label={
              subject.estimated_hours === null
                ? "Horas estimadas sin definir"
                : `${subject.estimated_hours} h estimadas`
            }
          />
          <InfoRow
            icon={<FileText className="size-4" />}
            label="Documentos conectaran en la siguiente fase"
          />
        </div>

        <Button asChild className="mt-5 rounded-xl" variant="secondary">
          <Link to="/documentos" search={{ subjectId: subject.id }}>
            Ver documentos
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function SubjectDialog({
  errors,
  isEditing,
  isSaving,
  onClose,
  onFieldChange,
  onSubmit,
  open,
  values,
}: {
  errors: SubjectFormErrors;
  isEditing: boolean;
  isSaving: boolean;
  onClose: () => void;
  onFieldChange: (field: keyof SubjectFormValues, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  open: boolean;
  values: SubjectFormValues;
}) {
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? undefined : onClose())}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-3xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Editar asignatura" : "Nueva asignatura"}</DialogTitle>
          <DialogDescription>
            Guarda los datos basicos para que el dashboard pueda trabajar con asignaturas reales.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-5" onSubmit={onSubmit}>
          {errors.form ? (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertTitle>No se pudo guardar</AlertTitle>
              <AlertDescription>{errors.form}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor="subject-name">Nombre</Label>
            <Input
              id="subject-name"
              onChange={(event) => onFieldChange("name", event.target.value)}
              placeholder="Algoritmos II"
              value={values.name}
            />
            <FieldError message={errors.name} />
          </div>

          <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
            <div className="grid gap-2">
              <Label htmlFor="subject-color">Color</Label>
              <Input
                className="h-11 p-1.5"
                id="subject-color"
                onChange={(event) => onFieldChange("color", event.target.value)}
                type="color"
                value={values.color}
              />
              <FieldError message={errors.color} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="subject-exam">Proximo examen</Label>
              <Input
                id="subject-exam"
                onChange={(event) => onFieldChange("next_exam_date", event.target.value)}
                type="date"
                value={values.next_exam_date}
              />
              <FieldError message={errors.next_exam_date} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="subject-difficulty">Dificultad</Label>
              <Input
                id="subject-difficulty"
                max={5}
                min={1}
                onChange={(event) => onFieldChange("difficulty", event.target.value)}
                type="number"
                value={values.difficulty}
              />
              <FieldError message={errors.difficulty} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="subject-progress">Progreso %</Label>
              <Input
                id="subject-progress"
                max={100}
                min={0}
                onChange={(event) => onFieldChange("progress", event.target.value)}
                type="number"
                value={values.progress}
              />
              <FieldError message={errors.progress} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="subject-hours">Horas</Label>
              <Input
                id="subject-hours"
                min={0}
                onChange={(event) => onFieldChange("estimated_hours", event.target.value)}
                placeholder="24"
                step="0.5"
                type="number"
                value={values.estimated_hours}
              />
              <FieldError message={errors.estimated_hours} />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button disabled={isSaving} onClick={onClose} type="button" variant="outline">
              Cancelar
            </Button>
            <Button disabled={isSaving} type="submit">
              {isSaving ? <Loader2 className="size-4 animate-spin" /> : null}
              {isEditing ? "Guardar cambios" : "Crear asignatura"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfigState() {
  return (
    <Alert className="rounded-3xl border-primary/20 bg-primary/5">
      <AlertTriangle className="size-4" />
      <AlertTitle>Supabase no esta configurado</AlertTitle>
      <AlertDescription>
        Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tu entorno para activar el CRUD real de
        asignaturas.
      </AlertDescription>
    </Alert>
  );
}

function SignedOutState() {
  return (
    <Card className="rounded-3xl border-dashed border-border bg-card/80 shadow-card">
      <CardContent className="flex min-h-[280px] flex-col items-center justify-center p-8 text-center">
        <div className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <BookOpen className="size-7" />
        </div>
        <h2 className="mt-5 text-xl font-bold text-foreground">
          Inicia sesion para gestionar tus asignaturas
        </h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          La pantalla ya esta conectada a Supabase, pero necesita un usuario autenticado para crear,
          editar o borrar datos.
        </p>
        <Button asChild className="mt-6 rounded-xl">
          <Link to="/login">Iniciar sesion</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <Card className="rounded-3xl border-dashed border-border bg-card/80 shadow-card">
      <CardContent className="flex min-h-[320px] flex-col items-center justify-center p-8 text-center">
        <div className="grid size-16 place-items-center rounded-3xl bg-success-soft text-success">
          <BookOpen className="size-8" />
        </div>
        <h2 className="mt-5 text-xl font-bold text-foreground">Todavia no tienes asignaturas</h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Crea la primera asignatura para empezar a medir dificultad, progreso, horas y proximos
          examenes.
        </p>
        <Button className="mt-6 rounded-xl" onClick={onCreate} type="button">
          <Plus className="size-4" />
          Nueva asignatura
        </Button>
      </CardContent>
    </Card>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertTriangle className="size-4" />
      <AlertTitle>No se pudieron cargar las asignaturas</AlertTitle>
      <AlertDescription className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>{message}</span>
        <Button onClick={() => onRetry()} size="sm" type="button" variant="outline">
          <RefreshCw className="size-3.5" />
          Reintentar
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function LoadingGrid() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <div className="rounded-3xl bg-card p-6 shadow-card ring-1 ring-border" key={index}>
          <div className="flex items-center gap-3">
            <div className="size-12 animate-pulse rounded-2xl bg-muted" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-2/3 animate-pulse rounded-full bg-muted" />
              <div className="h-3 w-1/2 animate-pulse rounded-full bg-muted" />
            </div>
          </div>
          <div className="mt-6 h-2 animate-pulse rounded-full bg-muted" />
          <div className="mt-6 space-y-2">
            <div className="h-3 w-full animate-pulse rounded-full bg-muted" />
            <div className="h-3 w-4/5 animate-pulse rounded-full bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}

function StatCard({ label, muted, value }: { label: string; muted?: boolean; value: string }) {
  return (
    <Card className="rounded-3xl border-border shadow-soft">
      <CardContent className="p-5">
        <p className="text-xs font-semibold uppercase text-muted-foreground">{label}</p>
        <p
          className={cn(
            "mt-2 text-2xl font-bold text-foreground",
            muted && "text-muted-foreground",
          )}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}

function InfoRow({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground">{icon}</span>
      <span>{label}</span>
    </div>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) {
    return null;
  }

  return <p className="text-xs font-medium text-destructive">{message}</p>;
}

function parseSubjectForm(
  values: SubjectFormValues,
): { input: CreateSubjectInput } | { errors: SubjectFormErrors } {
  const errors: SubjectFormErrors = {};
  const name = values.name.trim();
  const difficulty = Number(values.difficulty);
  const progress = Number(values.progress);
  const estimatedHours =
    values.estimated_hours.trim() === "" ? null : Number(values.estimated_hours);

  if (!name) {
    errors.name = "El nombre es obligatorio.";
  }

  if (!/^#[0-9a-fA-F]{6}$/.test(values.color)) {
    errors.color = "El color debe ser un valor hexadecimal valido.";
  }

  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
    errors.difficulty = "La dificultad debe estar entre 1 y 5.";
  }

  if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
    errors.progress = "El progreso debe estar entre 0 y 100.";
  }

  if (estimatedHours !== null && (!Number.isFinite(estimatedHours) || estimatedHours < 0)) {
    errors.estimated_hours = "Las horas estimadas no pueden ser negativas.";
  }

  if (Object.keys(errors).length > 0) {
    return { errors };
  }

  return {
    input: {
      name,
      color: values.color,
      difficulty,
      progress,
      next_exam_date: values.next_exam_date || null,
      estimated_hours: estimatedHours,
    },
  };
}

function getSubjectCode(name: string) {
  const words = name
    .split(/\s+/)
    .map((word) => word[0])
    .filter(Boolean);

  return words.slice(0, 2).join("").toUpperCase() || "AS";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function formatTotalHours(subjects: Subject[]) {
  const total = subjects.reduce((sum, subject) => sum + (subject.estimated_hours ?? 0), 0);

  if (total === 0) {
    return "-";
  }

  return `${total} h`;
}
