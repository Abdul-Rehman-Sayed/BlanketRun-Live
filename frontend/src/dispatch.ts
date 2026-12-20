import type { Urgency } from "./types";

export const urgencyOrder = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };

export function isEscalation(previous: Urgency, next: Urgency) {
  return urgencyOrder[next] < urgencyOrder[previous];
}

export function alertMessage(published: boolean | null) {
  if (published === null) return "";
  return published ? "Alert accepted by SNS" : "Saved, but the alert failed";
}

export function label(value: string) {
  return value[0] + value.slice(1).toLowerCase().replaceAll("_", " ");
}
