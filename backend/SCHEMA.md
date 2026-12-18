# DynamoDB single-table schema

The table uses string partition and sort keys (`PK`, `SK`) and on-demand billing. The hot read paths use `GetItem` for known records and `Query` for the two board partitions. No secondary index or table scan is required.

| Entity | PK | SK | Purpose |
| --- | --- | --- | --- |
| Pickup bundle | `BOARD#BUNDLES` | `BUNDLE#<bundleId>` | Board listing and the versioned inventory record updated during a claim. |
| Shelter | `BOARD#SHELTERS` | `SHELTER#<shelterId>` | Coordinator board and urgency record. |
| Claim | `CLAIM#<claimId>` | `META` | Reservation state, volunteer, bundle, quantity, and optional `expiresAt`. |

## Inventory and claim fields

Bundle records carry `availableQty`, `totalQty`, `version`, and `status` (`OPEN` or `RESERVED`). Claim creation will transactionally update the bundle with the condition `availableQty >= :qty AND version = :expectedVersion`, decrement available quantity, increment the version, and put the claim record. A losing concurrent request can then re-read the bundle and query `BOARD#BUNDLES` for open alternatives.

Reservation claims use `status: RESERVED` and an `expiresAt` Unix timestamp in seconds for the 30-minute hold. Completed claims transition to `COMPLETED`. DynamoDB TTL removes expired records asynchronously; TTL is a storage cleanup mechanism, not a transaction or a stock-restoration trigger. The backend must release expired reservations through a conditional transaction before reporting their quantity as available. The TTL deletion timing itself is not suitable for keeping the inventory counter correct.

## Seed data

`backend/src/seed.ts` upserts five demonstration pickup bundles and four demonstration shelters using `PutItem` calls. The rows are illustrative Bengaluru data, not live partner listings. Re-running the script refreshes those nine known IDs and does not delete unrelated table records.
