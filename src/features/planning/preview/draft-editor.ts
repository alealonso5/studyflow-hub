import { addCivilDays, getEffectiveAvailabilityForDate } from "../../availability/helpers";
import {
  acceptStudyPlan,
  cancelStudyPlan,
  getStudyPlan,
  listStudyPlans,
  updateStudyPlanDraft,
} from "../persistence/persistence.api";
import type { DraftStudyBlockInput, StudyPlanDetail } from "../persistence/types";
import { validateWeeklyPlanInput } from "../engine/validation";
import type { PlanningSubject, PlanningTask, WeeklyPlanInput } from "../engine/types";

let localBlockSequence = 0;

export type EditableDraftBlock = {
  key: string;
  id?: string;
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
      key: `saved:${block.id}`,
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
  key: string,
  change: Partial<Pick<EditableDraftBlock, "date" | "minutes">>,
) {
  return normalizeEditableBlockOrders(
    blocks.map((block) => (block.key === key ? { ...block, ...change } : block)),
  );
}

export function addEditableDraftBlock(
  blocks: EditableDraftBlock[],
  values: Pick<
    EditableDraftBlock,
    "task_id" | "subject_id" | "date" | "minutes" | "task_title" | "subject_name"
  >,
) {
  const key = `local:${++localBlockSequence}`;
  return normalizeEditableBlockOrders([...blocks, { ...values, key, order: blocks.length + 1 }]);
}

export function createDraftBlockAddLock() {
  let locked = false;
  return {
    acquire() {
      if (locked) return false;
      locked = true;
      return true;
    },
    release() {
      locked = false;
    },
  };
}

export function removeDraftBlock(blocks: EditableDraftBlock[], key: string) {
  return normalizeEditableBlockOrders(blocks.filter((block) => block.key !== key));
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
  const saved = new Map(original.map((block) => [block.key, block]));
  return current.some((block) => {
    const before = saved.get(block.key);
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
      ...(id ? { id } : {}),
      task_id,
      subject_id,
      date,
      order,
      minutes,
    }),
  );
}

function validSourceForDraft(detail: StudyPlanDetail) {
  try {
    const source = validateWeeklyPlanInput(
      detail.plan.source_snapshot as unknown as WeeklyPlanInput,
    );
    return source.user_id === detail.plan.user_id ? source : null;
  } catch {
    return null;
  }
}

export function availableMinutesForDraftTask(
  detail: StudyPlanDetail,
  blocks: EditableDraftBlock[],
  task: PlanningTask,
  acceptedReservations: Readonly<Record<string, number>> = {},
) {
  const source = validSourceForDraft(detail);
  if (!source || task.user_id !== detail.plan.user_id) return 0;
  const remaining = Math.max(0, task.estimated_minutes - task.completed_minutes);
  const usedInDraft = blocks
    .filter((block) => block.task_id === task.id)
    .reduce((sum, block) => sum + block.minutes, 0);
  return Math.max(0, remaining - usedInDraft - (acceptedReservations[task.id] ?? 0));
}

export function availableDraftTasks(
  detail: StudyPlanDetail,
  blocks: EditableDraftBlock[],
  subjectId: string,
  acceptedReservations: Readonly<Record<string, number>> = {},
) {
  if (detail.plan.status !== "draft" || detail.is_stale) return [];
  const source = validSourceForDraft(detail);
  if (!source || source.user_id !== detail.plan.user_id) return [];
  return source.tasks.filter(
    (task) =>
      task.user_id === detail.plan.user_id &&
      task.subject_id === subjectId &&
      (task.status === "pending" || task.status === "in_progress") &&
      availableMinutesForDraftTask(detail, blocks, task, acceptedReservations) > 0,
  );
}

export async function loadAcceptedPlanReservations(userId: string) {
  let cursor: import("../persistence/types").ListStudyPlansInput["cursor"];
  const accepted: { id: string }[] = [];
  do {
    const page = await listStudyPlans({ status: "accepted", cursor, limit: 100 });
    accepted.push(...page.plans.map(({ id }) => ({ id })));
    cursor = page.next_cursor ?? undefined;
  } while (cursor);

  const details = await Promise.all(accepted.map(({ id }) => getStudyPlan(id)));
  const reserved: Record<string, number> = {};
  for (const detail of details) {
    if (detail.plan.user_id !== userId)
      throw new Error("No se pudieron comprobar las reservas de tu cuenta.");
    for (const block of detail.blocks)
      if (block.task_id) reserved[block.task_id] = (reserved[block.task_id] ?? 0) + block.minutes;
  }
  return reserved;
}

export function draftSourceSubjects(detail: StudyPlanDetail): PlanningSubject[] {
  if (detail.plan.status !== "draft" || detail.is_stale) return [];
  const source = validSourceForDraft(detail);
  if (!source || source.user_id !== detail.plan.user_id) return [];
  return source.subjects.filter((subject) => subject.user_id === detail.plan.user_id);
}

export function draftRevisionError(opened: StudyPlanDetail, current: StudyPlanDetail) {
  if (current.plan.status !== "draft") return "Este plan ya no es un borrador y no puede editarse.";
  if (current.plan.revision !== opened.plan.revision)
    return "Este borrador cambió desde que lo abriste. Vuelve a cargarlo antes de editar.";
  if (current.is_stale || current.current_source_revision !== opened.current_source_revision)
    return "Los datos académicos cambiaron. Vuelve a cargar el plan antes de guardar.";
  return null;
}

