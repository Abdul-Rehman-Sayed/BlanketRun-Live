# BlanketRun Live

**Race-safe winter relief dispatch for WeMakeDevs Winter Hacks (Dec 17–20, 2026).**

BlanketRun Live helps Bengaluru volunteers coordinate winter donation pickups against current shelter needs. A volunteer can reserve a bundle, complete a pickup, or see a fresh conflict response and choose another bundle. A shelter coordinator can raise a shelter's urgency while a route is underway and publish an SNS alert.

The frontend uses the real Lambda API. When `VITE_API_URL` is empty, it shows a configuration state instead of inventing stock.

## Architecture

```mermaid
flowchart LR
  V[Volunteer or coordinator browser] -->|HTTPS| A[AWS Amplify Hosting<br/>React, TypeScript, Vite]
  A -->|Function URL API| L[AWS Lambda<br/>DispatchApi]
  L -->|Query, GetItem, conditional transaction| D[(DynamoDB<br/>single dispatch table<br/>ActiveHolds GSI, TTL, Streams)]
  D -->|TTL service deletion stream| L
  L -->|Publish urgent or large-claim alert| S[Amazon SNS]
  S --> E[Coordinator email subscription]
  L -->|Structured JSON and EMF metric| C[Amazon CloudWatch Logs and Metrics]
```

Amplify serves the static frontend. The browser calls the Lambda Function URL, which reads and updates the single DynamoDB table. The same Lambda handles DynamoDB TTL deletion stream records. It publishes coordinator alerts through SNS and writes structured logs, including the `DoubleClaimPrevented` CloudWatch Embedded Metric Format counter.

## What is implemented

- Volunteer A, Volunteer B, and Shelter Coordinator views, a responsive pickup board, claim and urgency dialogs, loading and empty states, toasts, and a simultaneous-claim demo action.
- Four API routes: `GET /board`, `POST /claims`, `POST /claims/{id}/complete`, and `PATCH /shelters/{id}/urgency`.
- Five Bengaluru demo bundles and four shelters in the seed script. Seed data is demonstration data; replace it with verified operational data before real dispatch use.
- A real DynamoDB-backed API. There is no mock inventory fallback.

## Race safety and expiry

A claim is written with `TransactWriteItems`: the bundle update requires `availableQty >= quantity`, `version = expectedVersion`, and `status = OPEN`, and the transaction creates a `RESERVED` claim record. Completion and expiry validate the reservation state before changing it to `COMPLETED` or `EXPIRED`. A stale or insufficient claim returns HTTP `409` with refreshed remaining stock and up to two open alternatives. The UI offers a one-click alternative claim. Successful claims reserve stock for 30 minutes.

The `ActiveHolds` GSI finds reservations that have reached their expiry time, so the API can release them when processing board reads. DynamoDB TTL is enabled on `expiresAt`, and its stream handles TTL service deletions as an idempotent cleanup fallback. TTL deletion is asynchronous and can occur days after the timestamp; inventory correctness does not depend on an immediate TTL delete ([AWS DynamoDB TTL guide](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html)). There is no cron job or `Scan` in the hot request paths.

The concurrency script makes two requests using the same bundle version and checks for exactly one `200` and one `409`. It reserves one unit for up to 30 minutes. Use a development stack and a disposable bundle; do not run it against production stock.

## Security and operational notes

