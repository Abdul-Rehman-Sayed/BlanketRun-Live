# DynamoDB single-table schema

The table uses string partition and sort keys (`PK`, `SK`) and on-demand billing. The hot read paths use `GetItem` for known records and `Query` for the two board partitions. The `ActiveHolds` GSI supports expiring reservations by bundle without a table scan. No hot path uses `Scan`.

| Entity | PK | SK | Purpose |
| --- | --- | --- | --- |
| Pickup bundle | `BOARD#BUNDLES` | `BUNDLE#<bundleId>` | Board listing and the versioned inventory record updated during a claim. |
| Shelter | `BOARD#SHELTERS` | `SHELTER#<shelterId>` | Coordinator board and urgency record. |
| Claim | `CLAIM#<claimId>` | `META` | Reservation state, volunteer, bundle, quantity, and optional `expiresAt`. |
| Rate-limit bucket | `RATE#<hashedSourceIp>` | `WINDOW#<minute>` | Atomic per-source-IP request counter; TTL removes old buckets. |
| Expiry release marker | `RELEASE#<claimId>` | `META` | Idempotency marker for a TTL stream event that returns held stock. |

Active reserved claims carry `GSI1PK = HOLD#<bundleId>` and `GSI1SK = EXPIRES#<zero-paddedUnixSeconds>#<claimId>`. Completion or logical expiry removes both GSI keys.

## Inventory and claim fields

Bundle records carry `availableQty`, `totalQty`, `version`, and `status` (`OPEN` or `RESERVED`). Claim creation will transactionally update the bundle with the condition `availableQty >= :qty AND version = :expectedVersion`, decrement available quantity, increment the version, and put the claim record. A losing concurrent request can then re-read the bundle and query `BOARD#BUNDLES` for open alternatives.

Reservation claims use `status: RESERVED` and an `expiresAt` Unix timestamp in seconds for the 30-minute hold. The board and claim routes query `ActiveHolds` and transactionally move due claims to `EXPIRED` while restoring quantity. Completed claims transition from `RESERVED` to `COMPLETED` and have their TTL/index keys removed. DynamoDB TTL is asynchronous cleanup; a DynamoDB Stream consumer handles TTL-deleted reservations and uses a release marker to restore stock exactly once if TTL wins the race with an API request.

The API's per-source-IP fixed-window rate limit is stored using `RATE#<sha256-prefix>` / `WINDOW#<epoch-minute>` keys. Claim quantity is capped at 10 per request. Board and shelter requests use `Query`; request counters and known records use `UpdateItem` and `GetItem`.

## Seed data

`backend/src/seed.ts` upserts five demonstration pickup bundles and four demonstration shelters using `PutItem` calls. The rows are illustrative Bengaluru data, not live partner listings. Re-running the script refreshes those nine known IDs and does not delete unrelated table records.
