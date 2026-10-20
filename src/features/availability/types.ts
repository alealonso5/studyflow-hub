import type { PlanningDate } from "../planning/types";

/** ISO 8601: Monday = 1, Sunday = 7. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type StudyAvailability = {
  id: string;
  user_id: string;
  iso_weekday: IsoWeekday;
  available_minutes: number;
  created_at: string;
  updated_at: string;
};

export type SetStudyAvailabilityInput = {
  iso_weekday: IsoWeekday;
  available_minutes: number;
};

export type AvailabilityOverride = {
  id: string;
  user_id: string;
  availability_date: PlanningDate;
  available_minutes: number;
  created_at: string;
  updated_at: string;
};

export type SetAvailabilityOverrideInput = {
  availability_date: PlanningDate;
  available_minutes: number;
};
