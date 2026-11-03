// Exporta la función principal del motor inteligente.
// Permite que otros archivos utilicen generateWeeklyPlan()
// sin importar directamente generate-weekly-plan.ts.
export { generateWeeklyPlan } from "./generate-weekly-plan.ts";

// Exporta los tipos de datos que pueden necesitar otros módulos.
// "export type" solo exporta información de TypeScript;
// estos tipos no existen como objetos en JavaScript cuando se ejecuta.
export type {
  // Estructura de entrada y salida del algoritmo.
  WeeklyPlanInput,
  WeeklyPlanProposal,

  // Datos de las asignaturas, exámenes, temas y tareas.
  PlanningSubject,
  PlanningExam,
  PlanningTopic,
  PlanningTask,

  // Datos de disponibilidad semanal y excepciones.
  PlanningWeeklyAvailability,
  PlanningAvailabilityOverride,

  // Estructura de los días y bloques de estudio generados.
  PlannedDay,
  StudyBlockProposal,

  // Información sobre cómo se calcula la prioridad.
  PriorityBreakdown,
  PriorityFactor,
  PriorityFactorName,

  // Advertencias que puede generar el planificador.
  PlanningWarning,
  PlanningWarningCode,

  // Restricciones temporales de las tareas.
  TaskConstraints,

  // Información sobre trabajo que no ha podido planificarse.
  UnplannedWork,
  UnplannedReason,
} from "./types.ts";
