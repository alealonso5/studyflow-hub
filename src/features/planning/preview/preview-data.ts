import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { ZodError } from "zod";
import { collectAllPages } from "@/lib/supabase/pagination";
import { getSubjects } from "../../subjects/subjects.api";
import { getExams } from "../../exams/exams.api";
import { getSubjectTopics } from "../../subject-topics/subject-topics.api";
import { getStudyTasks } from "../../study-tasks/study-tasks.api";
import {
  getStudyAvailability,
  getAvailabilityOverrides,
} from "../../availability/availability.api";
import { addCivilDays } from "../../availability/helpers";
import { generateWeeklyPlan, type WeeklyPlanInput, type WeeklyPlanProposal } from "../engine/index";
import {
  draftInputFromProposal,
  getPlanningSourceSnapshot,
  saveStudyPlanDraft,
} from "../persistence/persistence.api";
import type { PlanningSourceSnapshot } from "../persistence/types";
import type { Subject } from "../../subjects/types";
import type { Exam } from "../../exams/types";
import type { SubjectTopic } from "../../subject-topics/types";
import type { StudyTask } from "../../study-tasks/types";
import type { StudyAvailability, AvailabilityOverride } from "../../availability/types";

// Define la estructura de los datos del estudiante que se obtienen de Supabase
// para generar una planificación semanal.
export type PlanningSnapshot = {
  userId: string;
  startDate: string;
  endDate: string;
  subjects: Subject[];
  exams: Exam[];
  topics: SubjectTopic[];
  tasks: StudyTask[];
  weekly: StudyAvailability[];
  overrides: AvailabilityOverride[];
};

// Agrupa los datos utilizados (snapshot) y el plan generado por el algoritmo.
export type GeneratedPlanningPreview = { snapshot: PlanningSnapshot; proposal: WeeklyPlanProposal };
export type GeneratedPersistablePreview = GeneratedPlanningPreview & {
  source: PlanningSourceSnapshot;
};

export class StalePlanningProposalError extends Error {
  constructor() {
    super("Los datos de estudio han cambiado. Genera otra propuesta antes de guardarla.");
    this.name = "StalePlanningProposalError";
  }
}

/** Coalesce rapid repeated clicks into the one in-flight write. */
export function createSingleFlight<T, R>(operation: (value: T) => Promise<R>) {
  let pending: Promise<R> | null = null;
  return (value: T) => {
    if (pending) return pending;
    pending = operation(value).finally(() => {
      pending = null;
    });
    return pending;
  };
}

function displaySnapshot(source: PlanningSourceSnapshot): PlanningSnapshot {
  const input = source.input;
  return {
    userId: input.user_id,
    startDate: input.start_date,
    endDate: addCivilDays(input.start_date, 6),
    subjects: input.subjects as PlanningSnapshot["subjects"],
    exams: input.exams as PlanningSnapshot["exams"],
    topics: input.topics as PlanningSnapshot["topics"],
    tasks: input.tasks as PlanningSnapshot["tasks"],
    weekly: input.weekly_availability as PlanningSnapshot["weekly"],
    overrides: input.availability_overrides as PlanningSnapshot["overrides"],
  };
}

/** Generate from the exact authorized input and revision returned together by the persistence RPC. */
export function generatePersistablePreview(
  source: PlanningSourceSnapshot,
): GeneratedPersistablePreview {
  const input = structuredClone(source.input);
  return {
    source: structuredClone(source),
    snapshot: displaySnapshot(source),
    proposal: generateWeeklyPlan(input),
  };
}

/** Re-read the authoritative revision before saving; the RPC also guards against races. */
export async function saveGeneratedPreview(
  preview: GeneratedPersistablePreview,
  userId: string,
  readSource = getPlanningSourceSnapshot,
  save = saveStudyPlanDraft,
) {
  if (preview.source.input.user_id !== userId) throw new StalePlanningProposalError();
  const current = await readSource(preview.proposal.start_date);
  if (
    current.input.user_id !== userId ||
    current.source_revision !== preview.source.source_revision
  )
    throw new StalePlanningProposalError();
  return save(draftInputFromProposal(preview.source, preview.proposal));
}

export async function requestPersistablePlanningPreview(
  userId: string,
  startDate: string,
): Promise<GeneratedPersistablePreview> {
  const source = await getPlanningSourceSnapshot(startDate);
  if (source.input.user_id !== userId) throw new StalePlanningProposalError();
  return generatePersistablePreview(source);
}

