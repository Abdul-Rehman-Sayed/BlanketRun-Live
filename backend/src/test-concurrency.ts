import { config } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") });

interface BundleSummary {
  id: string;
  availableQty: number;
  version: number;
  status: string;
}

interface BoardResponse {
  bundles?: BundleSummary[];
}

interface ClaimResponse {
  error?: string;
  remainingQty?: number;
  alternatives?: unknown[];
  claim?: { id?: string };
}

const apiUrl = process.env.API_URL?.replace(/\/$/, "");
const bundleId = process.env.CONCURRENCY_BUNDLE_ID;

if (!apiUrl || !bundleId) {
  throw new Error("Set API_URL and CONCURRENCY_BUNDLE_ID in .env to a dev API and disposable test bundle.");
}

async function main(): Promise<void> {
  const boardResponse = await fetch(`${apiUrl}/board`);
  if (!boardResponse.ok) throw new Error(`Board request failed with HTTP ${boardResponse.status}.`);
  const board = await boardResponse.json() as BoardResponse;
  const bundle = board.bundles?.find((candidate) => candidate.id === bundleId);
  if (!bundle) throw new Error(`Bundle ${bundleId} was not found on the board.`);
  if (bundle.status !== "OPEN" || bundle.availableQty < 1) {
    throw new Error(`Bundle ${bundleId} must be OPEN with at least one available unit.`);
  }

  const claim = (volunteerId: string): Promise<Response> => fetch(`${apiUrl}/claims`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      bundleId,
      volunteerId,
      quantity: 1,
      expectedVersion: bundle.version
    })
  });

  const [firstResponse, secondResponse] = await Promise.all([
    claim("volunteer-race-a"),
    claim("volunteer-race-b")
  ]);
  const [firstBody, secondBody] = await Promise.all([
    firstResponse.json() as Promise<ClaimResponse>,
    secondResponse.json() as Promise<ClaimResponse>
  ]);
  const statuses = [firstResponse.status, secondResponse.status].sort((a, b) => a - b);

  if (statuses[0] !== 200 || statuses[1] !== 409) {
    throw new Error(`Expected one HTTP 200 and one HTTP 409; received ${statuses.join(" and ")}.`);
  }
  const conflict = firstResponse.status === 409 ? firstBody : secondBody;
  if (typeof conflict.remainingQty !== "number" || !Array.isArray(conflict.alternatives) || conflict.alternatives.length > 2) {
    throw new Error("The HTTP 409 response did not include fresh stock and at most two alternatives.");
  }

  console.log(JSON.stringify({
    event: "concurrency_check_passed",
    bundleId,
    statuses: [firstResponse.status, secondResponse.status],
    winnerClaimId: firstResponse.status === 200 ? firstBody.claim?.id : secondBody.claim?.id,
    remainingQty: conflict.remainingQty,
    alternatives: conflict.alternatives.length
  }));
  console.log("The successful request reserves one unit for 30 minutes; run this only against a disposable development bundle.");
}

main().catch((error: unknown) => {
  console.error(JSON.stringify({ event: "concurrency_check_failed", message: error instanceof Error ? error.message : "Unexpected error." }));
  process.exitCode = 1;
});
