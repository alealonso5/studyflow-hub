// Importamos funciones para comprobar si una fecha es válida para una tarea
// y calcular cuántos minutos quedan disponibles en un día.
import { isAllowedDate, remainingDayCapacity } from "./capacity.ts";

// Función que calcula la prioridad de una tarea.
import { calculatePriority } from "./priority.ts";

// Función que explica por qué se ha recomendado un bloque de estudio.
import { explainBlock } from "./explanations.ts";

// Importamos los tipos de datos utilizados por el algoritmo.
import type { PlannedDay, PriorityBreakdown, RecommendationReason, WorkItem } from "./types.ts";

// Representa una tarea candidata a ser planificada.
export type Candidate = {
  item: WorkItem; // Tarea y sus datos internos.
  priority: PriorityBreakdown; // Prioridad calculada de esa tarea.
  minutes: number; // Minutos que podríamos asignarle.
  restricted: boolean; // Indica si los plazos han limitado sus minutos.
};

// Compara dos identificadores para establecer un orden fijo.
// Devuelve -1 si a va antes, 1 si b va antes y 0 si son iguales.
const compareId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Compara dos tareas candidatas para ordenarlas según su prioridad.
function comparePriority(a: Candidate, b: Candidate): number {
  return (
    // 1. Primero, la tarea con mayor puntuación.
    b.priority.score - a.priority.score ||
    // 2. Si empatan, la que tenga el plazo más próximo.
    // Infinity representa un plazo no definido.
    (a.priority.days_until_last_allowed ?? Infinity) -
      (b.priority.days_until_last_allowed ?? Infinity) ||
    // 3. Si siguen empatadas, se ordenan por identificador.
    compareId(a.item.task.id, b.item.task.id)
  );
}

// Calcula cuánto tiempo puede utilizarse sin comprometer tareas
// que deben completarse antes de determinados plazos.

/** Reserve every deadline prefix before spending minutes on work with a later/no deadline. */
export function deadlinePrefixSlack(
  items: readonly WorkItem[], // Tareas pendientes.
  days: readonly PlannedDay[], // Días de planificación.
  dayIndex: number, // Índice del día desde el que estamos planificando.
): number[] {
  // Acumulador de minutos disponibles.
  let capacity = 0;

  // Recorremos los días y calculamos el margen disponible hasta cada uno.
  return days.map((day, index) => {
    // Los días anteriores al actual no cuentan.
    if (index < dayIndex) return 0;

    // Sumamos los minutos que todavía están disponibles en ese día.
    capacity += remainingDayCapacity(day);

    // Calculamos el trabajo pendiente que debe terminar
    // como máximo en el día que estamos examinando.
    const demand = items.reduce(
      (sum, item) =>
        sum +
        // Solo consideramos tareas con un plazo protegido
        // dentro del horizonte y cuyo último día permitido
        // está entre el día actual y el día examinado.
        (item.deadline_within_horizon &&
        item.last_eligible_index >= dayIndex &&
        item.last_eligible_index <= index
          ? item.remaining
          : 0),
      0,
    );

    // Margen = capacidad acumulada - trabajo urgente acumulado.
    // Nunca devolvemos un margen negativo.
    return Math.max(0, capacity - demand);
  });
}

