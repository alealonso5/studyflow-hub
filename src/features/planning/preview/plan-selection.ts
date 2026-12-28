export function planSelectionAfterClick(
  currentPlanId: string | null,
  clickedPlanId: string,
  hasUnsavedChanges: boolean,
  confirmDiscard: () => boolean,
): string | null {
  const nextPlanId = currentPlanId === clickedPlanId ? null : clickedPlanId;
  if (nextPlanId !== currentPlanId && hasUnsavedChanges && !confirmDiscard()) return currentPlanId;
  return nextPlanId;
}
