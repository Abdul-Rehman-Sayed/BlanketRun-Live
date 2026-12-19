# BlanketRun Live

BlanketRun Live is a winter relief dispatch board for the WeMakeDevs Winter Hacks challenge. Volunteers can reserve pickup bundles against shelter needs. Coordinators can raise a shelter's urgency and alert subscribers.

## How it works

```mermaid
flowchart LR
  Browser --> Amplify[AWS Amplify Hosting]
  Browser --> API[Lambda Function URL]
  API --> DB[(DynamoDB)]
  DB -->|TTL stream| API
  API --> SNS[Amazon SNS]
  SNS --> Email[Coordinator email]
  API --> CW[CloudWatch logs and metrics]
```

Claims use a DynamoDB transaction and version check, so two simultaneous requests cannot reserve the same stock. Reservations expire after 30 minutes. Conflicts return refreshed stock and nearby alternatives. The API records the `DoubleClaimPrevented` metric in CloudWatch.

The app includes Volunteer A, Volunteer B, and Shelter Coordinator views, a simultaneous-claim demo, and a one-click alternative claim. Seed records are fictional Bengaluru demo data.

The API provides `GET /board`, `POST /claims`, `POST /claims/{id}/complete`, and `PATCH /shelters/{id}/urgency`.

## Run the frontend

Use Node.js 24 and npm. Create `frontend/.env.local` from the example file, set `VITE_API_URL` to the SAM stack's `ApiUrl` output, then run:

```powershell
Copy-Item frontend/.env.example frontend/.env.local
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev -- --host 127.0.0.1
```

Build the frontend with `npm.cmd --prefix frontend run build`.

## Backend checks

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix backend run typecheck
npm.cmd --prefix backend run build
```

The optional concurrency check uses `API_URL` and `CONCURRENCY_BUNDLE_ID` in the root `.env`:

```powershell
npm.cmd --prefix backend run test:concurrency
```

It reserves one unit for up to 30 minutes. Run it only against a disposable development bundle.

## Deploy

- In Amplify, set the app root to `frontend`; `amplify.yml` configures the build.
- Set Amplify's `VITE_API_URL` to the deployed `ApiUrl` and redeploy.
- Build and deploy the API from the repository root:

```powershell
sam validate --lint --template-file infra/template.yaml
sam build --template-file infra/template.yaml
sam deploy --guided --template-file .aws-sam/build/template.yaml --region ap-south-1
```

Use the exact Amplify site origin for the SAM `AllowedOrigin` parameter. After deployment, seed only a demo table using the root `.env.example` settings. Subscribe a coordinator email to the stack's SNS topic and confirm the subscription.

To seed a development table, copy `.env.example` to `.env`, set the deployed table name and AWS region, then run:

```powershell
Copy-Item .env.example .env
npm.cmd --prefix backend run seed
```

## Security and cost

The Lambda Function URL is public and the role switcher is for demonstration; neither provides user authentication. Use fictional data only. The template avoids VPC, NAT Gateway, and EC2, but AWS usage is not guaranteed to be free. Remove the SAM stack and Amplify app when the live demo is no longer needed.

## Demo video (2:45)

- **0:00–0:30:** Explain the dispatch problem and show the AWS architecture.
- **0:30–0:55:** Show the board and switch volunteer/coordinator views.
- **0:55–1:15:** Reserve a bundle and show updated stock.
- **1:15–2:00:** Run the simultaneous-claim demo, show the conflict, alternative, and CloudWatch metric.
- **2:00–2:25:** Raise a shelter's urgency and show the SNS email.
- **2:25–2:45:** Summarize race safety, security limits, and expected impact.

## AI tools used

List the tools used and their contribution before submission.
