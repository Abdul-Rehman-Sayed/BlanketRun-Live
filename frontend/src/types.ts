export type Role = "volunteer-a" | "volunteer-b" | "coordinator";
export type Urgency = "NORMAL" | "HIGH" | "CRITICAL";

export interface PickupLocation {
  area: string;
  address: string;
  landmark: string;
}

export interface Bundle {
  id: string;
  name: string;
  description: string;
  category: string;
  unit: string;
  totalQty: number;
  availableQty: number;
  version: number;
  status: "OPEN" | "RESERVED";
  pickupLocation: PickupLocation;
  destinationShelterId: string;
  pickupWindow: string;
  updatedAt: string;
  demonstrationData?: boolean;
}

export interface Shelter {
  id: string;
  name: string;
  area: string;
  address: string;
  urgency: Urgency;
  urgencyNote: string;
  capacity: number;
  peoplePresent: number;
  version: number;
  updatedAt: string;
  demonstrationData?: boolean;
}

export interface BoardResponse {
  bundles: Bundle[];
  shelters: Shelter[];
  generatedAt: string;
}

export interface Claim {
  id: string;
  bundleId: string;
  volunteerId: string;
  quantity: number;
  status: "RESERVED" | "COMPLETED" | "EXPIRED";
  createdAt: string;
  expiresAt?: number;
}

export interface ClaimResponse {
  claim: Claim;
  remainingQty: number;
  version: number;
  alertPublished: boolean | null;
}

export interface ConflictResponse {
  error: "CONFLICT";
  message: string;
  remainingQty: number;
  version: number;
  alternatives: Bundle[];
}

export interface UrgencyResponse {
  shelter: Shelter;
  alertPublished: boolean | null;
}

export interface ActivityEvent {
  id: string;
  event: string;
  detail: string;
  time: string;
  tone: "green" | "amber" | "red" | "slate";
}