export async function acceptDraftPlan(
  opened: StudyPlanDetail,
  dependencies: {
    loadCurrent?: typeof getStudyPlan;
    listPlans?: typeof listStudyPlans;
    accept?: typeof acceptStudyPlan;
    loadConfirmed?: typeof getStudyPlan;
  } = {},
) {
  const loadCurrent = dependencies.loadCurrent ?? getStudyPlan;
  const listPlans = dependencies.listPlans ?? listStudyPlans;
  const accept = dependencies.accept ?? acceptStudyPlan;
  const loadConfirmed = dependencies.loadConfirmed ?? getStudyPlan;
  if (opened.plan.status !== "draft") throw new Error("Solo se pueden aceptar borradores.");
  if (opened.blocks.length === 0)
    throw new Error("Añade y guarda al menos un bloque antes de aceptar.");

  const current = await loadCurrent(opened.plan.id);
  if (current.plan.id !== opened.plan.id || current.plan.user_id !== opened.plan.user_id)
    throw new Error("No se pudo comprobar el aislamiento de esta planificación.");
  const revisionError = draftRevisionError(opened, current);
  if (revisionError) throw new Error(revisionError);

  let cursor: NonNullable<Parameters<typeof listPlans>[0]>["cursor"];
  do {
    const page = await listPlans({ status: "accepted", cursor, limit: 100 });
    for (const plan of page.plans) {
      if (plan.user_id !== opened.plan.user_id)
        throw new Error("No se pudo comprobar el aislamiento de tus planificaciones.");
      if (
        plan.id !== opened.plan.id &&
        plan.start_date <= opened.plan.end_date &&
        plan.end_date >= opened.plan.start_date
      )
        throw new Error("Ya existe una planificación aceptada que coincide con estas fechas.");
    }
    cursor = page.next_cursor ?? undefined;
  } while (cursor);

  const accepted = await accept({
    plan_id: opened.plan.id,
    expected_revision: opened.plan.revision,
  });
  if (accepted.plan.status !== "accepted")
    throw new Error(
      "No se pudo confirmar la aceptación. Recarga el plan para comprobar su estado.",
    );
  const confirmed = await loadConfirmed(opened.plan.id);
  if (confirmed.plan.status !== "accepted")
    throw new Error(
      "No se pudo confirmar la aceptación. Recarga el plan para comprobar su estado.",
    );
  return confirmed;
}

export async function cancelAcceptedPlan(
  opened: StudyPlanDetail,
  dependencies: {
    loadCurrent?: typeof getStudyPlan;
    cancel?: typeof cancelStudyPlan;
    loadConfirmed?: typeof getStudyPlan;
  } = {},
) {
  const loadCurrent = dependencies.loadCurrent ?? getStudyPlan;
  const cancel = dependencies.cancel ?? cancelStudyPlan;
  const loadConfirmed = dependencies.loadConfirmed ?? getStudyPlan;
  if (opened.plan.status !== "accepted")
    throw new Error("Solo puedes cancelar planificaciones que estén aceptadas.");
  const current = await loadCurrent(opened.plan.id);
  if (current.plan.id !== opened.plan.id || current.plan.user_id !== opened.plan.user_id)
    throw new Error("No se pudo comprobar el aislamiento de esta planificación.");
  if (current.plan.revision !== opened.plan.revision)
    throw new Error("Esta planificación cambió desde que la abriste. Recárgala antes de cancelar.");
  if (current.plan.status !== "accepted")
    throw new Error("Solo puedes cancelar planificaciones que estén aceptadas.");

  const result = await cancel({
    plan_id: opened.plan.id,
    expected_revision: opened.plan.revision,
  });
  if (result.plan.status !== "cancelled")
    throw new Error(
      "No se pudo confirmar la cancelación. Recarga el plan para comprobar su estado.",
    );
  const confirmed = await loadConfirmed(opened.plan.id);
  if (confirmed.plan.status !== "cancelled")
    throw new Error(
      "No se pudo confirmar la cancelación. Recarga el plan para comprobar su estado.",
    );
  return confirmed;
}

export async function saveDraftEdits(
  opened: StudyPlanDetail,
  blocks: EditableDraftBlock[],
  loadCurrent = getStudyPlan,
  updateDraft = updateStudyPlanDraft,
  acceptedReservations: Readonly<Record<string, number>> = {},
) {
  const validationError = validateDraftBlockEdits(opened, blocks, acceptedReservations);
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

export function validateDraftBlockEdits(
  detail: StudyPlanDetail,
  blocks: EditableDraftBlock[],
  acceptedReservations: Readonly<Record<string, number>> = {},
) {
  if (detail.plan.status !== "draft") return "Solo se pueden editar borradores.";
  if (detail.is_stale)
    return "Los datos de estudio cambiaron. Vuelve a cargar el plan antes de editarlo.";
  const source = validSourceForDraft(detail);
  if (!source) {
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
    if (
      !task ||
      task.user_id !== detail.plan.user_id ||
      task.subject_id !== block.subject_id ||
      !subjects.has(block.subject_id) ||
      subjects.get(block.subject_id)?.user_id !== detail.plan.user_id
    )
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
    const remaining = Math.max(
      0,
      task.estimated_minutes - task.completed_minutes - (acceptedReservations[taskId] ?? 0),
    );
    if (task.status !== "pending" && task.status !== "in_progress")
      return `«${task.title}» ya no tiene trabajo pendiente.`;
    if (minutes > remaining)
      return `Los bloques de «${task.title}» superan sus ${remaining} minutos pendientes disponibles tras las reservas aceptadas.`;
  }
  return null;
}
