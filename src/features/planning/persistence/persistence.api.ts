import { z } from "zod";
import { addCivilDays } from "../../availability/helpers";
import { getSupabaseClient } from "@/lib/supabase/client";
import { validateWeeklyPlanInput } from "../engine/validation";
import type { WeeklyPlanInput, WeeklyPlanProposal } from "../engine/index";
import {
  draftBlocksSchema,
  listPlansSchema,
  planCommandSchema,
  planDetailSchema,
  planPageSchema,
  saveDraftSchema,
  startDateSchema,
  sourceRevisionSchema,
  updateDraftSchema,
} from "./validation";
import type {
  PlanningPersistenceErrorKind,
  PlanningSourceSnapshot,
  SaveStudyPlanDraftInput,
  UpdateStudyPlanDraftInput,
  StudyPlanCommand,
  ListStudyPlansInput,
} from "./types";

// Relaciona cada tipo de error con un mensaje comprensible para el estudiante.
const messages: Record<PlanningPersistenceErrorKind, string> = {
  permission: "Tu sesión no permite esta operación o alguna referencia no es accesible.",
  validation:
    "Los datos del plan no son válidos. Revisa fechas, bloques, capacidad y trabajo pendiente.",
  revision_conflict:
    "Este plan ha cambiado en otra operación. Vuelve a cargarlo antes de continuar.",
  stale_source:
    "Los datos de estudio han cambiado. Genera otra propuesta desde un snapshot actualizado.",
  immutable_plan: "El plan ya está aceptado y no puede editarse como borrador.",
  not_accepted: "Solo puedes cancelar planificaciones que estén aceptadas.",
  overlap: "Ya tienes un plan aceptado que coincide con estas fechas.",
  reservation_conflict:
    "Los minutos propuestos superan el trabajo pendiente o ya están reservados en otro plan aceptado.",
  not_found: "El plan no existe o no es accesible para tu cuenta.",
  concurrency: "Otra operación ha interferido. Recarga los datos antes de volver a intentarlo.",
  network: "No se pudo conectar. Comprueba la sesión y la conexión antes de reintentar.",
  unexpected: "No se pudo completar la operación de planificación.",
};

// Crea un error personalizado que guarda el tipo de problema,
// su código y la causa original para poder identificarlo.
export class PlanningPersistenceError extends Error {
  readonly kind: PlanningPersistenceErrorKind;
  readonly code?: string;
  constructor(kind: PlanningPersistenceErrorKind, code?: string, cause?: unknown) {
    super(messages[kind], { cause });
    this.name = "PlanningPersistenceError";
    this.kind = kind;
    this.code = code;
  }
}

// Traduce los códigos de error de PostgreSQL y Supabase
// a las categorías de error definidas por StudyFlow.
export function mapPlanningPersistenceError(error: { code?: string; message?: string }) {
  const code = error.code;
  const mapping: Record<string, PlanningPersistenceErrorKind> = {
    "42501": "permission",
    PGRST301: "permission",
    PGRST302: "permission",
    PGRST303: "permission",
    SF001: "validation",
    SF002: "revision_conflict",
    SF003: "stale_source",
    SF004: "immutable_plan",
    SF005: "overlap",
    SF006: "reservation_conflict",
    SF007: "not_found",
    SF008: "not_accepted",
    "40001": "concurrency",
    "40P01": "concurrency",
    "55P03": "concurrency",
    "57014": "concurrency",
    "23502": "validation",
    "23503": "validation",
    "23505": "validation",
    "23514": "validation",
  };
  return new PlanningPersistenceError(
    code?.startsWith("22") ? "validation" : code ? (mapping[code] ?? "unexpected") : "network",
    code,
    error,
  );
}

// Valida los datos de entrada mediante Zod antes de realizar una operación.
// Si no son válidos, lanza un error personalizado de StudyFlow.
function parseInput<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  try {
    return schema.parse(input);
  } catch (error) {
    throw new PlanningPersistenceError("validation", undefined, error);
  }
}

// Función auxiliar que llama a una RPC de Supabase.
// Envía los argumentos, gestiona errores y valida la respuesta con Zod.
async function rpc<S extends z.ZodTypeAny>(
  name: string,
  args: Record<string, unknown>,
  schema: S,
): Promise<z.output<S>> {
  let response;
  try {
    response = await getSupabaseClient().rpc(name, args);
  } catch (error) {
    throw new PlanningPersistenceError("network", undefined, error);
  }
  if (response.error) throw mapPlanningPersistenceError(response.error);
  try {
    return schema.parse(response.data);
  } catch (error) {
    throw new PlanningPersistenceError("unexpected", undefined, error);
  }
}

// Obtiene desde PostgreSQL los datos necesarios para generar un plan.
// También recupera source_revision, que permite detectar cambios posteriores.
export async function getPlanningSourceSnapshot(
  startDate: string,
  maxBlockMinutes = 60,
): Promise<PlanningSourceSnapshot> {
  const input = parseInput(
    z.object({
      date: startDateSchema,
      max: z.number().int().min(1).max(1440),
    }),
    { date: startDate, max: maxBlockMinutes },
  );
  const result = await rpc(
    "get_planning_source_snapshot",
    {
      p_start_date: input.date,
      p_max_block_minutes: input.max,
    },
    z.object({ source_revision: sourceRevisionSchema, input: z.unknown() }).strict(),
  );
  try {
    const validated = validateWeeklyPlanInput(result.input as WeeklyPlanInput);
    if (validated.start_date !== input.date || validated.max_block_minutes !== input.max)
      throw new Error("Unexpected snapshot horizon or policy");
    return { source_revision: result.source_revision, input: validated };
  } catch (error) {
    throw new PlanningPersistenceError("unexpected", undefined, error);
  }
}