// Crea un error personalizado cuando falla la lectura de algún dato de Supabase.
export class PlanningReadError extends Error {
  constructor(resource: string, cause: unknown) {
    super(
      "No se pudieron cargar tus " +
        resource +
        ". Comprueba la conexión y tu sesión y vuelve a generar.",
      { cause },
    );
    this.name = "PlanningReadError";
  }
}

// Calcula el intervalo de siete días a partir de la fecha inicial.
// Suma seis días porque también se cuenta el primero.
export function previewRange(startDate: string) {
  return { start: startDate, end: addCivilDays(startDate, 6) };
}

// Obtiene de Supabase todas las asignaturas, exámenes, temas, tareas y disponibilidades
// del usuario. Usa Promise.all para realizar las lecturas de forma concurrente.
// Si falla alguna consulta, lanza un error y no devuelve datos incompletos.
export async function loadPlanningSnapshot(
  userId: string,
  startDate: string,
): Promise<PlanningSnapshot> {
  const { end } = previewRange(startDate);

  // Función auxiliar que recupera todas las páginas de una consulta
  // y convierte los errores técnicos en mensajes específicos.
  const read = async <T extends { id: string }>(
    resource: string,
    page: Parameters<typeof collectAllPages<T>>[0],
  ) => {
    try {
      return await collectAllPages(page);
    } catch (error) {
      throw new PlanningReadError(resource, error);
    }
  };

  const [subjects, exams, topics, tasks, weekly, overrides] = await Promise.all([
    read("asignaturas", (page) => getSubjects(userId, page)),
    read("exámenes", (page) => getExams(userId, undefined, page)),
    read("temas", (page) => getSubjectTopics(userId, undefined, page)),
    read("tareas", (page) => getStudyTasks(userId, undefined, page)),
    read("datos de disponibilidad", (page) => getStudyAvailability(userId, page)),
    read("excepciones de disponibilidad", (page) =>
      getAvailabilityOverrides(userId, startDate, end, page),
    ),
  ]);
  return { userId, startDate, endDate: end, subjects, exams, topics, tasks, weekly, overrides };
}

// Adapta los datos obtenidos de Supabase al formato WeeklyPlanInput
// que necesita el motor inteligente generateWeeklyPlan().
export function buildWeeklyPlanInput(snapshot: PlanningSnapshot): WeeklyPlanInput {
  return {
    user_id: snapshot.userId,
    start_date: snapshot.startDate,
    subjects: snapshot.subjects,
    exams: snapshot.exams,
    topics: snapshot.topics,
    tasks: snapshot.tasks,
    weekly_availability: snapshot.weekly,
    availability_overrides: snapshot.overrides,
  };
}

// Genera la propuesta semanal utilizando el motor inteligente.
// Primero crea una copia independiente de los datos para conservar el snapshot original.
export function generatePreview(snapshot: PlanningSnapshot): GeneratedPlanningPreview {
  const copy = structuredClone(snapshot);
  return { snapshot: copy, proposal: generateWeeklyPlan(buildWeeklyPlanInput(copy)) };
}

// Configura la consulta de TanStack Query: identifica los datos por usuario y fechas,
// los considera desactualizados inmediatamente y desactiva los reintentos automáticos.
export function planningSnapshotQueryOptions(userId: string, startDate: string) {
  const { end } = previewRange(startDate);
  return queryOptions({
    queryKey: ["planning-preview-input", userId, startDate, end] as const,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: () => loadPlanningSnapshot(userId, startDate),
  });
}

// Coordina la generación del plan: primero obtiene los datos mediante TanStack Query
// y después llama a generatePreview() para ejecutar el algoritmo.
export async function requestPlanningPreview(
  client: QueryClient,
  userId: string,
  startDate: string,
) {
  const snapshot = await client.fetchQuery(planningSnapshotQueryOptions(userId, startDate));
  return generatePreview(snapshot);
}

// Convierte los errores técnicos en mensajes comprensibles para el estudiante.
// Distingue entre datos inválidos (ZodError) y errores de consulta o generación.
export function planningPreviewError(error: unknown): {
  kind: "validation" | "query";
  message: string;
} {
  if (error instanceof ZodError)
    return {
      kind: "validation",
      message:
        "Hay datos de planificación incompletos o inválidos. Revisa en Asignaturas las duraciones, fechas, valoraciones y vínculos de tus tareas, temas y exámenes. Comprueba también tu disponibilidad y vuelve a generar.",
    };
  return {
    kind: "query",
    message:
      error instanceof PlanningReadError
        ? error.message
        : "No se pudo generar tu propuesta. Comprueba la conexión y tu sesión y vuelve a intentarlo.",
  };
}
