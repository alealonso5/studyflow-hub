import { updateSubjectTopic } from "./subject-topics.api";
import type { SubjectTopic } from "./types";

export type TopicDirection = "up" | "down";

export function sortTopics(topics: readonly SubjectTopic[]): SubjectTopic[] {
  return [...topics].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

export function getNextTopicPosition(topics: readonly SubjectTopic[]): number {
  const next = topics.reduce((max, topic) => Math.max(max, topic.position), -1) + 1;
  if (next > 2147483647)
    throw new Error(
      "El orden actual ha alcanzado su límite. Reordena los temas antes de añadir otro.",
    );
  return next;
}

/** Normalize ties/gaps to a deterministic sequence without touching other fields. */
export function getTopicMoveUpdates(
  topics: readonly SubjectTopic[],
  topicId: string,
  direction: TopicDirection,
) {
  const ordered = sortTopics(topics);
  const index = ordered.findIndex((topic) => topic.id === topicId);
  if (index < 0) throw new Error("El tema ya no está en esta lista. Actualiza el temario.");
  const destination = index + (direction === "up" ? -1 : 1);
  if (destination < 0 || destination >= ordered.length) return [];
  [ordered[index], ordered[destination]] = [ordered[destination], ordered[index]];
  return ordered.flatMap((topic, position) =>
    topic.position === position ? [] : [{ id: topic.id, position }],
  );
}

/** Existing API writes are sequential, not a database transaction. Refetch on failure. */
export async function moveSubjectTopic(
  userId: string,
  subjectId: string,
  topics: readonly SubjectTopic[],
  topicId: string,
  direction: TopicDirection,
) {
  if (
    topics.some((topic) => topic.user_id !== userId || topic.subject_id !== subjectId) ||
    new Set(topics.map((topic) => topic.id)).size !== topics.length
  ) {
    throw new Error("La lista no corresponde a esta asignatura y usuario. Actualiza el temario.");
  }
  const updates = getTopicMoveUpdates(topics, topicId, direction);
  try {
    for (const update of updates)
      await updateSubjectTopic(userId, update.id, { position: update.position });
  } catch (error) {
    throw new Error(
      `No se pudo completar el orden; actualiza para comprobar el orden guardado. ${error instanceof Error ? error.message : "Error de conexión."}`,
    );
  }
}
