import { Activity, ArrowDownRight, ArrowUpRight, Check, CircleAlert, Radio } from "lucide-react";
import type { ActivityEvent } from "../types";

interface ActivityFeedProps {
  events: ActivityEvent[];
  connected: boolean;
}

const toneClass = {
  green: "bg-[#70bd8b]/10 text-[#8fcea5]",
  amber: "bg-[#dfaa63]/10 text-[#e6ba7d]",
  red: "bg-[#e18468]/10 text-[#eb9a80]",
  slate: "bg-white/[0.06] text-[#a8b1aa]"
};

function EventIcon({ tone }: { tone: ActivityEvent["tone"] }) {
  if (tone === "green") return <Check size={14} />;
  if (tone === "amber") return <ArrowDownRight size={14} />;
  if (tone === "red") return <CircleAlert size={14} />;
  return <ArrowUpRight size={14} />;
}

export function ActivityFeed({ events, connected }: ActivityFeedProps) {
  return (
    <section className="overflow-hidden rounded-[22px] border border-white/[0.075] bg-[#121a1b]">
      <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-xl bg-white/[0.055] text-[#c4cac1]"><Activity size={16} /></div>
          <div>
            <h2 className="text-sm font-semibold text-[#eeece4]">Activity feed</h2>
            <p className="mt-0.5 text-[10px] text-[#77827b]">API-backed session activity</p>
          </div>
        </div>
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8d9b91]">
          <Radio size={12} className={connected ? "text-[#78bf90]" : "text-[#768079]"} />{connected ? "Live" : "Waiting"}
        </span>
      </div>

      {events.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <div className="mx-auto grid size-11 place-items-center rounded-2xl border border-white/[0.06] bg-white/[0.025] text-[#7e8c82]"><Activity size={18} /></div>
          <p className="mt-3 text-xs font-medium text-[#c3c9c1]">No dispatch events yet</p>
          <p className="mx-auto mt-1.5 max-w-[220px] text-[11px] leading-5 text-[#78847d]">Claims and shelter updates from this session will appear here.</p>
        </div>
      ) : (
        <ol className="divide-y divide-white/[0.045]">
          {events.slice(0, 8).map((event) => (
            <li key={event.id} className="flex gap-3 px-5 py-3.5">
              <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg ${toneClass[event.tone]}`}><EventIcon tone={event.tone} /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-[11px] font-semibold text-[#dfe2da]">{event.event.replaceAll("_", " ")}</p>
                  <time className="shrink-0 pt-0.5 text-[9px] tabular-nums text-[#717d75]">{event.time}</time>
                </div>
                <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-[#87938a]">{event.detail}</p>
                <code className="mt-1.5 inline-block text-[9px] text-[#65736a]">event: {event.event}</code>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="border-t border-white/[0.06] px-5 py-3 text-[10px] text-[#647168]">Backend writes matching structured events to CloudWatch.</div>
    </section>
  );
}
