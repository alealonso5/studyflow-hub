import { addCivilDays, getEffectiveAvailabilityForDate } from "../../availability/helpers";
import { getStudyPlan, updateStudyPlanDraft } from "../persistence/persistence.api";
import type { DraftStudyBlockInput, StudyPlanDetail } from "../persistence/types";
import { validateWeeklyPlanInput } from "../engine/validation";
import type { WeeklyPlanInput } from "../engine/types";

export type EditableDraftBlock = {
  id: string;
  task_id: string;
  subject_id: string;
  date: string;
  order: number;
  minutes: number;
  task_title: string;
  subject_name: string;
};

export function editableBlocksFromDetail(detail: StudyPlanDetail): EditableDraftBlock[] {
  return detail.blocks.map((block) => {
    if (!block.task_id || !block.subject_id)
      throw new Error("Este borrador tiene referencias que ya no están disponibles.");
    return {
      id: block.id,
      task_id: block.task_id,
      subject_id: block.subject_id,
      date: block.block_date,
      order: block.position,
      minutes: block.minutes,
      task_title: block.task_title,
      subject_name: block.subject_name,
    };
  });
}

export function normalizeEditableBlockOrders(blocks: EditableDraftBlock[]) {
  const sorted = blocks
    .map((block, index) => ({ block, index }))
    .sort(
      (left, right) =>
        left.block.date.localeCompare(right.block.date) ||
        left.block.order - right.block.order ||
        left.index - right.index,
    );
  const positionByDate = new Map<string, number>();
  return sorted.map(({ block }) => {
    const order = (positionByDate.get(block.date) ?? 0) + 1;
    positionByDate.set(block.date, order);
    return { ...block, order };
  });
}

export function editDraftBlock(
  blocks: EditableDraftBlock[],
  id: string,
  change: Partial<Pick<EditableDraftBlock, "date" | "minutes">>,
) {
  return normalizeEditableBlockOrders(
    blocks.map((block) => (block.id === id ? { ...block, ...change } : block)),
  );
}

export function removeDraftBlock(blocks: EditableDraftBlock[], id: string) {
  return normalizeEditableBlockOrders(blocks.filter((block) => block.id !== id));
}

export function discardEditableBlocks(original: EditableDraftBlock[]) {
  return original.map((block) => ({ ...block }));
}

export function createDraftSaveLock() {
  let active = false;
  return {
    async run<T>(operation: () => Promise<T>): Promise<T | undefined> {
      if (active) return undefined;
      active = true;
      try {
        return await operation();
      } finally {
        active = false;
      }
    },
  };
}

export function draftBlocksChanged(original: EditableDraftBlock[], current: EditableDraftBlock[]) {
  if (original.length !== current.length) return true;
  const saved = new Map(original.map((block) => [block.id, block]));
  return current.some((block) => {
    const before = saved.get(block.id);
    return (
      !before ||
      before.date !== block.date ||
      before.order !== block.order ||
      before.minutes !== block.minutes
    );
  });
}

export function updateInputsFromEditableBlocks(
  blocks: EditableDraftBlock[],
): DraftStudyBlockInput[] {
  return normalizeEditableBlockOrders(blocks).map(
    ({ id, task_id, subject_id, date, order, minutes }) => ({
      id,
      task_id,
      subject_id,
      date,
      order,
      minutes,
    }),
  );
}

export function draftRevisionError(opened: StudyPlanDetail, current: StudyPlanDetail) {
  if (current.plan.status !== "draft") return "Este plan ya no es un borrador y no puede editarse.";
  if (current.plan.revision !== opened.plan.revision)
    return "Este borrador cambió desde que lo abriste. Vuelve a cargarlo antes de editar.";
  if (current.is_stale || current.current_source_revision !== opened.current_source_revision)
    return "Los datos académicos cambiaron. Vuelve a cargar el plan antes de guardar.";
  return null;
}

export async function saveDraftEdits(
  opened: StudyPlanDetail,
  blocks: EditableDraftBlock[],
  loadCurrent = getStudyPlan,
  updateDraft = updateStudyPlanDraft,
) {
  const validationError = validateDraftBlockEdits(opened, blocks);
  if (validationError) throw new Error(validationError);
  const current = await loadCurrent(opened.plan.id);
  const revisionError = draftRevisionError(opened, current);
  if (revisionError) throw new Error(revisionError);
  return updateDraft({
    plan_id: opened.plan.id,
    expected_revision: opened.plan.revision,
    blocks: updateInputsFromEditableBlocks(blocks),
  });
}

export function validateDraftBlockEdits(detail: StudyPlanDetail, blocks: EditableDraftBlock[]) {
  if (detail.plan.status !== "draft") return "Solo se pueden editar borradores.";
  if (detail.is_stale)
    return "Los datos de estudio cambiaron. Vuelve a cargar el plan antes de editarlo.";
  let source: ReturnType<typeof validateWeeklyPlanInput>;
  try {
    source = validateWeeklyPlanInput(detail.plan.source_snapshot as unknown as WeeklyPlanInput);
  } catch {
    return "No se pudo comprobar el origen académico del plan. Vuelve a cargarlo.";
  }

  const lastDate = source.start_date;
  const weekEnd = addCivilDays(lastDate, 6);
  const tasks = new Map(source.tasks.map((task) => [task.id, task]));
  const subjects = new Map(source.subjects.map((subject) => [subject.id, subject]));
  const exams = new Map(source.exams.map((exam) => [exam.id, exam]));
  const dayTotals = new Map<string, number>();
  const taskTotals = new Map<string, number>();

  for (const block of blocks) {
    if (block.date < lastDate || block.date > weekEnd)
      return "Cada bloque debe permanecer dentro de los siete días del plan.";
    if (
      !Number.isInteger(block.minutes) ||
      block.minutes < 1 ||
      block.minutes > detail.plan.max_block_minutes
    )
      return `Cada bloque debe tener entre 1 y ${detail.plan.max_block_minutes} minutos.`;
    const task = tasks.get(block.task_id);
    if (!task || task.subject_id !== block.subject_id || !subjects.has(block.subject_id))
      return "Un bloque ya no corresponde a una tarea y asignatura disponibles.";
    if (task.deadline && block.date > task.deadline)
      return `«${task.title}» no puede programarse después de su fecha límite.`;
    const exam = task.exam_id ? exams.get(task.exam_id) : undefined;
    if (exam && block.date >= exam.exam_date)
      return `«${task.title}» debe quedar antes del día del examen.`;
    dayTotals.set(block.date, (dayTotals.get(block.date) ?? 0) + block.minutes);
    taskTotals.set(block.task_id, (taskTotals.get(block.task_id) ?? 0) + block.minutes);
  }

  for (const [date, minutes] of dayTotals) {
    const capacity = getEffectiveAvailabilityForDate(
      date,
      source.weekly_availability,
      source.availability_overrides,
    );
    if (capacity.available_minutes === null)
      return `No se puede mover trabajo al ${date}: ese día no tiene disponibilidad configurada.`;
    if (minutes > capacity.available_minutes)
      return `Los bloques del ${date} suman ${minutes} minutos y superan los ${capacity.available_minutes} disponibles.`;
  }

  for (const [taskId, minutes] of taskTotals) {
    const task = tasks.get(taskId)!;
    const remaining = Math.max(0, task.estimated_minutes - task.completed_minutes);
    if (task.status !== "pending" && task.status !== "in_progress")
      return `«${task.title}» ya no tiene trabajo pendiente.`;
    if (minutes > remaining)
      return `Los bloques de «${task.title}» superan sus ${remaining} minutos pendientes.`;
  }
  return null;
}
