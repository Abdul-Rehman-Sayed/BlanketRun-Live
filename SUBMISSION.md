# BlanketRun Live · Winter Hacks 2026

**Pitch** — Give volunteers a clear next pickup, keep competing claims from double-booking stock, and flag changes at the assigned shelter while there is still time to respond.

## Problem and solution

Two volunteers can leave for the same supplies after seeing the same count. A shelter can also change its request while a volunteer is preparing to collect stock. BlanketRun Live coordinates fictional Bengaluru pickups using versioned inventory, temporary reservations and a shared shelter board.

A volunteer can inspect the reason behind a recommendation, locate the collection point and its assigned shelter, and reserve a quantity. A failed claim returns current availability. The UI offers other open pickups, labeling the category and destination. New shelter notes and changes in priority surface on the existing hold for review. A coordinator can edit the request without changing the destination of someone else's reservation.

## Innovation and technical challenges

- A visible test sends two real requests against one inventory version. AWS Lambda uses DynamoDB transactional conditions to commit the deduction and hold together. The UI displays each actual outcome.
- A five-signal local ranking engine redistributes missing weights. Volunteers can withhold GPS access and still get an explanation. Leaflet shows illustrative locations and straight-line distances.
- An indexed expiry check complements asynchronous DynamoDB TTL. Streams and a conditional marker protect against duplicate stock release.
- AWS Amplify hosts the React client. A public Lambda Function URL serves the board. SNS accepts alerts for escalations and large claims. CloudWatch logs and a custom conflict metric make backend decisions inspectable. SAM defines the backend.

## Potential impact

Relief organizers could reduce duplicate trips and make changed requirements visible earlier. The prototype uses fictional records and simulated identities. It records pickup completion only. No field outcomes or verified deliveries are claimed.

## Recording script · 2 minutes 40 seconds

| Time | Show and narrate |
|---|---|
| 0:00–0:15 | Open the board. “Two volunteers see the same winter supplies. Who should collect them, and what happens when a shelter changes its request?” Identify the simulated roles and fictional Bengaluru locations. |
| 0:15–0:35 | Choose a starting area and expand **Why this pickup?** Read the actual urgency and quantities. Explain the weighted score and how unavailable inputs drop out. |
| 0:35–0:50 | Open **Map**, select a collection point and its destination. Explain the dotted connection and straight-line distance. |
| 0:50–1:20 | Use **Test double claim** on an authorized demo board. Show the disclosure and both returned statuses. Explain the version condition and transaction. If a conflict occurs, point to remaining units and claim one alternative. |
| 1:20–1:40 | Show **My pickups**, its countdown and assigned shelter. Open the coordinator role in a second tab. Edit that shelter’s note and, if eligible, raise its urgency. |
| 1:40–2:00 | Refresh the volunteer board. Compare the old and new priority and updated note. Review the pickup and acknowledge the change. Show the unchanged destination. |
| 2:00–2:20 | Show the architecture and a redacted actual CloudWatch conflict event. Explain Lambda, DynamoDB and SNS. Show a redacted email only if received. Distinguish SNS acceptance from delivery. |
| 2:20–2:40 | Demonstrate collection confirmation on fictional stock. Explain expiry and why the workflow ends at pickup. Close with the potential to reduce duplicate volunteer journeys. |

## AI assistance disclosure draft

I used OpenAI ChatGPT and Codex to help design the AWS architecture, implement and refine the dashboard and backend, debug deployment issues, prepare mocked tests, and draft documentation. Dispatch recommendations and briefings use local rules and board data. The illustration was supplied with the project design kit.

## Final checklist

- [ ] Confirm official deadline, entry fields, required disclosures and video rules.
- [ ] Verify repository access, asset credits, AI tool list and demo URL.
- [ ] Confirm the hosted revision and backend match the recording and review AWS spending.
- [ ] Use fictional data, hide account details, and clearly label any mock footage.
- [ ] Verify actual race results, shelter change, CloudWatch evidence and any email shown.
- [ ] Upload the 2:40 recording, check playback and link permissions in a signed-out browser.
- [ ] Submit the repository, app and video links and save the submission receipt.
