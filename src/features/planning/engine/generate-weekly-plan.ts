// Importa la función que calcula los minutos pendientes de una tarea.
import { getRemainingTaskMinutes } from "../../study-tasks/helpers.ts";

// Importa el algoritmo que distribuye las tareas entre los días.
import { allocateStudyBlocks } from "./allocation.ts";

// Funciones para calcular disponibilidad y comprobar fechas permitidas.
import { buildPlanningDays, daysUntilLastAllowed, isAllowedDate } from "./capacity.ts";

// Funciones que generan advertencias y explicaciones.
import { collectInputWarnings, explainUnplanned } from "./explanations.ts";

// Calcula la puntuación de prioridad de una tarea.
import { calculatePriority } from "./priority.ts";

// Comprueba que los datos de entrada sean correctos.
import { validateWeeklyPlanInput } from "./validation.ts";

// Importa los tipos que definen las entradas, salidas y tareas internas.
import type { WeeklyPlanInput, WeeklyPlanProposal, WorkItem, UnplannedWork } from "./types.ts";

// FUNCIÓN PRINCIPAL: recibe los datos del estudiante y devuelve el plan semanal.
export function generateWeeklyPlan(input: WeeklyPlanInput): WeeklyPlanProposal {
  // 1. VALIDAR LOS DATOS

  // Comprueba los datos y devuelve una versión validada.
  const data = validateWeeklyPlanInput(input);

  // Genera los siete días con sus respectivas disponibilidades.
  const days = buildPlanningDays(data);

  // Obtiene la fecha del último día de la semana.
  const endDate = days[6].date;

  // Crea mapas para buscar rápidamente temas y exámenes mediante sus ID.
  const topics = new Map(data.topics.map((row) => [row.id, row]));
  const exams = new Map(data.exams.map((row) => [row.id, row]));

  // Lista de tareas que no necesitan planificarse.
  const ignored: WeeklyPlanProposal["ignored_tasks"] = [];

  // Lista de tareas que sí procesará el algoritmo.
  const items: WorkItem[] = [];

  // 2. PREPARAR LAS TAREAS

  // Recorre todas las tareas del estudiante.
  for (const task of data.tasks) {
    // Calcula los minutos que quedan pendientes.
    const remaining = getRemainingTaskMinutes(task);

    // Si no queda trabajo, ignoramos la tarea.
    if (remaining === 0) {
      ignored.push({
        task_id: task.id,
        reason:
          task.status === "completed" || task.status === "cancelled"
            ? task.status
            : "no_remaining_work",
      });

      // Salta directamente a la siguiente tarea.
      continue;
    }

    // Define los límites temporales de la tarea.
    // La fecha límite se incluye; el día del examen se excluye.
    const constraints = {
      deadline_inclusive: task.deadline,
      exam_exclusive: task.exam_id ? exams.get(task.exam_id)!.exam_date : null,
    };

    // -1 significa que todavía no se ha encontrado ningún día válido.
    let last = -1;

    // Busca el último día de la semana en el que puede realizarse la tarea.
    days.forEach((day, index) => {
      if (isAllowedDate(day.date, constraints)) last = index;
    });

    // Calcula la distancia entre el final de la semana y el último día permitido.
    const daysLeft = daysUntilLastAllowed(endDate, constraints);

    // Añade la tarea y sus datos preparados a la lista del algoritmo.
    items.push({
      task,
      topic: task.topic_id ? topics.get(task.topic_id)! : null,
      constraints,
      remaining,
      original_remaining: remaining,
      last_eligible_index: last,
      deadline_within_horizon: daysLeft !== null && daysLeft <= 0,
    });
  }

  // 3. CALCULAR LAS PRIORIDADES INICIALES

  // Calcula la prioridad de cada tarea antes de distribuir los minutos.
  // Map permite recuperar rápidamente una prioridad mediante el ID de la tarea.
  const initialPriorities = new Map(
    items.map((item) => [item.task.id, calculatePriority(item, days, 0)]),
  );

  // 4. DETECTAR ADVERTENCIAS INICIALES

  // Comprueba situaciones como datos incompletos o disponibilidad sin definir.
  const warnings = collectInputWarnings(
    items,
    days,

    // Set elimina los identificadores duplicados de asignaturas con exámenes.
    new Set(data.exams.map((exam) => exam.subject_id)),
  );

  // 5. DISTRIBUIR LAS TAREAS

  // Ejecuta el algoritmo que asigna bloques de estudio a los siete días.
  // Actualiza los minutos restantes de items y los bloques de days.
  allocateStudyBlocks(items, days, data.max_block_minutes);

  // 6. IDENTIFICAR TRABAJO SIN PLANIFICAR

  // Selecciona las tareas que todavía tienen minutos pendientes.
  const unplanned: UnplannedWork[] = items
    .filter((item) => item.remaining > 0)

    // Convierte cada tarea pendiente en un registro explicativo.
    .map((item) => ({
      task_id: item.task.id,
      subject_id: item.task.subject_id,

      // Minutos pendientes antes de ejecutar el algoritmo.
      remaining_minutes: item.original_remaining,

      // Minutos que sí se han conseguido distribuir.
      scheduled_minutes: item.original_remaining - item.remaining,

      // Minutos que no han podido asignarse.
      unplanned_minutes: item.remaining,

      // Determina por qué no se ha podido planificar todo.
      reason:
        item.last_eligible_index < 0
          ? "outside_allowed_dates"
          : item.deadline_within_horizon
            ? "deadline_capacity_shortfall"
            : "horizon_capacity_shortfall",

      // Conserva las restricciones temporales de esa tarea.
      constraints: { ...item.constraints },
    }));

  // Añade advertencias explicando el trabajo que ha quedado sin planificar.
  warnings.push(...unplanned.map(explainUnplanned));

  // 7. CALCULAR LOS TOTALES DE LA SEMANA

  // Suma todo el trabajo pendiente inicial de las tareas procesadas.
  const remaining = items.reduce((sum, item) => sum + item.original_remaining, 0);

  // Suma los minutos que el algoritmo ha asignado en los siete días.
  const scheduled = days.reduce((sum, day) => sum + day.allocated_minutes, 0);

  // 8. DEVOLVER LA PROPUESTA SEMANAL

  return {
    // Versión del motor utilizado.
    engine_version: "weekly-v1",

    // Usuario y período de planificación.
    user_id: data.user_id,
    start_date: data.start_date,
    end_date: endDate,

    // Reglas utilizadas para generar los bloques.
    policy: {
      max_block_minutes: data.max_block_minutes,
      deadline_inclusive: true,
      exam_day_excluded: true,
    },

    // Siete días con sus bloques de estudio.
    days,

    // Resumen individual de cada tarea procesada.
    tasks: items.map((item) => ({
      task_id: item.task.id,
      subject_id: item.task.subject_id,

      // Trabajo pendiente antes de planificar.
      remaining_minutes: item.original_remaining,

      // Trabajo que se ha conseguido distribuir.
      scheduled_minutes: item.original_remaining - item.remaining,

      // Trabajo que todavía queda sin asignar.
      unplanned_minutes: item.remaining,

      // Restricciones de fecha y prioridad inicial.
      constraints: { ...item.constraints },
      initial_priority: initialPriorities.get(item.task.id)!,
    })),

    // Tareas completadas, canceladas o sin trabajo pendiente.
    ignored_tasks: ignored,

    // Tareas que no han podido planificarse completamente.
    unplanned,

    // Advertencias detectadas durante el proceso.
    warnings,

    // Estadísticas generales del plan semanal.
    summary: {
      // Total de minutos de disponibilidad conocida.
      known_capacity_minutes: days.reduce((sum, day) => sum + (day.available_minutes ?? 0), 0),

      // Número de días sin disponibilidad configurada.
      undefined_days: days.filter((day) => day.available_minutes === null).length,

      // Trabajo pendiente inicial.
      remaining_minutes: remaining,

      // Trabajo que se ha conseguido planificar.
      scheduled_minutes: scheduled,

      // Trabajo que ha quedado sin planificar.
      unplanned_minutes: remaining - scheduled,
    },
  };
}
