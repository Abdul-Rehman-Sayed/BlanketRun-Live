# BlanketRun Live

A Bengaluru winter relief dispatch demo for WeMakeDevs Winter Hacks 2026. Volunteers can reserve available supplies, see what changed at their assigned shelter and confirm a pickup. Coordinators update shelter priorities and notes.

Two volunteers can act on the same inventory snapshot. A shelter can also change its request after a reservation. BlanketRun uses conditional writes for the first problem and versioned, acknowledgeable notices for the second.

## Try the workflow

1. Pick a simulated volunteer. Filter the list or enter a starting area. **Why this pickup?** explains the recommended bundle.
2. Use **Map** to inspect collection points and shelters, or reserve from the list. The confirmation dialog limits claims to 1–10 available units.
3. **Test double claim** sends two real one-unit requests for the same version after confirmation. Inspect each HTTP result. A conflict offers refreshed, ranked stock, preferring the same category. The alternative uses its own version.
4. In **My pickups**, check the countdown. Switch to **Shelter Coordinator**, edit the assigned shelter and switch back. Another tab receives changes on its next successful refresh. Review the new note and acknowledge it. The destination stays fixed.
5. Confirm a pickup only after collection. This records collection, not delivery. The briefing summarizes critical shelters, assigned inventory and session completions.

## Architecture

```mermaid
flowchart LR
  GitHub --> Amplify[AWS Amplify Hosting]
  Amplify --> Browser[React browser app]
  Browser --> URL[Lambda Function URL]
  URL --> Lambda[Node.js 24 Lambda]
  Lambda --> DB[(DynamoDB)]
  DB -->|TTL deletions via Streams| Lambda
  Lambda --> SNS[Amazon SNS]
  SNS --> Email[Confirmed email subscription]
  Lambda --> CW[CloudWatch logs and metrics]
  Browser -->|Map view only| OSM[OpenStreetMap tiles]
```

React 19, TypeScript, Vite, Tailwind CSS 4 and Lucide power the UI. Leaflet loads on demand. The backend uses Zod, AWS SDK v3 and esbuild. SAM and CloudFormation define the backend in [infra/template.yaml](infra/template.yaml).

- `GET /board` queries bundle and shelter partitions and checks due holds. Visible tabs poll every 15 seconds. The UI refreshes on visibility return and ignores superseded reads.
- `POST /claims` atomically checks OPEN status, sufficient quantity and expectedVersion, decrements stock, increments the version and creates a 30-minute hold. A competing version normally gets HTTP 409 with remaining stock and up to two suggestions. The UI ranks the refreshed board. CloudWatch records claim conflicts as `BlanketRunLive/DoubleClaimPrevented`, including stale or insufficient stock.
- `POST /claims/:id/complete` conditionally completes an unexpired hold and removes TTL and index keys. The ActiveHolds index supports request-time stock release. If DynamoDB TTL deletes a reserved item first, the stream handler restores stock with a release marker for replay protection. TTL cleanup is asynchronous. See [schema](backend/SCHEMA.md).
- `PATCH /shelters/:id/urgency` checks the shelter version. Escalations to High or Critical and claims of at least eight units trigger SNS. A successful publish indicates SNS acceptance. Delivery depends on the confirmed subscription.
- Session records retain the original destination, urgency, note and version. Fresh versions trigger reassessment for active holds. Acknowledging a change prevents the same version from resurfacing. The app has no verified item-level demand and makes no automatic reassignment.

## How recommendations work

[Dispatch engine](frontend/src/lib/dispatchEngine.ts) ranks open, valid, filtered stock with known destinations using a local rule-based score.

| Signal | Weight | Normalization |
|---|---:|---|
| Shelter urgency | 45% | Critical 1, High 0.65, Normal 0.25 |
| Volunteer to pickup | 25% | 5 / (5 + km) |
| Inventory | 15% | Available / total |
| Occupancy pressure | 10% | People / capacity capped at 1 |
| Pickup to shelter | 5% | 5 / (5 + km) |

Score = 100 × weighted sum / available weight. Missing signals drop out, including occupancy with zero capacity. ID breaks ties. Occupancy is context, not a demand estimate. Haversine distances use a 6,371 km Earth radius. Both legs and their sum are straight-line estimates.

Coordinates represent fictional neighborhoods approximately. Manual starting areas work without GPS. **Use my location** requests permission explicitly. Position stays in memory. Opening tiles or directions can reveal the viewed area to a provider. The list works without tiles.

## Local setup and verification

Use Node 24, npm, and PowerShell from the repository root.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix backend ci
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
```

Set `VITE_API_URL` in `frontend/.env.local` to an authorized development API. Its AllowedOrigin must match the browser exactly, including port. The SAM default is `http://localhost:5173`. An empty URL shows an unavailable board. The UI never fills it with sample records. A hosted API can change shared inventory and consume AWS usage.

```powershell
npm.cmd --prefix frontend run dev -- --host localhost
```

Run checks in a separate terminal.

```powershell
node frontend/dispatch.test.mjs
npm.cmd --prefix frontend run build
npm.cmd --prefix backend run typecheck
npm.cmd --prefix backend run build
sam validate --lint --template-file infra/template.yaml --region ap-south-1
```

The separate `npm.cmd --prefix backend run test:concurrency` script requires `API_URL` and `CONCURRENCY_BUNDLE_ID` in root `.env`. It writes a real hold. Use only with disposable development data. The seed script overwrites the nine demo records. Existing deployments need no reseeding.

## Deployment reference

Use AWS CLI and SAM CLI with an authorized deployment profile. From the root:

```powershell
$env:Path = (Resolve-Path ".\backend\node_modules\.bin").Path + ";" + $env:Path
sam build --template-file infra/template.yaml --build-dir .aws-sam/build
sam deploy --guided --template-file .aws-sam/build/template.yaml --stack-name blanketrun-live --region ap-south-1 --profile blanketrun-sam
```

Use the exact Amplify site origin for AllowedOrigin. Review the changeset before confirming. SAM supplies TABLE_NAME, SNS_TOPIC_ARN and ALLOWED_ORIGIN. AWS_REGION and AWS_PROFILE configure local SDK use. DYNAMODB_ENDPOINT is an optional handler override. Confirm a coordinator email subscription on the stack topic. Amplify uses the connected master branch, app root frontend and [amplify.yml](amplify.yml). Set VITE_API_URL to the stack ApiUrl and rebuild from source.

## Limits and costs

The API is public and unauthenticated. Roles are simulated. Origin checks, validation and a 60-request-per-IP minute limit do not establish identity. Use fictional data only. My pickups uses tab sessionStorage, with in-memory fallback, and is not authoritative claim history. The activity feed is in memory. A local countdown cannot confirm stock restoration.

No paid map API or model is required. Amplify builds and hosting, Lambda, DynamoDB, S3 artifacts, SNS and CloudWatch can incur charges depending on plan and usage. Free Tier coverage is account-specific.

Future work includes authenticated roles, durable reservation history and verified shelter demand before any reassignment workflow.

## Credits and AI disclosure

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Mapping by [Leaflet](https://leafletjs.com/). Icons by [Lucide](https://lucide.dev/), typography by [Inter](https://rsms.me/inter/). Relief artwork supplied in the project design kit. Open-source dependencies include React, Vite, Tailwind CSS, Zod and AWS SDK for JavaScript.

ChatGPT and Codex assisted with architecture, implementation, interface design, debugging, test automation and documentation. Runtime ranking and briefing use deterministic local calculations.