- Lambda validates every request with Zod, rejects unexpected fields, caps request bodies at 8 KB and claims at 10 units, and limits each source IP to 60 requests per minute. AWS credentials stay in the local credential provider; `.env` is ignored by Git and `.env.example` contains configuration names only.
- Function URL CORS permits one exact origin from the `AllowedOrigin` deployment parameter. Responses include security headers and sanitized client errors.
- The Lambda role scopes DynamoDB item operations to this table, query access to the table and `ActiveHolds` index, stream reads to this table's stream, SNS publish to this topic, and log writes to this function's log group. The log group retains events for 14 days. The table uses on-demand billing; the template creates no VPC, NAT Gateway, or EC2 instance.
- Urgency increases to `HIGH` or `CRITICAL` publish an SNS alert. Claims of 8 or more units also publish an alert. The coordinator must subscribe an email address and confirm the subscription.
- The Lambda Function URL is configured with `AuthType: NONE`; it is publicly callable ([Lambda Function URL access control](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html)). The role switcher is a demo view and does not authenticate or authorize a person. CORS controls browser access, not API authorization. Do not put private or sensitive operational data in this public demo. Add authentication and authorization before using it as a real dispatch system.
- The browser Activity Feed shows events from the current UI session. Backend request and conflict events are structured in CloudWatch Logs; the activity feed does not query CloudWatch.
- The Lambda runtime and esbuild target use Node.js 24 LTS. The project originally specified Node.js 20, which AWS has deprecated; Node.js 24 is a supported Lambda runtime. See the [AWS Lambda runtime support policy](https://docs.aws.amazon.com/lambda/latest/dg/runtime-support-policy.html) and [Node.js release schedule](https://nodejs.org/en/about/previous-releases).

## Cost expectations

The template avoids VPC, NAT Gateway, and EC2 charges, but the AWS deployment is not guaranteed to cost $0. DynamoDB is on-demand, and Lambda, SNS, CloudWatch, Amplify, and deployment artifacts have account-specific allowances and usage pricing. The public Function URL can receive requests from outside the app and consume usage. Check your account's current [AWS Free Tier terms](https://aws.amazon.com/free/free-tier-faqs/) and [Amplify plan limits and pricing](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html), and monitor Billing and Cost Management. If you need a guaranteed $0 AWS bill, do not deploy the stack.

After the demo, if you no longer need the data or service, `sam delete --stack-name blanketrun-live --region ap-south-1` removes the stack, including its DynamoDB table and data. Remove the Amplify app separately in its console. See the [SAM delete command](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-delete.html).

## Local setup

Run these commands from the repository root in PowerShell. Node.js, npm, AWS CLI, and AWS SAM CLI must be installed. Use an AWS profile with permission to access the development stack.

Install dependencies and build both applications:

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
npm.cmd --prefix backend ci
npm.cmd --prefix backend run typecheck
npm.cmd --prefix backend run build
sam validate --lint --template-file infra/template.yaml
sam build --template-file infra/template.yaml --build-dir .aws-sam/build
```

To run the frontend, copy `frontend/.env.example` to `frontend/.env.local`, set `VITE_API_URL` to the deployed stack's `ApiUrl` output, then start Vite:

```powershell
Copy-Item frontend/.env.example frontend/.env.local
# Edit frontend/.env.local and set VITE_API_URL to the deployed ApiUrl.
npm.cmd --prefix frontend run dev -- --host 127.0.0.1
```

With `VITE_API_URL` empty, the UI intentionally reports that the API is not configured. It does not show sample stock as if it were live.

To seed a development table, copy the root `.env.example` to `.env`. Set `TABLE_NAME` to the `DispatchTableName` output and `AWS_REGION` to the stack's region. Set `AWS_PROFILE` in the PowerShell session or use your configured AWS credential provider. Seeding writes the five demonstration bundles and four shelters and resets those seed records, so use a disposable development stack.

```powershell
Copy-Item .env.example .env
# Edit .env with TABLE_NAME and AWS_REGION.
npm.cmd --prefix backend run seed
```

For the API concurrency check, set `API_URL` to the deployed `ApiUrl` and `CONCURRENCY_BUNDLE_ID` to an open development bundle in `.env`, then run:

```powershell
npm.cmd --prefix backend run test:concurrency
```

The script prints `concurrency_check_passed` only when the two simultaneous requests return one `200` and one `409`, and the conflict includes fresh stock and no more than two alternatives.

## AWS deployment

### 1. Publish the frontend with Amplify Hosting

Connect this Git repository and select the frontend branch in the [AWS Amplify console](https://console.aws.amazon.com/amplify/). The root `amplify.yml` configures the monorepo app root as `frontend`, runs `npm ci` and `npm run build`, and publishes `frontend/dist`. Confirm the Amplify monorepo app root is `frontend` (`AMPLIFY_MONOREPO_APP_ROOT=frontend`). The checked-in build configuration follows the [Amplify monorepo guide](https://docs.aws.amazon.com/amplify/latest/userguide/monorepo-configuration.html).

The first frontend build can run with `VITE_API_URL` blank. After Amplify gives the branch a hosted URL, copy its **origin only** (scheme and host, no path and no trailing slash); you will pass that origin as `AllowedOrigin` when deploying the API.

### 2. Deploy the API and data stack with SAM

Authenticate with AWS using your normal credential provider. For AWS IAM Identity Center, for example, run `aws sso login --profile "your-profile"` and set `$env:AWS_PROFILE = "your-profile"` in this PowerShell session. Then validate and build the template, and use SAM's guided deployment:

```powershell
sam validate --lint --template-file infra/template.yaml
sam build --template-file infra/template.yaml --build-dir .aws-sam/build
$amplifyOrigin = "https://<your-branch>.<your-app-id>.amplifyapp.com"
sam deploy --guided --template-file .aws-sam/build/template.yaml --region ap-south-1 --parameter-overrides "ParameterKey=AllowedOrigin,ParameterValue=$amplifyOrigin"
```

In the guided prompts, use a stack name such as `blanketrun-live`, choose your AWS region (the seed example defaults to `ap-south-1`), and acknowledge `CAPABILITY_IAM`. Keep the `AllowedOrigin` value to the exact Amplify origin. SAM saves the guided settings in `samconfig.toml`, which is ignored by Git. AWS documents the [SAM build and guided deploy workflow](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-deploy.html).

List the stack outputs and note `ApiUrl`, `DispatchTableName`, and `CoordinatorAlertsTopicArn`:

```powershell
aws cloudformation describe-stacks --stack-name blanketrun-live --region ap-south-1 --query "Stacks[0].Outputs[].[OutputKey,OutputValue]" --output table
```

### 3. Connect Amplify to the API

In the Amplify app's Hosting environment variables, set `VITE_API_URL` to the full `ApiUrl` output, save, and redeploy the branch. Vite embeds this value during the build. See [Amplify environment variables](https://docs.aws.amazon.com/amplify/latest/userguide/setting-env-vars.html).

If the Amplify origin or custom domain changes, redeploy the SAM stack with the new exact `AllowedOrigin`, then rebuild the Amplify branch. A wildcard origin is not accepted by the template.

### 4. Seed data and subscribe coordinator alerts

Copy and edit `.env` as described above, using the deployed `DispatchTableName`. Then seed only the development/demo table:

```powershell
npm.cmd --prefix backend run seed
```

Create an SNS email subscription for a coordinator, replacing the placeholder values with the stack output and actual recipient address:

```powershell
aws sns subscribe --topic-arn "<CoordinatorAlertsTopicArn>" --protocol email --notification-endpoint "coordinator@example.org" --region ap-south-1
```

The recipient must open the SNS email and confirm the subscription before messages will arrive.

## Deployed verification

Set `$apiUrl` to the stack's `ApiUrl` output and check that the board returns bundles and shelters:

```powershell
$apiUrl = "<ApiUrl-output>"
Invoke-RestMethod -Uri "$apiUrl/board" -Method Get
```

To verify the race behavior, set `API_URL` and `CONCURRENCY_BUNDLE_ID` in the root `.env`, then run `npm.cmd --prefix backend run test:concurrency`. Inspect the function's CloudWatch log group (`/aws/lambda/blanketrun-live-dispatch-api`) for structured request and conflict events and the `BlanketRunLive` namespace for the `DoubleClaimPrevented` metric. For email verification, confirm the SNS subscription first, then raise a shelter urgency or claim at least 8 units in the demo stack.

## 2:45 YouTube demo checklist

Keep the screen recording to **2 minutes 45 seconds (165 seconds)**. Have the deployed API, demo data, browser, CloudWatch log group or metric view, and confirmed SNS email ready before recording.

| Time | Show and say | Judging criteria covered |
|---|---|---|
| 0:00–0:15 | State the Blanket Run problem: volunteers need accurate winter stock when claims collide and shelter needs change during a route. | Problem fit and social impact |
| 0:15–0:33 | Show the architecture diagram: Amplify, Lambda Function URL, DynamoDB, SNS, and CloudWatch. | AWS services and architecture |
| 0:33–0:52 | Show the responsive board; switch Volunteer A/B and coordinator views; point out current bundle stock and shelter urgency. | Frontend polish, responsiveness, usability, no-login demo |
| 0:52–1:12 | Reserve a bundle normally and show the confirmation and updated available quantity. | Complete workflow and live inventory |
| 1:12–1:42 | Choose a bundle and run **Simulate simultaneous claim**. Show one successful request and one `409`, then show the fresh stock, alternatives, and `DoubleClaimPrevented` in CloudWatch. | Race proof, conflict handling, metrics and logs |
| 1:42–2:02 | Use the conflict banner's one-click alternative and show the refreshed board. | Recovery and volunteer usability |
| 2:02–2:25 | Switch to Shelter Coordinator, raise a shelter's urgency, show the mid-route banner and the confirmed SNS alert email. | Changing field needs and coordinator alerts |
| 2:25–2:38 | Summarize Zod validation, quantity and rate caps, exact-origin CORS, least-privilege IAM, and logical 30-minute hold expiry. | Security, resilience, concurrency design |
| 2:38–2:45 | Close with the expected outcome: less wasted pickup effort and more reliable delivery of winter supplies. | Impact and concise close |

## AI Tools Used

List the tools your team actually used and what each one contributed before submission:

- Tool: ____________________  Use: ______________________________________
- Tool: ____________________  Use: ______________________________________
- Tool: ____________________  Use: ______________________________________

