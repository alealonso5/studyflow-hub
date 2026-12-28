import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { CalendarDays, ChevronDown, Loader2, Pencil, RefreshCw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { addCivilDays } from "../../availability/helpers";
import { formatPlanningDate } from "../civil-dates";
import { planSelectionAfterClick } from "./plan-selection";
import {
  getStudyPlan,
  listStudyPlans,
  PlanningPersistenceError,
} from "../persistence/persistence.api";
import type { ListStudyPlansInput, StudyPlanDetail, StudyPlan } from "../persistence/types";
import { PlanningEmpty, PlanningError } from "../components/PlanningFeedback";
import {
  draftBlocksChanged,
  createDraftBlockAddLock,
  createDraftSaveLock,
  discardEditableBlocks,
  addEditableDraftBlock,
  availableDraftTasks,
  availableMinutesForDraftTask,
  draftSourceSubjects,
  editDraftBlock,
  editableBlocksFromDetail,
  removeDraftBlock,
  loadAcceptedPlanReservations,
  acceptDraftPlan,
  cancelAcceptedPlan,
  saveDraftEdits,
  validateDraftBlockEdits,
  type EditableDraftBlock,
} from "./draft-editor";

const pageSize = 25;

function statusLabel(status: "draft" | "accepted" | "cancelled") {
  if (status === "accepted") return "Aceptado";
  if (status === "cancelled") return "Cancelado";
  return "Borrador";
}

function DraftPlanEditor({
  detail,
  onCancel,
  onSaved,
  onDirtyChange,
}: {
  detail: StudyPlanDetail;
  onCancel: () => void;
  onSaved: (updated: StudyPlanDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [original] = useState(() => editableBlocksFromDetail(detail));
  const [blocks, setBlocks] = useState(() => editableBlocksFromDetail(detail));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingBlock, setAddingBlock] = useState(false);
  const submitLock = useRef(createDraftSaveLock()).current;
  const dirty = draftBlocksChanged(original, blocks);
  const days = Array.from({ length: 7 }, (_, index) => addCivilDays(detail.plan.start_date, index));
  const reservations = useQuery({
    queryKey: ["accepted-plan-reservations", detail.plan.user_id],
    queryFn: () => loadAcceptedPlanReservations(detail.plan.user_id),
    enabled: addingBlock || blocks.some((block) => !block.id),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  useBlocker({
    shouldBlockFn: () =>
      dirty &&
      typeof window !== "undefined" &&
      !window.confirm("Tienes cambios sin guardar. ¿Quieres salir y descartarlos?"),
    enableBeforeUnload: dirty,
  });

  async function saveChanges() {
    if (!dirty) return;
    await submitLock.run(async () => {
      setSaving(true);
      setError(null);
      try {
        const updated = await saveDraftEdits(
          detail,
          blocks,
          undefined,
          undefined,
          reservations.data ?? {},
        );
        onSaved(updated);
        toast.success("Cambios guardados correctamente.");
      } catch (cause) {
        const message =
          cause instanceof PlanningPersistenceError
            ? cause.message
            : cause instanceof Error
              ? cause.message
              : "No se pudieron guardar los cambios. Comprueba tu sesión y conexión.";
        setError(message);
        toast.error(message);
      } finally {
        setSaving(false);
      }
    });
  }

  function discardChanges() {
    setBlocks(discardEditableBlocks(original));
    setError(null);
    onCancel();
  }

  return (
    <div className="space-y-4" aria-label="Editar planificación">
      <div>
        <p className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
          Editando borrador
        </p>
        <h3 className="mt-1 text-base font-semibold">Ajusta los bloques de la semana</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Los cambios se mantienen aquí hasta que pulses Guardar cambios.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-9 rounded-xl"
        disabled={saving}
        onClick={() => setAddingBlock((open) => !open)}
      >
        {addingBlock ? "Cerrar formulario" : "+ Añadir bloque"}
      </Button>
      {addingBlock ? (
        reservations.isPending ? (
          <p role="status" className="rounded-xl bg-muted/30 p-3 text-xs text-muted-foreground">
            Comprobando las reservas de tus planes aceptados…
          </p>
        ) : reservations.isError ? (
          <PlanningError
            message="No se pudieron comprobar las reservas de tus planes."
            onRetry={() => void reservations.refetch()}
            retryLabel="Volver a comprobar"
          />
        ) : (
          <AddDraftBlockForm
            detail={detail}
            blocks={blocks}
            days={days}
            acceptedReservations={reservations.data ?? {}}
            disabled={saving}
            onCancel={() => setAddingBlock(false)}
            onAdd={(block) => {
              setBlocks((current) => addEditableDraftBlock(current, block));
              setAddingBlock(false);
            }}
          />
        )
      ) : null}
      <div className="space-y-2">
        {blocks.length ? (
          blocks.map((block) => (
            <EditableBlockRow
              key={block.key}
              block={block}
              days={days}
              disabled={saving}
              maxMinutes={detail.plan.max_block_minutes}
              onChange={(change) =>
                setBlocks((current) => editDraftBlock(current, block.key, change))
              }
              onRemove={() => setBlocks((current) => removeDraftBlock(current, block.key))}
            />
          ))
        ) : (
          <PlanningEmpty>
            El borrador no tiene bloques. Puedes guardar esta versión vacía.
          </PlanningEmpty>
        )}
      </div>
      {error ? (
        <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-10 rounded-xl"
          disabled={saving}
          onClick={discardChanges}
        >
          Descartar
        </Button>
        <Button
          type="button"
          className="min-h-10 rounded-xl"
          disabled={saving || !dirty}
          onClick={() => void saveChanges()}
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <Save className="size-4" aria-hidden />
          )}
          {saving ? "Guardando…" : "Guardar cambios"}
        </Button>
      </div>
    </div>
  );
}

function EditableBlockRow({
  block,
  days,
  disabled,
  maxMinutes,
  onChange,
  onRemove,
}: {
  block: EditableDraftBlock;
  days: string[];
  disabled: boolean;
  maxMinutes: number;
  onChange: (change: Partial<Pick<EditableDraftBlock, "date" | "minutes">>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="rounded-xl border border-border/70 bg-card px-3 py-3">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground">{block.subject_name}</p>
          <p className="mt-0.5 text-sm font-medium [overflow-wrap:anywhere]">{block.task_title}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 rounded-lg text-destructive"
          aria-label={`Eliminar bloque: ${block.task_title}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-xs font-medium">
          Día
          <select
            aria-label={`Día de ${block.task_title}`}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm font-normal"
            value={block.date}
            disabled={disabled}
            onChange={(event) => onChange({ date: event.target.value })}
          >
            {days.map((date) => (
              <option key={date} value={date}>
                {new Intl.DateTimeFormat("es", { weekday: "long", timeZone: "UTC" }).format(
                  new Date(`${date}T00:00:00Z`),
                )}{" "}
                · {formatPlanningDate(date)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Minutos
          <input
            aria-label={`Minutos de ${block.task_title}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={maxMinutes}
            step={1}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm font-normal tabular-nums"
            value={block.minutes}
            disabled={disabled}
            onChange={(event) => onChange({ minutes: Number(event.target.value) })}
          />
        </label>
      </div>
    </div>
  );
}

function AddDraftBlockForm({
  detail,
  blocks,
  days,
  acceptedReservations,
  disabled,
  onCancel,
  onAdd,
}: {
  detail: StudyPlanDetail;
  blocks: EditableDraftBlock[];
  days: string[];
  acceptedReservations: Readonly<Record<string, number>>;
  disabled: boolean;
  onCancel: () => void;
  onAdd: (
    values: Pick<
      EditableDraftBlock,
      "task_id" | "subject_id" | "date" | "minutes" | "task_title" | "subject_name"
    >,
  ) => void;
}) {
  const subjects = useMemo(() => draftSourceSubjects(detail), [detail]);
  const [subjectId, setSubjectId] = useState(() => subjects[0]?.id ?? "");
  const [taskId, setTaskId] = useState("");
  const [date, setDate] = useState(days[0] ?? "");
  const [minutesText, setMinutesText] = useState("30");
  const [taskError, setTaskError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [minutesError, setMinutesError] = useState<string | null>(null);
  const addLock = useRef(createDraftBlockAddLock()).current;
  const tasks = useMemo(
    () => availableDraftTasks(detail, blocks, subjectId, acceptedReservations),
    [acceptedReservations, blocks, detail, subjectId],
  );
  const selectedTask = tasks.find((task) => task.id === taskId);
  const remaining = selectedTask
    ? availableMinutesForDraftTask(detail, blocks, selectedTask, acceptedReservations)
    : 0;

  useEffect(() => {
    if (!tasks.some((task) => task.id === taskId)) setTaskId(tasks[0]?.id ?? "");
  }, [taskId, tasks]);
  useEffect(() => {
    if (selectedTask)
      setMinutesText(String(Math.min(30, detail.plan.max_block_minutes, remaining)));
  }, [detail.plan.max_block_minutes, remaining, selectedTask]);

  useEffect(() => {
    addLock.release();
  }, [addLock, blocks]);

  function addBlock() {
    if (!addLock.acquire()) return;
    setTaskError(null);
    setDateError(null);
    setMinutesError(null);
    if (!selectedTask) {
      setTaskError("Elige una tarea pendiente con minutos disponibles.");
      addLock.release();
      return;
    }
    const minutes = Number(minutesText);
    if (!Number.isInteger(minutes) || minutes < 1) {
      setMinutesError("Introduce un número entero de minutos mayor que cero.");
      addLock.release();
      return;
    }
    if (minutes > remaining) {
      setMinutesError(`Quedan ${remaining} minutos de esta tarea en el borrador.`);
      addLock.release();
      return;
    }
    const candidate = {
      task_id: selectedTask.id,
      subject_id: selectedTask.subject_id,
      task_title: selectedTask.title,
      subject_name:
        subjects.find((subject) => subject.id === selectedTask.subject_id)?.name ?? "Asignatura",
      date,
      minutes,
    };
    const localError = validateDraftBlockEdits(
      detail,
      [...blocks, { ...candidate, key: "local:check", order: blocks.length + 1 }],
      acceptedReservations,
    );
    if (localError) {
      if (/día|disponibilidad|fecha límite|examen|siete días/i.test(localError))
        setDateError(localError);
      else setMinutesError(localError);
      addLock.release();
      return;
    }
    finishAdd(candidate);
  }

  function finishAdd(
    candidate: Pick<
      EditableDraftBlock,
      "task_id" | "subject_id" | "date" | "minutes" | "task_title" | "subject_name"
    >,
  ) {
    onAdd(candidate);
    toast.success("Bloque añadido. Recuerda guardar los cambios");
    setMinutesText("30");
    setTaskError(null);
    setDateError(null);
    setMinutesError(null);
  }

  return (
    <div className="space-y-3 rounded-xl border border-primary/20 bg-primary/[0.03] p-3">
      <h4 className="text-sm font-semibold">Nuevo bloque</h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-xs font-medium">
          Asignatura
          <select
            aria-label="Asignatura del nuevo bloque"
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm font-normal"
            value={subjectId}
            disabled={disabled || subjects.length === 0}
            onChange={(event) => {
              setSubjectId(event.target.value);
              setTaskId("");
              setTaskError(null);
            }}
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Tarea
          <select
            aria-label="Tarea del nuevo bloque"
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm font-normal"
            value={taskId}
            disabled={disabled || tasks.length === 0}
            onChange={(event) => setTaskId(event.target.value)}
          >
            {tasks.length ? (
              tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title} ·{" "}
                  {availableMinutesForDraftTask(detail, blocks, task, acceptedReservations)} min
                  disponibles
                </option>
              ))
            ) : (
              <option value="">No hay tareas pendientes disponibles</option>
            )}
          </select>
          {taskError ? (
            <span role="alert" className="block text-destructive">
              {taskError}
            </span>
          ) : null}
          {selectedTask ? (
            <span className="block text-[11px] font-normal text-muted-foreground">
              Quedan {remaining} min pendientes en este borrador.
            </span>
          ) : null}
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Día
          <select
            aria-label="Día del nuevo bloque"
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm font-normal"
            value={date}
            disabled={disabled}
            onChange={(event) => setDate(event.target.value)}
          >
            {days.map((day) => (
              <option key={day} value={day}>
                {new Intl.DateTimeFormat("es", { weekday: "long", timeZone: "UTC" }).format(
                  new Date(`${day}T00:00:00Z`),
                )}{" "}
                · {formatPlanningDate(day)}
              </option>
            ))}
          </select>
          {dateError ? (
            <span role="alert" className="block text-destructive">
              {dateError}
            </span>
          ) : null}
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Duración en minutos
          <input
            aria-label="Duración del nuevo bloque en minutos"
            type="number"
            inputMode="numeric"
            min={1}
            max={Math.min(
              detail.plan.max_block_minutes,
              remaining || detail.plan.max_block_minutes,
            )}
            step={1}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm font-normal tabular-nums"
            value={minutesText}
            disabled={disabled || !selectedTask}
            onChange={(event) => setMinutesText(event.target.value)}
          />
          {minutesError ? (
            <span role="alert" className="block text-destructive">
              {minutesError}
            </span>
          ) : null}
        </label>
      </div>
      {tasks.length ? (
        <p className="text-[11px] text-muted-foreground">
          Se descuentan las reservas aceptadas; el servidor las vuelve a comprobar al guardar.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Añade o libera minutos pendientes en una tarea para poder crear otro bloque.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="rounded-lg"
          disabled={disabled}
          onClick={onCancel}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          className="rounded-lg"
          disabled={disabled || !selectedTask}
          onClick={addBlock}
        >
          Añadir
        </Button>
      </div>
    </div>
  );
}

export function PlanDetail({
  detail,
  onBack,
  onSaved,
  onReload,
  onDirtyChange,
}: {
  detail: StudyPlanDetail;
  onBack: () => void;
  onSaved: (updated: StudyPlanDetail) => void;
  onReload: () => Promise<StudyPlanDetail | undefined>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmAccept, setConfirmAccept] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [reloadAfterAcceptError, setReloadAfterAcceptError] = useState(false);
  const acceptanceLock = useRef(createDraftSaveLock()).current;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [reloadAfterCancelError, setReloadAfterCancelError] = useState(false);
  const cancellationLock = useRef(createDraftSaveLock()).current;
  const canEdit =
    detail.plan.status === "draft" &&
    !detail.is_stale &&
    detail.blocks.every((block) => block.task_id !== null && block.subject_id !== null);

  async function acceptPlan() {
    if (detail.blocks.length === 0) {
      setConfirmAccept(false);
      setAcceptError("Añade y guarda al menos un bloque antes de aceptar.");
      return;
    }
    await acceptanceLock.run(async () => {
      setAccepting(true);
      setAcceptError(null);
      setReloadAfterAcceptError(false);
      setConfirmAccept(false);
      try {
        const confirmed = await acceptDraftPlan(detail);
        onSaved(confirmed);
        toast.success("Planificación aceptada.");
      } catch (cause) {
        const message =
          cause instanceof PlanningPersistenceError
            ? cause.message
            : cause instanceof Error
              ? cause.message
              : "No se pudo aceptar la planificación. Comprueba tu sesión y conexión.";
        setAcceptError(message);
        setReloadAfterAcceptError(
          cause instanceof PlanningPersistenceError && cause.kind === "network",
        );
        toast.error(message);
      } finally {
        setAccepting(false);
      }
    });
  }

  async function reloadAcceptanceState() {
    try {
      const current = await onReload();
      if (!current) throw new Error("No se pudo recargar la planificación.");
      setAcceptError(null);
      setReloadAfterAcceptError(false);
      if (current.plan.status === "accepted") {
        onSaved(current);
        toast.success("La planificación figura como aceptada.");
      } else {
        toast.message("La planificación sigue como borrador.");
      }
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "No se pudo recargar la planificación.";
      setAcceptError(message);
      toast.error(message);
    }
  }

  async function cancelPlan() {
    await cancellationLock.run(async () => {
      setCanceling(true);
      setCancelError(null);
      setReloadAfterCancelError(false);
      setConfirmCancel(false);
      try {
        const confirmed = await cancelAcceptedPlan(detail);
        onSaved(confirmed);
        toast.success("Planificación cancelada. Se liberaron sus reservas.");
      } catch (cause) {
        const message =
          cause instanceof PlanningPersistenceError
            ? cause.message
            : cause instanceof Error
              ? cause.message
              : "No se pudo cancelar la planificación. Comprueba tu sesión y conexión.";
        setCancelError(message);
        setReloadAfterCancelError(
          cause instanceof PlanningPersistenceError && cause.kind === "network",
        );
        toast.error(message);
      } finally {
        setCanceling(false);
      }
    });
  }

  async function reloadCancellationState() {
    try {
      const current = await onReload();
      if (!current) throw new Error("No se pudo recargar la planificación.");
      setCancelError(null);
      setReloadAfterCancelError(false);
      if (current.plan.status === "cancelled") {
        onSaved(current);
        toast.success("La planificación figura como cancelada.");
      } else {
        toast.message("La planificación sigue como aceptada.");
      }
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "No se pudo recargar la planificación.";
      setCancelError(message);
      toast.error(message);
    }
  }

  if (editing)
    return (
      <DraftPlanEditor
        detail={detail}
        onCancel={() => {
          setEditing(false);
          onDirtyChange(false);
        }}
        onSaved={(updated) => {
          setEditing(false);
          onDirtyChange(false);
          setSavedNotice(true);
          onSaved(updated);
        }}
        onDirtyChange={onDirtyChange}
      />
    );
  const { plan, blocks } = detail;
  const days = Array.from({ length: 7 }, (_, index) => addCivilDays(plan.start_date, index));
  return (
    <div className="space-y-4" aria-label="Detalle del plan guardado">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
            {statusLabel(plan.status)}
          </p>
          <h3 className="mt-1 text-base font-semibold">Semana de estudio</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Del {formatPlanningDate(plan.start_date)} al {formatPlanningDate(plan.end_date)}
          </p>
          {detail.is_stale ? (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
              Los datos de origen cambiaron desde que se guardó este plan.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {plan.status === "draft" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-xl"
              disabled={accepting || blocks.length === 0}
              onClick={() => {
                setAcceptError(null);
                setConfirmAccept(true);
              }}
            >
              {accepting ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              Aceptar planificación
            </Button>
          ) : null}
          {plan.status === "accepted" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-xl text-destructive"
              disabled={canceling}
              onClick={() => {
                setCancelError(null);
                setConfirmCancel(true);
              }}
            >
              {canceling ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              Cancelar planificación
            </Button>
          ) : null}
          {canEdit ? (
            <Button type="button" size="sm" className="rounded-xl" onClick={() => setEditing(true)}>
              <Pencil className="size-3.5" aria-hidden />
              Editar planificación
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={onBack}>
            Volver a Mis planes
          </Button>
        </div>
      </div>
      {savedNotice ? (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          Cambios guardados y actualizados desde Supabase.
        </p>
      ) : null}
      {plan.status === "draft" && blocks.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Añade y guarda al menos un bloque para poder aceptar esta planificación.
        </p>
      ) : null}
      {acceptError ? (
        <div
          role="alert"
          className="space-y-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"
        >
          <p>{acceptError}</p>
          {reloadAfterAcceptError ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void reloadAcceptanceState()}
            >
              Recargar plan
            </Button>
          ) : null}
        </div>
      ) : null}
      <AlertDialog open={confirmAccept} onOpenChange={setConfirmAccept}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Aceptar esta planificación?</AlertDialogTitle>
            <AlertDialogDescription>
              El plan quedará confirmado y sus bloques no podrán editarse. Aceptarlo no significa
              que hayas completado las tareas. Puedes cancelarlo después para liberar sus reservas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={accepting}>Volver</AlertDialogCancel>
            <AlertDialogAction
              disabled={accepting}
              onClick={(event) => {
                event.preventDefault();
                void acceptPlan();
              }}
            >
              Aceptar planificación
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {cancelError ? (
        <div
          role="alert"
          className="space-y-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"
        >
          <p>{cancelError}</p>
          {reloadAfterCancelError ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void reloadCancellationState()}
            >
              Recargar plan
            </Button>
          ) : null}
        </div>
      ) : null}
      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cancelar esta planificación?</AlertDialogTitle>
            <AlertDialogDescription>
              Se liberarán las reservas de minutos y fechas. El plan y sus bloques se conservarán
              para consulta, y el progreso de tus tareas no cambiará. No podrás reactivar este plan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={canceling}>Volver</AlertDialogCancel>
            <AlertDialogAction
              disabled={canceling}
              onClick={(event) => {
                event.preventDefault();
                void cancelPlan();
              }}
            >
              Cancelar planificación
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card">
        {days.map((date) => {
          const dayBlocks = blocks
            .filter((block) => block.block_date === date)
            .sort((left, right) => left.position - right.position);
          const weekday = new Intl.DateTimeFormat("es", {
            weekday: "long",
            timeZone: "UTC",
          }).format(new Date(`${date}T00:00:00Z`));
          return (
            <article
              key={date}
              className="border-b border-border/70 last:border-0 md:grid md:grid-cols-[145px_minmax(0,1fr)]"
              aria-label={`${weekday} ${formatPlanningDate(date)}`}
            >
              <header className="px-4 pt-3 md:border-r md:border-border/50 md:py-4">
                <h4 className="text-sm font-semibold capitalize">{weekday}</h4>
                <p className="text-xs text-muted-foreground">{formatPlanningDate(date)}</p>
              </header>
              <div className="space-y-2 px-4 pb-3 pt-2 md:py-3">
                {dayBlocks.length ? (
                  dayBlocks.map((block) => (
                    <div
                      key={block.id}
                      className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0">
                          <p className="text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
                            {block.subject_name}
                          </p>
                          <p className="mt-0.5 text-sm font-medium [overflow-wrap:anywhere]">
                            {block.task_title}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold tabular-nums">
                          {block.minutes} min
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-1 text-xs text-muted-foreground">Sin bloques guardados.</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function PlansListState({
  loading,
  error,
  empty,
  onRetry,
}: {
  loading: boolean;
  error: Error | null;
  empty: boolean;
  onRetry: () => void;
}) {
  if (loading)
    return (
      <p role="status" className="flex items-center gap-2 py-5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        Cargando tus planes…
      </p>
    );
  if (error)
    return (
      <PlanningError
        message={error.message || "No se pudo cargar el listado de planes."}
        onRetry={onRetry}
        retryLabel="Volver a cargar"
      />
    );
  if (empty) return <PlanningEmpty>Todavía no has guardado ningún plan.</PlanningEmpty>;
  return null;
}

export function PlanListItem({
  plan,
  selected,
  onSelect,
}: {
  plan: Pick<StudyPlan, "id" | "start_date" | "end_date" | "status">;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-expanded={selected}
      onClick={onSelect}
      className={
        "flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
        (selected ? "border-primary/50 bg-primary/5" : "border-border/70 bg-card hover:bg-muted/40")
      }
    >
      <span className="flex min-w-0 items-center gap-3">
        <CalendarDays className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0">
          <span className="block text-xs font-semibold">Semana de estudio</span>
          <span className="mt-1 block text-[11px] text-muted-foreground">
            {formatPlanningDate(plan.start_date)} – {formatPlanningDate(plan.end_date)}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span
          className={
            "rounded-full px-2 py-1 text-[10px] font-semibold " +
            (plan.status === "accepted"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : plan.status === "cancelled"
                ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200"
                : "bg-muted text-muted-foreground")
          }
        >
          {statusLabel(plan.status)}
        </span>
        <ChevronDown
          className={
            "size-3.5 text-muted-foreground transition-transform " + (selected ? "-rotate-90" : "")
          }
          aria-hidden
        />
      </span>
    </button>
  );
}

export function MyStudyPlans({ userId }: { userId: string }) {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [dirtyDraftEditing, setDirtyDraftEditing] = useState(false);
  const queryClient = useQueryClient();
  const onDirtyChange = useCallback((dirty: boolean) => setDirtyDraftEditing(dirty), []);
  const plans = useInfiniteQuery({
    queryKey: ["study-plans", userId],
    queryFn: ({ pageParam }) =>
      listStudyPlans({ cursor: pageParam as ListStudyPlansInput["cursor"], limit: pageSize }),
    initialPageParam: undefined as ListStudyPlansInput["cursor"],
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["study-plan-detail", userId, selectedPlanId],
    queryFn: () => getStudyPlan(selectedPlanId as string),
    enabled: selectedPlanId !== null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const planRows = plans.data?.pages.flatMap((page) => page.plans) ?? [];

  function selectPlan(planId: string) {
    setSelectedPlanId(
      planSelectionAfterClick(selectedPlanId, planId, dirtyDraftEditing, () =>
        window.confirm("Tienes cambios sin guardar. ¿Quieres salir y descartarlos?"),
      ),
    );
  }

  return (
    <section
      className="space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5"
      aria-labelledby="my-study-plans-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="my-study-plans-title" className="text-base font-semibold">
            Mis planes
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Consulta tus borradores y planificaciones guardadas.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-9 rounded-xl"
          disabled={plans.isFetching}
          onClick={() => void plans.refetch()}
        >
          {plans.isFetching ? (
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden />
          )}
          Actualizar
        </Button>
      </div>

      {plans.isPending || plans.isError || planRows.length === 0 ? (
        <PlansListState
          loading={plans.isPending}
          error={plans.isError ? plans.error : null}
          empty={!plans.isPending && !plans.isError && planRows.length === 0}
          onRetry={() => void plans.refetch()}
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.2fr)]">
          <div className="space-y-2" aria-label="Planificaciones guardadas">
            {planRows.map((plan) => (
              <PlanListItem
                key={plan.id}
                plan={plan}
                selected={selectedPlanId === plan.id}
                onSelect={() => selectPlan(plan.id)}
              />
            ))}
            {plans.hasNextPage ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-9 w-full rounded-xl text-xs"
                disabled={plans.isFetchingNextPage}
                onClick={() => void plans.fetchNextPage()}
              >
                {plans.isFetchingNextPage ? (
                  <Loader2
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden
                  />
                ) : null}
                Cargar más planes
              </Button>
            ) : null}
          </div>

          {selectedPlanId ? (
            detail.isPending ? (
              <p
                role="status"
                className="flex items-center gap-2 rounded-xl bg-muted/30 p-5 text-sm text-muted-foreground"
              >
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                Cargando el plan…
              </p>
            ) : detail.isError ? (
              <PlanningError
                message={detail.error.message || "No se pudo cargar este plan."}
                onRetry={() => void detail.refetch()}
                retryLabel="Volver a cargar"
              />
            ) : detail.data ? (
              <PlanDetail
                detail={detail.data}
                onReload={async () => (await detail.refetch()).data}
                onBack={() => {
                  setSelectedPlanId(null);
                  setDirtyDraftEditing(false);
                }}
                onDirtyChange={onDirtyChange}
                onSaved={(updated) => {
                  queryClient.setQueryData(["study-plan-detail", userId, selectedPlanId], updated);
                  void queryClient.invalidateQueries({ queryKey: ["study-plans", userId] });
                }}
              />
            ) : null
          ) : (
            <PlanningEmpty>
              Selecciona un plan para consultar sus siete días y bloques.
            </PlanningEmpty>
          )}
        </div>
      )}
      <Toaster />
    </section>
  );
}
