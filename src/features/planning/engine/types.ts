// Importa los tipos de disponibilidad semanal, excepciones y días de la semana.
import type {
  AvailabilityOverride,
  StudyAvailability,
  IsoWeekday,
} from "../../availability/types.ts";

// Importa los tipos de exámenes, temas, tareas y asignaturas.
import type { Exam } from "../../exams/types.ts";
import type { SubjectTopic } from "../../subject-topics/types.ts";
import type { StudyTask } from "../../study-tasks/types.ts";
import type { Subject } from "../../subjects/types.ts";

// Define los datos de cada asignatura que necesita el planificador.
// Pick selecciona únicamente las propiedades indicadas de un tipo existente.
export type PlanningSubject = Pick<Subject, "id" | "user_id" | "name">;

// Datos necesarios de un examen, incluida su fecha.
export type PlanningExam = Pick<Exam, "id" | "user_id" | "subject_id" | "name" | "exam_date">;

// Datos de un tema: dificultad, importancia y nivel de dominio del estudiante.
export type PlanningTopic = Pick<
  SubjectTopic,
  "id" | "user_id" | "subject_id" | "title" | "difficulty" | "importance" | "mastery_level"
>;

// Datos de una tarea necesarios para calcular su prioridad y trabajo pendiente.
export type PlanningTask = Pick<
  StudyTask,
  | "id"
  | "user_id"
  | "subject_id"
  | "topic_id"
  | "exam_id"
  | "title"
  | "estimated_minutes"
  | "completed_minutes"
  | "importance"
  | "deadline"
  | "status"
>;

// Información sobre los minutos disponibles cada día de la semana.
export type PlanningWeeklyAvailability = Pick<
  StudyAvailability,
  "user_id" | "iso_weekday" | "available_minutes"
>;

// Excepciones de disponibilidad para fechas concretas.
export type PlanningAvailabilityOverride = Pick<
  AvailabilityOverride,
  "user_id" | "availability_date" | "available_minutes"
>;

// INPUT: estructura completa de los datos que recibe el algoritmo.
export type WeeklyPlanInput = {
  user_id: string; // Estudiante para el que se genera el plan.
  start_date: string; // Fecha inicial de los siete días.
  subjects: readonly PlanningSubject[]; // Asignaturas.
  exams: readonly PlanningExam[]; // Exámenes.
  topics: readonly PlanningTopic[]; // Temas.
  tasks: readonly PlanningTask[]; // Tareas pendientes y completadas.
  weekly_availability: readonly PlanningWeeklyAvailability[]; // Horario semanal.
  availability_overrides: readonly PlanningAvailabilityOverride[]; // Excepciones.
  max_block_minutes?: number; // Duración máxima opcional de cada bloque.
};

// Define las restricciones de fecha de una tarea.
export type TaskConstraints = { deadline_inclusive: string | null; exam_exclusive: string | null };

// Nombres de los seis factores utilizados para calcular la prioridad.
export type PriorityFactorName =
  | "urgency" // Cercanía del examen o fecha límite.
  | "task_importance" // Importancia de la tarea.
  | "topic_importance" // Importancia del tema.
  | "topic_difficulty" // Dificultad del tema.
  | "mastery_need" // Necesidad de refuerzo según el dominio.
  | "workload_pressure"; // Presión del trabajo pendiente respecto al tiempo.

// Representa un factor individual de la puntuación.
export type PriorityFactor = {
  factor: PriorityFactorName; // Nombre del factor.
  weight: number; // Peso asignado en la fórmula.
  normalized: number | null; // Valor normalizado o null si falta información.
  contribution: number | null; // Contribución del factor a la puntuación.
};

// Desglose completo de la prioridad de una tarea.
export type PriorityBreakdown = {
  score: number; // Puntuación final de prioridad.
  factors: PriorityFactor[]; // Desglose de los factores utilizados.
  available_weight: number; // Suma de los pesos de los factores disponibles.
  days_until_last_allowed: number | null; // Días hasta el último día permitido.
  eligible_capacity_minutes: number; // Minutos disponibles dentro del plazo válido.
  remaining_minutes: number; // Trabajo pendiente de la tarea.
};

// Motivos por los que el algoritmo puede seleccionar una tarea.
export type RecommendationReason = "priority" | "subject_balance" | "deadline_protection";

// Representa un bloque de estudio recomendado.
export type StudyBlockProposal = {
  id: string; // Identificador del bloque propuesto.
  task_id: string; // Tarea que se estudiará.
  subject_id: string; // Asignatura.
  topic_id: string | null; // Tema asociado, si existe.
  exam_id: string | null; // Examen asociado, si existe.
  date: string; // Día en el que se recomienda estudiar.
  order: number; // Posición del bloque dentro del día.
  minutes: number; // Duración del bloque.
  priority: PriorityBreakdown; // Información de prioridad.
  selection_reason: RecommendationReason; // Motivo de selección.
  explanation: string[]; // Explicaciones comprensibles para el estudiante.
};

