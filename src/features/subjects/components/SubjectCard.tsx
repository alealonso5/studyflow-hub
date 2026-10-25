import { Link } from "@tanstack/react-router";
import { BookOpen, CalendarClock, Clock3, Edit3, FileText, Loader2, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatPlanningDate } from "@/features/planning/civil-dates";
import type { Subject } from "../types";

const difficultyLabels = ["Muy baja", "Baja", "Media", "Alta", "Muy alta"];

export function SubjectCard({
  subject,
  isDeleting,
  onDelete,
  onEdit,
  onManage,
  nextExamDate,
  examsLoading,
  examsError,
}: {
  subject: Subject;
  isDeleting: boolean;
  onDelete: (subject: Subject) => void;
  onEdit: (subject: Subject) => void;
  onManage: (subject: Subject) => void;
  nextExamDate: string | null;
  examsLoading: boolean;
  examsError: boolean;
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
              examsLoading
                ? "Consultando exámenes…"
                : examsError
                  ? "Exámenes no disponibles"
                  : nextExamDate
                    ? `Próximo examen: ${formatPlanningDate(nextExamDate)}`
                    : "Sin exámenes próximos"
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
            label="Apuntes y PDFs en Ver documentos"
          />
        </div>

        <Button
          className="mt-5 h-auto min-h-9 max-w-full whitespace-normal rounded-xl"
          onClick={() => onManage(subject)}
          disabled={isDeleting}
          type="button"
        >
          <CalendarClock />
          Planificación de la asignatura
        </Button>
        <Button asChild className="mt-2 rounded-xl" variant="secondary">
          <Link to="/documentos" search={{ subjectId: subject.id }}>
            Ver documentos
          </Link>
        </Button>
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

function getSubjectCode(name: string) {
  const words = name
    .split(/\s+/)
    .map((word) => word[0])
    .filter(Boolean);

  return words.slice(0, 2).join("").toUpperCase() || "AS";
}