// Guarda una nueva propuesta como borrador en Supabase.
// Valida la entrada y utiliza una RPC para guardar el plan y sus bloques.
export function saveStudyPlanDraft(input: SaveStudyPlanDraftInput) {
  const values = parseInput(saveDraftSchema, input);
  return rpc(
    "save_study_plan_draft",
    {
      p_start_date: values.start_date,
      p_source_revision: values.source_revision,
      p_blocks: values.blocks,
      p_max_block_minutes: values.max_block_minutes,
    },
    planDetailSchema,
  );
}

// Recupera un plan guardado a partir de su identificador.
// Devuelve el plan, sus bloques y su estado de actualización.
export function getStudyPlan(planId: string) {
  const id = parseInput(z.string().uuid(), planId);
  return rpc("get_study_plan", { p_plan_id: id }, planDetailSchema);
}

// Obtiene una lista de planes guardados del usuario.
// Permite filtrar por estado y consultar resultados por páginas.
export function listStudyPlans(input: ListStudyPlansInput = {}) {
  const values = parseInput(listPlansSchema, input);
  return rpc(
    "list_study_plans",
    {
      p_status: values.status ?? null,
      p_before_created_at: values.cursor?.created_at ?? null,
      p_before_id: values.cursor?.id ?? null,
      p_limit: values.limit,
    },
    planPageSchema,
  );
}

// Actualiza los bloques de un borrador existente.
// expected_revision permite detectar cambios realizados por otra operación.
export function updateStudyPlanDraft(input: UpdateStudyPlanDraftInput) {
  const values = parseInput(updateDraftSchema, input);
  return rpc(
    "update_study_plan_draft",
    {
      p_plan_id: values.plan_id,
      p_expected_revision: values.expected_revision,
      p_blocks: values.blocks,
    },
    planDetailSchema,
  );
}

// Acepta un borrador mediante una RPC de Supabase.
// El servidor comprueba que el plan siga siendo válido antes de aceptarlo.
export function acceptStudyPlan(input: StudyPlanCommand) {
  const values = parseInput(planCommandSchema, input);
  return rpc(
    "accept_study_plan",
    {
      p_plan_id: values.plan_id,
      p_expected_revision: values.expected_revision,
    },
    planDetailSchema,
  );
}

export function cancelStudyPlan(input: StudyPlanCommand) {
  const values = parseInput(planCommandSchema, input);
  return rpc(
    "cancel_study_plan",
    {
      p_plan_id: values.plan_id,
      p_expected_revision: values.expected_revision,
    },
    planDetailSchema,
  );
}

// Convierte una propuesta YA generada por el engine en los datos necesarios
// para guardarla como borrador. No ejecuta el motor ni escribe en Supabase.
/** Adapts an ALREADY generated proposal. Never runs the engine, writes or accepts. */
export function draftInputFromProposal(
  snapshot: PlanningSourceSnapshot,
  proposal: WeeklyPlanProposal,
): SaveStudyPlanDraftInput {
  try {
    const source = validateWeeklyPlanInput(snapshot.input);

    // Comprueba que la propuesta corresponde al snapshot original,
    // utiliza la misma política y contiene exactamente siete días.
    if (
      proposal.engine_version !== "weekly-v1" ||
      proposal.user_id !== source.user_id ||
      proposal.start_date !== source.start_date ||
      proposal.policy.max_block_minutes !== source.max_block_minutes ||
      proposal.policy.deadline_inclusive !== true ||
      proposal.policy.exam_day_excluded !== true ||
      proposal.days.length !== 7 ||
      proposal.end_date !== addCivilDays(source.start_date, 6) ||
      proposal.days.some((day, index) => day.date !== addCivilDays(source.start_date, index))
    )
      throw new Error("Proposal does not match the source snapshot");

    // Recorre los días y convierte sus bloques al formato de persistencia.
    // Elimina los IDs temporales porque PostgreSQL generará UUID permanentes.
    const blocks = draftBlocksSchema.parse(
      proposal.days.flatMap((day) =>
        day.blocks.map((block) => {
          if (block.date !== day.date) throw new Error("Block outside its day");
          // Engine IDs are deliberately discarded. PostgreSQL allocates durable UUIDs.
          return {
            task_id: block.task_id,
            subject_id: block.subject_id,
            date: block.date,
            order: block.order,
            minutes: block.minutes,
            priority_score: block.priority.score,
            selection_reason: block.selection_reason,
            explanation: block.explanation,
          };
        }),
      ),
    );

    // Devuelve el borrador preparado y validado, incluyendo la revisión
    // de los datos originales para que el servidor compruebe su vigencia.
    return saveDraftSchema.parse({
      start_date: source.start_date,
      source_revision: snapshot.source_revision,
      max_block_minutes: proposal.policy.max_block_minutes,
      blocks,
    });
  } catch (error) {
    throw new PlanningPersistenceError("validation", undefined, error);
  }
}
