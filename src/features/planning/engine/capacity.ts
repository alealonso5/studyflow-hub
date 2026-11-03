// Importa la función que obtiene la disponibilidad efectiva de siete días.
// Tiene en cuenta tanto el horario semanal como las excepciones por fecha.
import { getSevenDayAvailability } from "../../availability/helpers.ts";

// Importa los tipos utilizados para representar días, restricciones y entradas.
import type { PlannedDay, TaskConstraints, WeeklyPlanInput } from "./types.ts";

// FUNCIÓN 1: construye los siete días que utilizará el planificador.
export function buildPlanningDays(input: WeeklyPlanInput): PlannedDay[] {
  // Obtiene siete días consecutivos, aplicando las excepciones de disponibilidad.
  return getSevenDayAvailability(
    input.start_date, // Fecha inicial del plan.
    input.weekly_availability, // Disponibilidad habitual de cada día.
    input.availability_overrides, // Excepciones para fechas concretas.

    // .map() transforma cada día en un objeto preparado para planificar tareas.
  ).map((day) => ({
    date: day.date, // Fecha del día.
    iso_weekday: day.iso_weekday, // Día de la semana: lunes=1, domingo=7.
    capacity_source: day.source, // Origen: semanal, excepción o sin definir.
    available_minutes: day.available_minutes, // Minutos disponibles.
    allocated_minutes: 0, // Inicialmente no hay minutos asignados.
    unallocated_minutes: day.available_minutes, // Tiempo todavía libre.
    blocks: [], // Al principio no existen bloques de estudio.
  }));
}

// FUNCIÓN 2: comprueba si una tarea puede planificarse en una fecha.
export function isAllowedDate(date: string, constraints: TaskConstraints): boolean {
  return (
    // Primera condición:
    // Si no existe deadline, cualquier fecha cumple esta condición.
    // Si existe, la fecha debe ser anterior o igual al deadline.
    (!constraints.deadline_inclusive || date <= constraints.deadline_inclusive) &&
    // Segunda condición:
    // Si no existe examen, cualquier fecha cumple esta condición.
    // Si existe, la fecha debe ser estrictamente anterior al examen.
    (!constraints.exam_exclusive || date < constraints.exam_exclusive)
  );
}

// FUNCIÓN 3: calcula cuántos minutos libres quedan en un día.
export function remainingDayCapacity(day: PlannedDay): number {
  // Si la disponibilidad no está definida (null), se utiliza 0 para el cálculo.
  // Después se restan los minutos que ya se han asignado.
  return (day.available_minutes ?? 0) - day.allocated_minutes;
}

// FUNCIÓN 4: calcula la capacidad total que puede utilizarse para una tarea.
export function eligibleCapacity(
  days: readonly PlannedDay[], // Lista de días de planificación.
  from: number, // Índice del día desde el que comenzamos.
  constraints: TaskConstraints, // Restricciones de fecha de la tarea.
): number {
  return (
    days

      // Selecciona los días desde la posición indicada hasta el final.
      .slice(from)

      // Recorre esos días y acumula los minutos disponibles.
      .reduce(
        (total, day) =>
          // Si la fecha está permitida, suma sus minutos libres.
          // Si no está permitida, suma cero.
          total + (isAllowedDate(day.date, constraints) ? remainingDayCapacity(day) : 0),
        0,
      )
  );
}

// FUNCIÓN 5: calcula cuántos días faltan hasta el último día permitido.
export function daysUntilLastAllowed(date: string, constraints: TaskConstraints): number | null {
  // Convierte una fecha YYYY-MM-DD en un número de días.
  // Utiliza UTC para evitar problemas con los cambios de horario.
  const ordinal = (value: string) => new Date(value + "T00:00:00.000Z").getTime() / 86400000;

  // Guarda los límites temporales que existan para la tarea.
  const bounds: number[] = [];

  // Si existe una fecha límite inclusiva, calcula los días que faltan.
  if (constraints.deadline_inclusive)
    bounds.push(ordinal(constraints.deadline_inclusive) - ordinal(date));

  // Si existe un examen, resta un día porque no se estudia el día del examen.
  if (constraints.exam_exclusive)
    bounds.push(ordinal(constraints.exam_exclusive) - ordinal(date) - 1);

  // Si existen límites, devuelve el más cercano.
  // Si no hay ninguna restricción, devuelve null.
  return bounds.length ? Math.min(...bounds) : null;
}
