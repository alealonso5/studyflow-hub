import { queryOptions } from "@tanstack/react-query";
import { getAvailabilityOverrides, getStudyAvailability } from "./availability.api";

export function weeklyAvailabilityQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["study-availability", userId] as const,
    enabled: Boolean(userId),
    queryFn: () => getStudyAvailability(userId),
  });
}
export function availabilityOverridesQueryOptions(userId: string, start: string, end: string) {
  return queryOptions({
    queryKey: ["availability-overrides", userId, start, end] as const,
    enabled: Boolean(userId),
    queryFn: () => getAvailabilityOverrides(userId, start, end),
  });
}
export function availabilityMutationKey(userId: string) {
  return ["availability-settings", userId] as const;
}
