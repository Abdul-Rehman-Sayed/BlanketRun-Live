import type { ActivityEvent } from "../types";

interface ActivityFeedProps {
  events: ActivityEvent[];
}

function eventLabel(event: string): string {
  if (event === "claim_reserved") return "Reservation confirmed";
  if (event === "claim_conflict") return "Claim conflict";
  if (event === "shelter_urgency_updated") return "Shelter need updated";
  return event.replaceAll("_", " ");
}

export function ActivityFeed({ events }: ActivityFeedProps) {
  return (
    <section className="panel activity-panel">
      <div className="panel-heading">
        <div>
          <h2>Activity</h2>
          <p>Latest dispatch events</p>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="activity-empty">
          <p>No dispatch events yet</p>
          <span>Claims and shelter updates from this session will appear here.</span>
        </div>
      ) : (
        <ol className="activity-list">
          {events.slice(0, 8).map((event) => {
            const responseCode = event.detail.includes("HTTP ") ? null : event.event === "claim_reserved"
              ? "200 OK"
              : event.event === "claim_conflict"
                ? "409 Conflict"
                : null;
            return (
              <li key={event.id} className="activity-item">
                <div className="activity-item-heading">
                  <p>{eventLabel(event.event)}</p>
                  {responseCode && <span className={`activity-code ${event.event === "claim_reserved" ? "status-success" : "status-conflict"}`}>{responseCode}</span>}
                </div>
                <p className="activity-detail">{event.detail}</p>
                <time className="activity-time tabular-nums">{event.time}</time>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
