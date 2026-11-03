// Importa las funciones que calculan los días restantes hasta un plazo
// y los minutos disponibles para realizar una tarea.
import { daysUntilLastAllowed, eligibleCapacity } from "./capacity.ts";

// Importa los tipos necesarios para representar las tareas,
// los días y el resultado del cálculo de prioridad.
import type { PlannedDay, PriorityBreakdown, PriorityFactorName, WorkItem } from "./types.ts";

// Define cuánto peso tiene cada factor en la puntuación final.
// Cuanto mayor es el peso, más influye ese factor.
// Object.freeze impide modificar estos valores en ejecución.
export const PRIORITY_WEIGHTS: Readonly<Record<PriorityFactorName, number>> = Object.freeze({
  urgency: 4, // Urgencia: peso 4.
  task_importance: 2, // Importancia de la tarea: peso 2.
  topic_importance: 1, // Importancia del tema: peso 1.
  topic_difficulty: 1, // Dificultad del tema: peso 1.
  mastery_need: 1, // Necesidad de repaso: peso 1.
  workload_pressure: 2, // Presión de trabajo pendiente: peso 2.
});

// FUNCIÓN PRINCIPAL: calcula la prioridad de una tarea.
export function calculatePriority(
  item: WorkItem, // Tarea que queremos evaluar.
  days: readonly PlannedDay[], // Días de la planificación.
  dayIndex: number, // Índice del día desde el que calculamos.
): PriorityBreakdown {
  // Calcula cuántos días faltan hasta el último día permitido
  // para realizar la tarea.
  const until = daysUntilLastAllowed(days[dayIndex].date, item.constraints);

  // Calcula los minutos disponibles para realizar esta tarea
  // desde el día actual hasta su último día permitido.
  const capacity = eligibleCapacity(days, dayIndex, item.constraints);

  // Convierte una valoración de 1 a 5 en un valor entre 0 y 1.
  // Ejemplo: 1 -> 0, 3 -> 0.5, 5 -> 1.
  const normalize = (value: number) => (value - 1) / 4;

  // Calcula el valor normalizado de cada factor.
  // null significa que no tenemos datos para calcular ese factor.
  const values: Record<PriorityFactorName, number | null> = {
    // URGENCIA:
    // Cuantos menos días queden, mayor es el valor.
    // Si no existe fecha límite, no se calcula.
    urgency: until === null ? null : 1 / (1 + Math.max(0, until)),

    // IMPORTANCIA DE LA TAREA:
    // Convierte su importancia de 1-5 a 0-1.
    task_importance: normalize(item.task.importance),

    // IMPORTANCIA DEL TEMA:
    // Solo se calcula si la tarea tiene un tema asociado.
    topic_importance: item.topic ? normalize(item.topic.importance) : null,

    // DIFICULTAD DEL TEMA:
    // Cuanto más difícil es el tema, mayor es el valor.
    topic_difficulty: item.topic ? normalize(item.topic.difficulty) : null,

    // NECESIDAD DE REPASO:
    // Cuanto menor sea el dominio del estudiante, mayor será el valor.
    // Si no conocemos su nivel de dominio, utilizamos null.
    mastery_need: item.topic?.mastery_level == null ? null : (5 - item.topic.mastery_level) / 4,

    // PRESIÓN DE TRABAJO:
    // Compara los minutos pendientes con la capacidad disponible.
    // Si no hay capacidad, la presión vale 1.
    // Math.min evita que el factor supere 1.
    workload_pressure: capacity === 0 ? 1 : Math.min(1, item.remaining / capacity),
  };

  // Construye una lista con los factores y sus contribuciones.
  const factors = (Object.keys(PRIORITY_WEIGHTS) as PriorityFactorName[]).map((factor) => ({
    factor, // Nombre del factor.
    weight: PRIORITY_WEIGHTS[factor], // Peso asignado.
    normalized: values[factor], // Valor entre 0 y 1, o null.

    // Contribución = peso × valor normalizado.
    // Si no existe valor, la contribución será null.
    contribution: values[factor] === null ? null : PRIORITY_WEIGHTS[factor] * values[factor],
  }));

  // Suma únicamente los pesos de los factores que tienen datos.
  // Los factores con valor null quedan excluidos del denominador.
  const available_weight = factors.reduce(
    (sum, factor) => sum + (factor.normalized === null ? 0 : factor.weight),
    0,
  );

  // Suma las contribuciones de todos los factores disponibles.
  // Los factores sin datos aportan cero a esta suma.
  const weighted = factors.reduce((sum, factor) => sum + (factor.contribution ?? 0), 0);

  // Devuelve la puntuación y toda la información utilizada para calcularla.
  return {
    // Calcula la puntuación de 0 a 100 y la redondea a 6 decimales.
    score: Math.round((100000000 * weighted) / available_weight) / 1000000,

    // Desglose de todos los factores.
    factors,

    // Suma de los pesos utilizados.
    available_weight,

    // Días restantes hasta el último día permitido.
    days_until_last_allowed: until,

    // Minutos disponibles para completar la tarea.
    eligible_capacity_minutes: capacity,

    // Minutos que todavía quedan pendientes.
    remaining_minutes: item.remaining,
  };
}
