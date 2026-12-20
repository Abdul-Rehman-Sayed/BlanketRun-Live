import type { BoardResponse, ClaimResponse, ConflictResponse, Urgency, UrgencyResponse } from "../types";

const apiUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/$/, "");

export const apiConfigured = Boolean(apiUrl);

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly payload: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!apiUrl) throw new Error("Set VITE_API_URL to the deployed Lambda Function URL.");
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers }
    });
  } catch {
    throw new Error("Could not reach the dispatch API. Check the connection and try again.");
  }

  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof payload.message === "string" ? payload.message : `Request failed (${response.status}).`;
    throw new ApiError(response.status, message, payload);
  }
  return { ...payload, httpStatus: response.status } as T;
}

export const api = {
  getBoard: () => request<BoardResponse>("/board"),

  createClaim: (input: { bundleId: string; volunteerId: string; quantity: number; expectedVersion: number }) =>
    request<ClaimResponse & { httpStatus: number }>("/claims", { method: "POST", body: JSON.stringify(input) }),

  completeClaim: (claimId: string) =>
    request<{ claim: ClaimResponse["claim"] }>(`/claims/${encodeURIComponent(claimId)}/complete`, {
      method: "POST",
      body: "{}"
    }),

  updateUrgency: (shelterId: string, input: { urgency: Urgency; note: string; expectedVersion: number }) =>
    request<UrgencyResponse>(`/shelters/${encodeURIComponent(shelterId)}/urgency`, {
      method: "PATCH",
      body: JSON.stringify(input)
    })
};

export function conflictFrom(error: unknown): ConflictResponse | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const payload = error.payload as Partial<ConflictResponse>;
  if (payload.error !== "CONFLICT" || !Array.isArray(payload.alternatives)) return null;
  return payload as ConflictResponse;
}
