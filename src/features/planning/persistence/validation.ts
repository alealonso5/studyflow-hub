import { z } from "zod";
import { addCivilDays } from "../../availability/helpers";
import { planningDateSchema } from "../validation";

// Comprueba que la versión de los datos originales sea un número entero válido.
// Se utiliza como string para evitar problemas de precisión con números grandes.
export const sourceRevisionSchema = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,18})$/)
  .refine(
    (value) =>
      value.length <= 19 && /^[0-9]+$/.test(value) && BigInt(value) <= 9223372036854775807n,
    "Revisión de origen fuera de rango.",
  );

// Valida el número de revisión de un plan guardado.
export const planRevisionSchema = z.number().int().min(1).max(2147483647);

// Comprueba que la fecha inicial permita generar siete días consecutivos.
export const startDateSchema = planningDateSchema.refine((date) => {
  try {
    addCivilDays(date, 6);
    return true;
  } catch {
    return false;
  }
}, "La fecha debe permitir un horizonte de siete días.");

// Define las reglas de planificación: duración máxima de los bloques
// y tratamiento de las fechas límite y de examen.
export const planPolicySchema = z
  .object({
    max_block_minutes: z.number().int().min(1).max(1440),
    deadline_inclusive: z.literal(true),
    exam_day_excluded: z.literal(true),
  })
  .strict();

// Valida la estructura de un bloque de estudio antes de guardarlo.
// Comprueba identificadores, fecha, duración, orden y explicaciones.
export const draftBlockSchema = z
  .object({
    id: z.string().uuid().optional(),
    task_id: z.string().uuid(),
    subject_id: z.string().uuid(),
    date: planningDateSchema,
    order: z.number().int().min(1).max(10080),
    minutes: z.number().int().min(1).max(1440),
    explanation: z.array(z.string().max(2000)).max(20).optional(),
    priority_score: z.number().finite().min(0).max(100).nullable().optional(),
    selection_reason: z
      .enum(["priority", "subject_balance", "deadline_protection"])
      .nullable()
      .optional(),
  })
  .strict();

// Permite validar una lista de hasta 10080 bloques de estudio.
export const draftBlocksSchema = z.array(draftBlockSchema).max(10080);

// Valida los datos necesarios para guardar un nuevo borrador.
// Comprueba que los bloques sean nuevos y respeten fechas, duraciones y posiciones.
export const saveDraftSchema = z
  .object({
    start_date: startDateSchema,
    source_revision: sourceRevisionSchema,
    max_block_minutes: z.number().int().min(1).max(1440).default(60),
    blocks: draftBlocksSchema.refine(
      (blocks) => blocks.every((block) => block.id === undefined),
      "Los bloques nuevos no deben incluir UUID ni identificadores temporales.",
    ),
  })
  .strict()
  .superRefine((value, ctx) => {
    const end = addCivilDays(value.start_date, 6);
    const positions = new Set<string>();

    // Recorre los bloques para comprobar que estén dentro de los siete días,
    // no superen la duración máxima y no compartan posición en un mismo día.
    value.blocks.forEach((block, index) => {
      if (
        block.date < value.start_date ||
        block.date > end ||
        block.minutes > value.max_block_minutes
      )
        ctx.addIssue({
          code: "custom",
          path: ["blocks", index],
          message: "Revisa la fecha y duración del bloque.",
        });
      const key = block.date + ":" + block.order;
      if (positions.has(key))
        ctx.addIssue({
          code: "custom",
          path: ["blocks", index, "order"],
          message: "Posición duplicada.",
        });
      positions.add(key);
    });
  });

// Valida una modificación de un borrador existente.
// Exige identificar el plan, indicar su revisión y enviar los bloques actualizados.
export const updateDraftSchema = z
  .object({
    plan_id: z.string().uuid(),
    expected_revision: planRevisionSchema,
    blocks: draftBlocksSchema,
  })
  .strict();

// Valida las operaciones sobre un plan, como aceptarlo.
// expected_revision permite detectar si el plan ha cambiado.
export const planCommandSchema = z
  .object({
    plan_id: z.string().uuid(),
    expected_revision: planRevisionSchema,
  })
  .strict();

// Define el cursor utilizado para consultar planes por páginas.
// Contiene la fecha de creación y el identificador del último plan consultado.
export const planCursorSchema = z
  .object({
    created_at: z.string().datetime({ offset: true }),
    id: z.string().uuid(),
  })
  .strict();

// Valida los filtros para listar planes guardados.
// Permite filtrar por estado y limitar el número de resultados.
export const listPlansSchema = z
  .object({
    status: z.enum(["draft", "accepted", "cancelled"]).optional(),
    cursor: planCursorSchema.nullable().optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();

// Define el formato válido de las fechas y horas almacenadas.
const stamp = z.string().datetime({ offset: true });

// Valida la estructura completa de un plan guardado en PostgreSQL.
// Incluye propietario, fechas, estado, revisiones y datos originales.
export const studyPlanSchema = z
  .object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    start_date: planningDateSchema,
    end_date: planningDateSchema,
    engine_version: z.literal("weekly-v1"),
    status: z.enum(["draft", "accepted", "cancelled"]),
    revision: planRevisionSchema,
    source_revision: sourceRevisionSchema,
    source_snapshot: z.record(z.unknown()),
    max_block_minutes: z.number().int().min(1).max(1440),
    policy: planPolicySchema,
    created_at: stamp,
    updated_at: stamp,
    accepted_at: stamp.nullable(),
  })
  .strict();

// Valida la estructura de un bloque recuperado de Supabase.
// Incluye su tarea, asignatura, duración, fecha y explicaciones.
// Algunas referencias pueden ser null si se eliminó el registro original.
export const studyBlockSchema = z
  .object({
    id: z.string().uuid(),
    plan_id: z.string().uuid(),
    user_id: z.string().uuid(),
    task_id: z.string().uuid().nullable(),
    subject_id: z.string().uuid().nullable(),
    block_date: planningDateSchema,
    position: z.number().int().min(1),
    minutes: z.number().int().min(1).max(1440),
    task_title: z.string(),
    subject_name: z.string(),
    subject_color: z.string(),
    origin: z.enum(["proposed", "manual"]),
    priority_score: z.number().finite().min(0).max(100).nullable(),
    selection_reason: z.enum(["priority", "subject_balance", "deadline_protection"]).nullable(),
    explanation: z.array(z.string().max(2000)).max(20),
    created_at: stamp,
    updated_at: stamp,
  })
  .strict();

// Valida la respuesta al consultar un plan completo.
// Incluye el plan, sus bloques y si los datos originales han cambiado.
export const planDetailSchema = z
  .object({
    plan: studyPlanSchema,
    blocks: z.array(studyBlockSchema).max(10080),
    current_source_revision: sourceRevisionSchema,
    is_stale: z.boolean(),
  })
  .strict();

// Define una versión resumida del plan para mostrarla en listados.
// Excluye el snapshot completo y añade si el plan está desactualizado.
export const planSummarySchema = studyPlanSchema
  .omit({ source_snapshot: true })
  .extend({ is_stale: z.boolean() });

// Valida la respuesta paginada al consultar varios planes.
// Devuelve los planes encontrados y el cursor para obtener los siguientes.
export const planPageSchema = z
  .object({
    plans: z.array(planSummarySchema).max(100),
    next_cursor: planCursorSchema.nullable(),
  })
  .strict();