// Representa un día de la planificación semanal.
export type PlannedDay = {
  date: string; // Fecha del día.
  iso_weekday: IsoWeekday; // Día de la semana: lunes = 1, domingo = 7.
  capacity_source: "weekly" | "override" | "undefined"; // Origen de la disponibilidad.
  available_minutes: number | null; // Minutos disponibles o null si no están definidos.
  allocated_minutes: number; // Minutos asignados a tareas.
  unallocated_minutes: number | null; // Minutos libres conocidos.
  blocks: StudyBlockProposal[]; // Bloques de estudio del día.
};

// Motivos por los que una tarea puede quedar sin planificar completamente.
export type UnplannedReason =
  | "outside_allowed_dates" // No existen fechas válidas para programarla.
  | "deadline_capacity_shortfall" // Falta tiempo antes del plazo.
  | "horizon_capacity_shortfall"; // Falta capacidad dentro de los siete días.

// Representa trabajo que no ha podido incluirse en el plan.
export type UnplannedWork = {
  task_id: string; // Identificador de la tarea.
  subject_id: string; // Asignatura.
  remaining_minutes: number; // Trabajo total pendiente.
  scheduled_minutes: number; // Minutos que sí se han planificado.
  unplanned_minutes: number; // Minutos que no han podido planificarse.
  reason: UnplannedReason; // Motivo.
  constraints: TaskConstraints; // Restricciones de fecha.
};

// Códigos de advertencia que puede generar el planificador.
export type PlanningWarningCode =
  | "UNDEFINED_AVAILABILITY" // Hay días sin disponibilidad configurada.
  | "MISSING_TOPIC" // Una tarea no tiene tema vinculado.
  | "MISSING_MASTERY" // No se ha evaluado el dominio de un tema.
  | "NO_DEADLINE" // No existe fecha límite ni examen vinculado.
  | "UNLINKED_EXAM" // Hay un examen sin vínculo relevante para la tarea.
  | "EXAM_ALREADY_REACHED" // El examen ya ha llegado.
  | "DEADLINE_ALREADY_PASSED" // La fecha límite ya ha pasado.
  | "HORIZON_OVERLOAD" // Hay más trabajo que capacidad semanal conocida.
  | "DEADLINE_OVERLOAD" // No cabe todo el trabajo antes del plazo.
  | "UNPLANNED_WORK"; // Parte del trabajo ha quedado sin asignar.

// Información que acompaña a cada advertencia.
export type PlanningWarning = {
  code: PlanningWarningCode; // Tipo de advertencia.
  severity: "info" | "warning"; // Nivel de importancia.
  message: string; // Mensaje que puede mostrar la interfaz.
  task_id?: string; // Tarea afectada, si corresponde.
  topic_id?: string; // Tema afectado, si corresponde.
  date?: string; // Fecha relacionada con el aviso.
  shortfall_minutes?: number; // Minutos que faltan, si corresponde.
};

// OUTPUT: estructura completa del plan semanal generado.
export type WeeklyPlanProposal = {
  engine_version: "weekly-v1"; // Versión del algoritmo.
  user_id: string; // Estudiante propietario de la propuesta.
  start_date: string; // Primer día de planificación.
  end_date: string; // Último día de planificación.

  // Reglas utilizadas al generar la propuesta.
  policy: { max_block_minutes: number; deadline_inclusive: true; exam_day_excluded: true };

  days: PlannedDay[]; // Los siete días y sus bloques de estudio.

  // Resumen del reparto realizado para cada tarea.
  tasks: {
    task_id: string;
    subject_id: string;
    remaining_minutes: number; // Minutos pendientes inicialmente.
    scheduled_minutes: number; // Minutos que el algoritmo ha asignado.
    unplanned_minutes: number; // Minutos pendientes sin asignar.
    constraints: TaskConstraints; // Restricciones de la tarea.
    initial_priority: PriorityBreakdown; // Prioridad calculada inicialmente.
  }[];

  // Tareas que el motor ignora porque no necesitan planificación.
  ignored_tasks: { task_id: string; reason: "completed" | "cancelled" | "no_remaining_work" }[];

  unplanned: UnplannedWork[]; // Trabajo que no ha podido planificarse.
  warnings: PlanningWarning[]; // Advertencias y datos incompletos.

  // Resumen general de la semana.
  summary: {
    known_capacity_minutes: number; // Capacidad total conocida.
    undefined_days: number; // Días sin disponibilidad definida.
    remaining_minutes: number; // Trabajo pendiente total.
    scheduled_minutes: number; // Trabajo asignado.
    unplanned_minutes: number; // Trabajo sin asignar.
  };
};

// Tipo interno que utiliza el algoritmo mientras distribuye tareas.
// A diferencia de los datos de entrada, estos valores pueden cambiar durante el cálculo.
/** Internal mutable accounting; input snapshots are never modified. */
export type WorkItem = {
  task: PlanningTask; // Tarea original.
  topic: PlanningTopic | null; // Tema asociado.
  constraints: TaskConstraints; // Restricciones temporales.
  remaining: number; // Minutos que quedan por asignar durante el cálculo.
  original_remaining: number; // Minutos pendientes antes de comenzar a distribuir.
  last_eligible_index: number; // Índice del último día en el que puede asignarse.
  deadline_within_horizon: boolean; // Indica si el plazo cae dentro de los siete días.
};
