import type { z } from "zod";
import type { WeeklyPlanInput } from "../engine/index";
import type {
  saveDraftSchema,
  draftBlockSchema,
  updateDraftSchema,
  planCommandSchema,
  listPlansSchema,
  planDetailSchema,
  planPageSchema,
  studyPlanSchema,
  studyBlockSchema,
} from "./validation";

// Representa los datos que necesita el motor junto con la versión del origen.
// source_revision permite comprobar si los datos han cambiado desde que se leyeron.
export type PlanningSourceSnapshot = { source_revision: string; input: WeeklyPlanInput };

// Define los datos necesarios para guardar una nueva propuesta como borrador.
// z.input obtiene el tipo de datos que acepta el esquema de Zod.
export type SaveStudyPlanDraftInput = z.input<typeof saveDraftSchema>;

// Define la estructura de un bloque de estudio que se quiere guardar en un borrador.
export type DraftStudyBlockInput = z.infer<typeof draftBlockSchema>;

// Define los datos necesarios para actualizar un borrador existente.
export type UpdateStudyPlanDraftInput = z.infer<typeof updateDraftSchema>;

// Define los datos de una operación sobre un plan, como aceptarlo.
// Incluye la información exigida por planCommandSchema.
export type StudyPlanCommand = z.infer<typeof planCommandSchema>;

// Define los filtros y parámetros utilizados para consultar una lista de planes.
export type ListStudyPlansInput = z.input<typeof listPlansSchema>;

// Representa la estructura de un plan de estudio guardado en Supabase.
export type StudyPlan = z.infer<typeof studyPlanSchema>;

// Representa la estructura de un bloque de estudio guardado en Supabase.
export type StudyBlock = z.infer<typeof studyBlockSchema>;

// Representa el detalle de un plan, incluyendo la información definida
// en planDetailSchema, como los bloques asociados.
export type StudyPlanDetail = z.infer<typeof planDetailSchema>;

// Representa una página de resultados al consultar varios planes guardados.
export type StudyPlanPage = z.infer<typeof planPageSchema>;

// Enumera los tipos de errores que pueden producirse al guardar,
// consultar, modificar o aceptar una planificación.
export type PlanningPersistenceErrorKind =
  | "permission"
  | "validation"
  | "revision_conflict"
  | "stale_source"
  | "immutable_plan"
  | "not_accepted"
  | "overlap"
  | "reservation_conflict"
  | "not_found"
  | "concurrency"
  | "network"
  | "unexpected";