// FUNCIÓN PRINCIPAL: distribuye las tareas en bloques durante la semana.
export function allocateStudyBlocks(
  items: WorkItem[], // Tareas que queremos planificar.
  days: PlannedDay[], // Siete días y su disponibilidad.
  maxBlockMinutes: number, // Duración máxima permitida para cada bloque.
) {
  // Guarda cuántos minutos hemos asignado a cada asignatura
  // durante toda la semana.
  const subjectTotal = new Map<string, number>();

  // BUCLE 1: recorremos todos los días de la planificación.
  for (let dayIndex = 0; dayIndex < days.length; dayIndex++) {
    // Obtenemos el día que estamos procesando.
    const day = days[dayIndex];

    // Contador de minutos por asignatura para este día.
    // Se reinicia al comenzar cada día.
    const subjectToday = new Map<string, number>();

    // BUCLE 2: mientras queden minutos libres en el día,
    // intentamos añadir otro bloque de estudio.
    while (remainingDayCapacity(day) > 0) {
      // Calculamos el margen disponible sin perjudicar plazos próximos.
      const slack = deadlinePrefixSlack(items, days, dayIndex);

      // Buscamos tareas que todavía tengan trabajo pendiente
      // y que puedan realizarse en la fecha actual.
      const eligible = items.filter(
        (item) => item.remaining > 0 && isAllowedDate(day.date, item.constraints),
      );

      // Aquí guardaremos las tareas que realmente pueden
      // recibir minutos en esta iteración.
      const candidates: Candidate[] = [];

      // BUCLE 3: examinamos cada tarea elegible.
      for (const item of eligible) {
        // Calculamos el máximo de minutos que podríamos asignar:
        // - No superar la duración máxima de un bloque.
        // - No superar los minutos pendientes de la tarea.
        // - No superar los minutos disponibles del día.
        const base = Math.min(maxBlockMinutes, item.remaining, remainingDayCapacity(day));

        // Inicialmente intentamos asignar el máximo posible.
        let minutes = base;

        // BUCLE 4: comprobamos los márgenes de capacidad
        // hasta cada día restante de la semana.
        for (let index = dayIndex; index < days.length; index++) {
          // Si la tarea no tiene un plazo protegido dentro de la semana,
          // o vence después del día examinado, debemos respetar
          // el margen reservado para tareas más urgentes.
          if (!item.deadline_within_horizon || item.last_eligible_index > index)
            // Reducimos los minutos si el margen es menor.
            minutes = Math.min(minutes, slack[index]);
        }

        // Solo añadimos la tarea como candidata si puede
        // recibir al menos un minuto de estudio.
        if (minutes > 0)
          candidates.push({
            item, // Tarea.
            minutes, // Minutos que podemos asignarle.
            restricted: minutes < base, // ¿Ha sido limitada por los plazos?
            priority: calculatePriority(item, days, dayIndex), // Su prioridad.
          });
      }

      // Si ninguna tarea puede recibir minutos,
      // terminamos el bucle del día actual.
      if (!candidates.length) break;

      // Creamos una copia de las candidatas ordenada por prioridad.
      const byPriority = [...candidates].sort(comparePriority);

      // Ordenamos las candidatas para equilibrar las asignaturas.
      candidates.sort(
        (a, b) =>
          // 1. Favorecer la asignatura con menos minutos asignados hoy.
          (subjectToday.get(a.item.task.subject_id) ?? 0) -
            (subjectToday.get(b.item.task.subject_id) ?? 0) ||
          // 2. Si empatan, favorecer la que menos minutos lleva esta semana.
          (subjectTotal.get(a.item.task.subject_id) ?? 0) -
            (subjectTotal.get(b.item.task.subject_id) ?? 0) ||
          // 3. Si siguen empatadas, utilizar la prioridad.
          comparePriority(a, b),
      );

      // Elegimos la primera tarea después de ordenar.
      const choice = candidates[0];

      // Detectamos si la protección de plazos ha condicionado
      // la elección: limitando minutos o excluyendo candidatas.
      const protectedDeadline = choice.restricted || candidates.length < eligible.length;

      // Determinamos el motivo de la recomendación.
      const reason: RecommendationReason = protectedDeadline
        ? "deadline_protection" // Protección de plazos.
        : byPriority[0].item.task.id !== choice.item.task.id
          ? "subject_balance" // Equilibrio entre asignaturas.
          : "priority"; // Selección por prioridad.

      // Extraemos la tarea del candidato elegido.
      const { task } = choice.item;

      // Añadimos un nuevo bloque de estudio al día actual.
      day.blocks.push({
        id: "block:" + day.date + ":" + (day.blocks.length + 1) + ":" + task.id,
        task_id: task.id,
        subject_id: task.subject_id,
        topic_id: task.topic_id,
        exam_id: task.exam_id,
        date: day.date,
        order: day.blocks.length + 1,
        minutes: choice.minutes,
        priority: choice.priority,
        selection_reason: reason,
        explanation: explainBlock(choice.item, choice.minutes, choice.priority, reason),
      });

      // Restamos los minutos asignados del trabajo pendiente.
      choice.item.remaining -= choice.minutes;

      // Sumamos los minutos asignados a la ocupación del día.
      day.allocated_minutes += choice.minutes;

      // Actualizamos los minutos de esta asignatura durante el día.
      subjectToday.set(task.subject_id, (subjectToday.get(task.subject_id) ?? 0) + choice.minutes);

      // Actualizamos los minutos de esta asignatura durante la semana.
      subjectTotal.set(task.subject_id, (subjectTotal.get(task.subject_id) ?? 0) + choice.minutes);
    }

    // Cuando terminamos un día, guardamos los minutos que quedan libres.
    // Si el día no tiene disponibilidad definida, mantenemos null.
    day.unallocated_minutes = day.available_minutes === null ? null : remainingDayCapacity(day);
  }
}
