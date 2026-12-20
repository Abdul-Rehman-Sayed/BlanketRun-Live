import type { Claim, Shelter } from "../types";
import { remainingSeconds } from "./time.ts";

type Snapshot = Pick<Shelter, "id" | "urgency" | "urgencyNote" | "version" | "name">;
export interface HoldRecord extends Omit<Claim, "createdAt" | "expiresAt"> {
  createdAt?: string | number;
  expiresAt?: string | number;
  original?: Snapshot;
  latest?: Snapshot;
  change?: { previous: Snapshot; current: Snapshot };
  unavailable?: string;
}

export function snapshot(item?: Shelter): Snapshot | undefined {
  if (!item) return;
  const {id, urgency, urgencyNote, version, name} = item;
  return {id, urgency, urgencyNote, version, name};
}

export function active(item: HoldRecord) {
  return item.status === "RESERVED" && !item.unavailable && remainingSeconds(item.expiresAt) > 0;
}

export function reassess(item: HoldRecord, shelters: Shelter[]): HoldRecord {
  const previous = item.latest ?? item.original;
  if (!previous || !active(item)) return item;
  const current = snapshot(shelters.find(s => s.id === previous.id));
  if (!current || current.version <= previous.version) return item;
  const changed = current.urgency !== previous.urgency || current.urgencyNote !== previous.urgencyNote;
  return { ...item, latest: current, change: changed ? {previous,current} : item.change };
}

export function loadHolds(): HoldRecord[] {
  try {
    const items = JSON.parse(sessionStorage.getItem("blanketrun.holds") ?? "[]");
    return Array.isArray(items) ? items.filter(item => item && typeof item.id === "string") : [];
  } catch { return []; }
}
