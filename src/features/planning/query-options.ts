import { queryOptions } from "@tanstack/react-query";

import { getExams } from "../exams/exams.api";
import { getSubjectTopics } from "../subject-topics/subject-topics.api";

export function examsQueryOptions(userId: string | undefined) {
  return queryOptions({
    queryKey: ["exams", userId] as const,
    enabled: Boolean(userId),
    queryFn: () => {
      if (!userId) throw new Error("Inicia sesión para consultar exámenes.");
      return getExams(userId);
    },
  });
}

export function topicsQueryOptions(userId: string, subjectId: string) {
  return queryOptions({
    queryKey: ["subject-topics", userId, subjectId] as const,
    queryFn: () => getSubjectTopics(userId, subjectId),
    enabled: Boolean(userId && subjectId),
  });
}

export function plannerMutationKey(userId: string, subjectId: string) {
  return ["subject-planner", userId, subjectId] as const;
}
