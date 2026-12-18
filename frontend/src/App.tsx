import {
  AlertTriangle,
  ArrowUpRight,
  BedDouble,
  Boxes,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  CloudSun,
  HeartHandshake,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Users,
  X
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityFeed } from "./components/ActivityFeed";
import { BundleCard } from "./components/BundleCard";
import { ClaimDialog, UrgencyDialog } from "./components/Dialogs";
import { api, apiConfigured, ApiError, conflictFrom } from "./lib/api";
import type { ActivityEvent, BoardResponse, Bundle, ConflictResponse, Role, Shelter, Urgency } from "./types";

const roles: { id: Role; label: string; short: string; icon: typeof Users }[] = [
  { id: "volunteer-a", label: "Volunteer A", short: "A", icon: HeartHandshake },
  { id: "volunteer-b", label: "Volunteer B", short: "B", icon: HeartHandshake },
  { id: "coordinator", label: "Shelter Coordinator", short: "SC", icon: Users }
];

const filters = [
  { id: "ALL", label: "All bundles" },
  { id: "BLANKETS", label: "Blankets" },
  { id: "WINTER_KITS", label: "Winter kits" },
  { id: "THERMAL_WEAR", label: "Thermal wear" },
  { id: "QUILTS", label: "Quilts" },
  { id: "SLEEPING_MATS", label: "Sleep mats" }
];

const volunteerNames: Record<Role, string> = {
  "volunteer-a": "Volunteer A",
  "volunteer-b": "Volunteer B",
  coordinator: "Coordinator"
};

const urgencyOrder: Record<Urgency, number> = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };

function nowLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(date);
}

function useToast() {
  const [toast, setToast] = useState<{ message: string; tone: "success" | "warning" | "error" } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);
  return { toast, setToast };
}

function SkeletonGrid() {
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-label="Loading pickup bundles" role="status">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="animate-pulse rounded-[22px] border border-white/[0.06] bg-[#121a1b] p-5">
          <div className="flex gap-3"><div className="size-11 rounded-2xl bg-white/[0.06]" /><div className="flex-1 pt-1"><div className="h-2 w-20 rounded bg-white/[0.07]" /><div className="mt-3 h-3 w-40 rounded bg-white/[0.08]" /></div></div>
          <div className="mt-6 h-2 w-4/5 rounded bg-white/[0.05]" />
          <div className="mt-5 h-12 rounded-xl bg-white/[0.045]" />
          <div className="mt-5 h-10 rounded-xl bg-white/[0.04]" />
        </div>
      ))}
    </div>
  );
}

function StatTile({ label, value, note, icon: Icon, accent = "amber" }: {
  label: string;
  value: string | number;
  note: string;
  icon: typeof Boxes;
  accent?: "amber" | "green" | "red";
}) {
  const colors = {
    amber: "border-[#dc986a]/15 bg-[#dc986a]/[0.08] text-[#e5a677]",
    green: "border-[#70bd8b]/15 bg-[#70bd8b]/[0.08] text-[#83c79c]",
    red: "border-[#e18468]/15 bg-[#e18468]/[0.08] text-[#e99579]"
  };
  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-[#121a1b]/80 px-4 py-3.5">
      <div className={`grid size-10 shrink-0 place-items-center rounded-xl border ${colors[accent]}`}><Icon size={18} /></div>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#849088]">{label}</p>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-xl font-semibold tracking-[-0.04em] text-[#f1eee6]">{value}</span>
          <span className="truncate text-[10px] text-[#77837b]">{note}</span>
        </div>
      </div>
    </div>
  );
}

function UrgencyPill({ urgency }: { urgency: Urgency }) {
  const className = urgency === "CRITICAL"
    ? "border-[#e98868]/20 bg-[#e98868]/10 text-[#ef9a7b]"
    : urgency === "HIGH"
      ? "border-[#dfad6c]/20 bg-[#dfad6c]/10 text-[#e6bd80]"
      : "border-[#70bd8b]/15 bg-[#70bd8b]/[0.07] text-[#8bc79d]";
  return <span className={`rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.16em] ${className}`}>{urgency}</span>;
}

function ShelterCard({ shelter, onUpdate }: { shelter: Shelter; onUpdate: (shelter: Shelter) => void }) {
  const fill = shelter.capacity > 0 ? Math.min(100, (shelter.peoplePresent / shelter.capacity) * 100) : 0;
  return (
    <article className="rounded-[20px] border border-white/[0.075] bg-[#121a1b] p-4.5 transition hover:border-white/[0.13]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/[0.07] bg-white/[0.035] text-[#b4c0b6]"><BedDouble size={18} /></div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[#eceae2]">{shelter.name}</h3>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-[#7f8c83]"><MapPin size={12} />{shelter.area}</p>
          </div>
        </div>
        <UrgencyPill urgency={shelter.urgency} />
      </div>
      <p className="mt-4 min-h-10 text-xs leading-5 text-[#a6afa7]">{shelter.urgencyNote}</p>
      <div className="mt-3 flex items-center justify-between text-[10px] text-[#839087]">
        <span>{shelter.peoplePresent} of {shelter.capacity} people tonight</span>
        <span>{Math.round(fill)}% capacity</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.07]"><div className={`h-full rounded-full ${fill > 85 ? "bg-[#df8869]" : "bg-[#6eb58a]"}`} style={{ width: `${fill}%` }} /></div>
      <button type="button" onClick={() => onUpdate(shelter)} className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#dfa071] transition hover:text-[#f1b382]">
        Update need <ArrowUpRight size={13} />
      </button>
    </article>
  );
}

function App() {
  const [role, setRole] = useState<Role>("volunteer-a");
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [claimBundle, setClaimBundle] = useState<Bundle | null>(null);
  const [claimBusy, setClaimBusy] = useState(false);
  const [fallbackBusy, setFallbackBusy] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictResponse | null>(null);
  const [urgencyTarget, setUrgencyTarget] = useState<Shelter | null>(null);
  const [urgencyBusy, setUrgencyBusy] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [raceResult, setRaceResult] = useState<{ winner: string; conflict: string } | null>(null);
  const [urgentBanner, setUrgentBanner] = useState<{ title: string; detail: string } | null>(null);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const { toast, setToast } = useToast();

  const refreshBoard = useCallback(async (silent = false) => {
    if (!apiConfigured) {
      setLoading(false);
      setConnected(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const result = await api.getBoard();
      setBoard(result);
      setConnected(true);
      setNetworkError(null);
      setSyncedAt(new Date());
    } catch (error) {
      setConnected(false);
      setNetworkError(error instanceof Error ? error.message : "Could not load the dispatch board.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBoard();
    if (!apiConfigured) return;
    const timer = window.setInterval(() => void refreshBoard(true), 15_000);
    return () => window.clearInterval(timer);
  }, [refreshBoard]);

  const addEvent = useCallback((event: string, detail: string, tone: ActivityEvent["tone"]) => {
    const next: ActivityEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      event,
      detail,
      time: nowLabel(new Date()),
      tone
    };
    setEvents((current) => [next, ...current].slice(0, 12));
  }, []);

  const bundles = board?.bundles ?? [];
  const shelters = board?.shelters ?? [];
  const activeVolunteerId = role === "volunteer-b" ? "volunteer-b" : "volunteer-a";
  const volunteerName = volunteerNames[role];
  const unitsAvailable = bundles.reduce((total, bundle) => total + Math.max(0, bundle.availableQty), 0);
  const openBundles = bundles.filter((bundle) => bundle.status === "OPEN" && bundle.availableQty > 0);
  const urgentShelters = shelters.filter((shelter) => shelter.urgency === "CRITICAL");
  const criticalShelter = urgentShelters[0];
  const isCoordinator = role === "coordinator";

  const visibleBundles = useMemo(() => bundles.filter((bundle) => {
    const matchesFilter = filter === "ALL" || bundle.category === filter;
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [bundle.name, bundle.category, bundle.pickupLocation.area, bundle.pickupLocation.landmark]
      .some((value) => value.toLowerCase().includes(query));
    return matchesFilter && matchesSearch;
  }), [bundles, filter, search]);

  const showToast = (message: string, tone: "success" | "warning" | "error" = "success") => setToast({ message, tone });

  async function submitClaim(bundle: Bundle, quantity: number, volunteerId = activeVolunteerId): Promise<boolean> {
    try {
      const result = await api.createClaim({ bundleId: bundle.id, volunteerId, quantity, expectedVersion: bundle.version });
      setConflict(null);
      setRaceResult(null);
      addEvent("claim_reserved", `${quantity} ${bundle.unit} reserved at ${bundle.pickupLocation.area}.${result.alertPublished ? " Large-claim SNS alert published." : ""}`, result.alertPublished ? "amber" : "green");
      showToast(`${bundle.name} reserved for 30 minutes.`, "success");
      setClaimBundle(null);
      await refreshBoard(true);
      return true;
    } catch (error) {
      const latestConflict = conflictFrom(error);
      if (latestConflict) {
        setConflict(latestConflict);
        addEvent("claim_conflict", `${latestConflict.remainingQty} ${bundle.unit} remain. ${latestConflict.alternatives.length} alternatives available.`, "amber");
        showToast("Stock changed while you were claiming. Choose an alternative below.", "warning");
        await refreshBoard(true);
      } else {
        showToast(error instanceof Error ? error.message : "The reservation could not be completed.", "error");
      }
      return false;
    }
  }

  async function runSimultaneousClaim() {
    const candidate = openBundles[0];
    if (!candidate) {
      showToast("There are no open bundles to use for the race demo.", "warning");
      return;
    }
    setSimulating(true);
    setRaceResult(null);
    setConflict(null);
    const claimFor = (volunteerId: string) => api.createClaim({
      bundleId: candidate.id,
      volunteerId,
      quantity: 1,
      expectedVersion: candidate.version
    });
    const [first, second] = await Promise.allSettled([claimFor("volunteer-a"), claimFor("volunteer-b")]);
    const winner = first.status === "fulfilled" ? first : second.status === "fulfilled" ? second : null;
    const losing = first.status === "rejected" ? first.reason : second.status === "rejected" ? second.reason : null;
    const collision = conflictFrom(losing);
    if (winner && collision) {
      const winnerVolunteer = first.status === "fulfilled" ? "Volunteer A" : "Volunteer B";
      const loserVolunteer = first.status === "rejected" ? "Volunteer A" : "Volunteer B";
      setRaceResult({ winner: winnerVolunteer, conflict: loserVolunteer });
      setConflict(collision);
      addEvent("claim_reserved", `${winnerVolunteer} reserved one ${candidate.unit} from ${candidate.name}.`, "green");
      addEvent("claim_conflict", `${loserVolunteer} received 409; ${collision.remainingQty} units remain.`, "amber");
      showToast("Race resolved: one reservation won, one received 409.", "success");
      await refreshBoard(true);
    } else {
      const error = losing instanceof Error ? losing.message : "The simultaneous claim demo did not produce one 200 and one 409.";
      showToast(error, "error");
      await refreshBoard(true);
    }
    setSimulating(false);
  }

  async function saveUrgency(urgency: Urgency, note: string) {
    if (!urgencyTarget) return;
    setUrgencyBusy(true);
    const target = urgencyTarget;
    try {
      const result = await api.updateUrgency(target.id, { urgency, note, expectedVersion: target.version });
      addEvent("shelter_urgency_updated", `${target.name} moved to ${urgency}.${result.alertPublished ? " SNS coordinator alert published." : ""}`, urgency === "CRITICAL" ? "red" : "amber");
      const escalated = urgencyOrder[urgency] > urgencyOrder[target.urgency] && urgencyOrder[urgency] >= urgencyOrder.HIGH;
      if (escalated) {
        setUrgentBanner({ title: `${target.name} needs changed mid-route`, detail: `${urgency}: ${note}` });
        showToast(result.alertPublished ? "Urgency updated and coordinator alert sent." : "Urgency updated; coordinator alert could not be confirmed.", result.alertPublished ? "success" : "warning");
      } else {
        showToast("Shelter need updated.", "success");
      }
      setUrgencyTarget(null);
      await refreshBoard(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        showToast("Shelter need changed in another update. Refreshing the board.", "warning");
        await refreshBoard(true);
      } else {
        showToast(error instanceof Error ? error.message : "The shelter update could not be saved.", "error");
      }
    } finally {
      setUrgencyBusy(false);
    }
  }

  const fallbackClaim = async (bundle: Bundle) => {
    setFallbackBusy(bundle.id);
    await submitClaim(bundle, 1);
    setFallbackBusy(null);
  };

  return (
    <div className="min-h-screen bg-[#0b1112] text-[#eeeae1]">
      <div className="pointer-events-none fixed inset-0 -z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-64 left-1/3 h-[580px] w-[580px] rounded-full bg-[#cb7640]/[0.055] blur-[130px]" />
        <div className="absolute right-[-180px] top-[700px] h-[420px] w-[420px] rounded-full bg-[#458963]/[0.035] blur-[120px]" />
      </div>

      <header className="relative z-20 border-b border-white/[0.065] bg-[#0b1112]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-9">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-[14px] bg-[#e49a68] text-[#211912] shadow-[0_6px_20px_rgba(207,131,82,0.2)]"><Snowflake size={21} strokeWidth={2.2} /></div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-[15px] font-bold tracking-[-0.035em] text-[#f1eee6]">BlanketRun</span>
                <span className="text-[10px] font-bold uppercase tracking-[0.17em] text-[#df9a68]">Live</span>
              </div>
              <p className="mt-0.5 text-[10px] tracking-[0.06em] text-[#758178]">WINTER RELIEF DISPATCH · BENGALURU</p>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-end gap-3 sm:gap-5">
            <div className="hidden items-center gap-2 text-[11px] text-[#87938a] md:flex">
              <span className={`size-1.5 rounded-full ${connected ? "bg-[#79c395] shadow-[0_0_10px_rgba(121,195,149,.65)]" : "bg-[#818981]"}`} />
              <span>{connected ? "Dispatch API connected" : apiConfigured ? "Connecting to dispatch API" : "API not configured"}</span>
            </div>
            <div className="hidden h-7 w-px bg-white/[0.09] sm:block" />
            <div className="flex items-center gap-1 rounded-[14px] border border-white/[0.07] bg-white/[0.025] p-1" aria-label="Switch role">
              {roles.map(({ id, label, short, icon: Icon }) => (
                <button key={id} type="button" onClick={() => setRole(id)} aria-label={label} aria-pressed={role === id} className={`flex h-9 items-center gap-2 rounded-[10px] px-2.5 text-[11px] font-semibold transition sm:px-3 ${role === id ? "bg-[#202a2a] text-[#f3eee4] shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]" : "text-[#86928a] hover:bg-white/[0.035] hover:text-[#cfd4cc]"}`}>
                  <Icon size={14} className={role === id ? "text-[#dfa071]" : ""} />
                  <span className="hidden sm:inline">{label}</span>
                  <span className="sm:hidden">{short}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1440px] px-4 pb-14 pt-8 sm:px-6 lg:px-9 lg:pt-10">
        <section className="mb-7 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-[760px]">
            <div className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-[#a67d60]">
              <CloudSun size={14} />
              <span>{new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "short" }).format(new Date())} · Bengaluru · Winter response</span>
            </div>
            <h1 className="max-w-[730px] text-[clamp(34px,5vw,62px)] font-semibold leading-[1.01] tracking-[-0.065em] text-[#f2efe7]">
              A warmer route <span className="text-[#e4a070]">home.</span>
            </h1>
            <p className="mt-4 max-w-[620px] text-sm leading-6 text-[#9aa69d] sm:text-[15px]">
              Keep every blanket accounted for. See live pickup stock, reserve with confidence, and reroute help when a shelter’s needs shift.
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center lg:justify-end">
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.075] bg-white/[0.025] px-3.5 py-2.5 text-[11px] text-[#9ca79f]">
              <Clock3 size={14} className="text-[#d79a6c]" />
              <span>{syncedAt ? `Updated ${nowLabel(syncedAt)}` : "Waiting for board"}</span>
              <button type="button" onClick={() => void refreshBoard()} aria-label="Refresh board" className="ml-1 grid size-6 place-items-center rounded-md text-[#89958c] transition hover:bg-white/[0.07] hover:text-white"><RefreshCw size={12} /></button>
            </div>
            <button type="button" onClick={() => void runSimultaneousClaim()} disabled={!connected || simulating || openBundles.length === 0} className="inline-flex items-center justify-center gap-2.5 rounded-xl border border-[#e49a68]/30 bg-[#e49a68]/[0.09] px-4 py-3 text-xs font-bold text-[#f0b184] transition hover:border-[#e49a68]/55 hover:bg-[#e49a68]/[0.14] disabled:cursor-not-allowed disabled:opacity-40">
              {simulating ? <RefreshCw size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {simulating ? "Two claims in flight…" : "Simulate simultaneous claim"}
            </button>
          </div>
        </section>

        {(!apiConfigured || networkError) && (
          <div className={`mb-6 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${apiConfigured ? "border-[#e1aa68]/20 bg-[#e1aa68]/[0.07]" : "border-white/[0.08] bg-white/[0.025]"}`} role="status">
            <div className="flex items-start gap-3">
              <div className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl ${apiConfigured ? "bg-[#e1aa68]/10 text-[#e8b777]" : "bg-white/[0.055] text-[#a0aaa2]"}`}>
                {apiConfigured ? <AlertTriangle size={16} /> : <CircleHelp size={16} />}
              </div>
              <div>
                <p className="text-sm font-semibold text-[#e9e6dd]">{apiConfigured ? "Dispatch API is unreachable" : "Connect the live dispatch board"}</p>
                <p className="mt-1 max-w-[760px] text-xs leading-5 text-[#9aa39b]">{apiConfigured ? networkError : "Set VITE_API_URL in frontend/.env.local to the ApiUrl output from the SAM stack. Board inventory is never replaced with mock data."}</p>
              </div>
            </div>
            {apiConfigured && <button type="button" onClick={() => void refreshBoard()} className="self-start rounded-lg border border-white/10 px-3 py-2 text-[11px] font-semibold text-[#d6dbd2] hover:bg-white/[0.05] sm:self-auto">Retry connection</button>}
          </div>
        )}

        {criticalShelter && !urgentBanner && (
          <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-[#e17e61]/20 bg-gradient-to-r from-[#9d4d3d]/[0.18] to-[#c3824f]/[0.06] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-start gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#e17e61]/10 text-[#ec9576]"><AlertTriangle size={16} /></div>
              <div>
                <p className="text-xs font-bold text-[#f0b199]">Critical need · {criticalShelter.name}</p>
                <p className="mt-1 text-[11px] leading-5 text-[#bd9e91]">{criticalShelter.urgencyNote}</p>
              </div>
            </div>
            <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-[#d88c70]"><span className="size-1.5 animate-pulse rounded-full bg-[#e88769]" />Needs attention</span>
          </div>
        )}

        {urgentBanner && (
          <div className="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-[#e17e61]/25 bg-gradient-to-r from-[#9d4d3d]/[0.2] to-[#c3824f]/[0.07] px-4 py-3.5 sm:px-5">
            <div className="flex gap-3">
              <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-[#e17e61]/10 text-[#ec9576]"><AlertTriangle size={16} /></div>
              <div><p className="text-xs font-bold text-[#f0b199]">Mid-route priority change · {urgentBanner.title}</p><p className="mt-1 text-[11px] leading-5 text-[#bd9e91]">{urgentBanner.detail}</p></div>
            </div>
            <button type="button" onClick={() => setUrgentBanner(null)} aria-label="Dismiss alert" className="grid size-7 shrink-0 place-items-center rounded-lg text-[#c4907d] hover:bg-white/[0.06]"><X size={15} /></button>
          </div>
        )}

        <section className="mb-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Dispatch summary">
          <StatTile label="Open pickup bundles" value={loading && !board ? "—" : openBundles.length} note="ready to claim" icon={Boxes} />
          <StatTile label="Units available" value={loading && !board ? "—" : unitsAvailable} note="across Bengaluru" icon={Snowflake} accent="green" />
          <StatTile label="Urgent shelters" value={loading && !board ? "—" : shelters.filter((shelter) => shelter.urgency !== "NORMAL").length} note="need a response" icon={AlertTriangle} accent="red" />
          <StatTile label="Role in view" value={isCoordinator ? "Shelter" : `Volunteer ${role === "volunteer-b" ? "B" : "A"}`} note={isCoordinator ? "coordinator" : "dispatch mode"} icon={Users} />
        </section>

        {raceResult && (
          <section className="mb-6 rounded-2xl border border-[#6eb68a]/20 bg-[#4d8b65]/[0.09] p-4 sm:p-5" aria-live="polite">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#6eb68a]/10 text-[#8ac69d]"><ShieldCheck size={18} /></div>
                <div><p className="text-sm font-semibold text-[#d8e8d9]">Race resolved safely</p><p className="mt-1 text-xs leading-5 text-[#9cb6a2]">{raceResult.winner} received <span className="font-bold text-[#a9dbb4]">200 OK</span>. {raceResult.conflict} received <span className="font-bold text-[#edbd84]">409 Conflict</span> with fresh stock and alternatives.</p></div>
              </div>
              <button type="button" onClick={() => setRaceResult(null)} className="self-start rounded-lg border border-white/10 px-3 py-2 text-[10px] font-semibold text-[#b9c9bb] hover:bg-white/[0.04]">Dismiss demo result</button>
            </div>
          </section>
        )}

        {conflict && (
          <section className="mb-6 overflow-hidden rounded-2xl border border-[#e3ad6a]/25 bg-[#bb8143]/[0.07]" aria-live="polite">
            <div className="flex items-start justify-between gap-4 border-b border-[#e3ad6a]/10 px-4 py-4 sm:px-5">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-[#e3ad6a]/10 text-[#e8ba7a]"><AlertTriangle size={16} /></div>
                <div><p className="text-sm font-semibold text-[#ead6b8]">Stock moved before your claim landed</p><p className="mt-1 text-xs leading-5 text-[#b6a38b]">{conflict.message} <span className="font-semibold text-[#e7c492]">{conflict.remainingQty} units remain.</span></p></div>
              </div>
              <button type="button" onClick={() => setConflict(null)} aria-label="Dismiss conflict" className="grid size-7 shrink-0 place-items-center rounded-lg text-[#b29d83] hover:bg-white/[0.06]"><X size={15} /></button>
            </div>
            {conflict.alternatives.length > 0 ? (
              <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
                <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#a9977e]">Open alternatives nearby</p><p className="mt-1 text-[10px] text-[#887e6f]">Freshly queried from the pickup board</p></div>
                {conflict.alternatives.map((alternative) => (
                  <div key={alternative.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-black/15 px-3 py-2.5 sm:min-w-[230px]">
                    <div className="min-w-0"><p className="truncate text-xs font-semibold text-[#e7e1d5]">{alternative.name}</p><p className="mt-1 text-[10px] text-[#9a907e]">{alternative.availableQty} {alternative.unit} · {alternative.pickupLocation.area}</p></div>
                    <button type="button" onClick={() => void fallbackClaim(alternative)} disabled={fallbackBusy !== null} className="shrink-0 rounded-lg bg-[#e4a16d] px-3 py-2 text-[10px] font-bold text-[#221a14] transition hover:bg-[#f1b27d] disabled:opacity-50">{fallbackBusy === alternative.id ? "Claiming…" : "Claim 1"}</button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-5 py-4 text-xs text-[#b6a38b]">No other open bundle is available right now. Refresh the board shortly.</p>
            )}
          </section>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#9a826e]"><span className="size-1.5 rounded-full bg-[#df9868]" />{isCoordinator ? "Shelter operations" : "Volunteer dispatch"}</div>
                <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.04em] text-[#efede5]">{isCoordinator ? "Shelter needs" : "Ready for pickup"}</h2>
                <p className="mt-1 text-xs text-[#808d84]">{isCoordinator ? "Adjust priority as conditions change on the ground." : "Every unit updates the moment a claim is confirmed."}</p>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-[#121a1b] px-3 py-2.5 text-[10px] text-[#86928a]">
                <span className={`size-1.5 rounded-full ${connected ? "bg-[#72bd8e]" : "bg-[#78837c]"}`} />
                {connected ? "Live inventory" : "Waiting for connection"}
                <ChevronDown size={13} className="ml-1 text-[#69766e]" />
              </div>
            </div>

            {isCoordinator ? (
              <div className="space-y-5">
                {loading && !board ? <div className="grid gap-3 md:grid-cols-2"><div className="skeleton-card" /><div className="skeleton-card" /></div> : shelters.length > 0 ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    {[...shelters].sort((a, b) => urgencyOrder[a.urgency] - urgencyOrder[b.urgency]).map((shelter) => <ShelterCard key={shelter.id} shelter={shelter} onUpdate={setUrgencyTarget} />)}
                  </div>
                ) : (
                  <div className="empty-card"><BedDouble size={22} /><p>No shelter records are on the board yet.</p><span>Load the seed data to bring the coordinator view online.</span></div>
                )}
                <div className="rounded-[22px] border border-white/[0.065] bg-[#101718] p-4 sm:p-5">
                  <div className="mb-4 flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-[#e7e7df]">Open pickup stock</h3><p className="mt-1 text-[11px] text-[#7c8980]">A quick view of bundles ready for reassignment</p></div><span className="rounded-full border border-white/[0.07] px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-[#8f9b92]">{openBundles.length} open</span></div>
                  <div className="divide-y divide-white/[0.05]">
                    {openBundles.slice(0, 4).map((bundle) => <div key={bundle.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"><div className="min-w-0"><p className="truncate text-xs font-medium text-[#d8dcd4]">{bundle.name}</p><p className="mt-1 text-[10px] text-[#78857c]">{bundle.pickupLocation.area} · {bundle.destinationShelterId.replaceAll("shelter-", "")}</p></div><span className="shrink-0 text-xs font-semibold text-[#e3ae7c]">{bundle.availableQty} {bundle.unit}</span></div>)}
                    {openBundles.length === 0 && <p className="py-2 text-xs text-[#7f8c83]">No pickup bundles are open right now.</p>}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="scrollbar-none flex gap-1 overflow-x-auto rounded-xl border border-white/[0.06] bg-[#111819] p-1">
                    {filters.map((item) => <button key={item.id} type="button" onClick={() => setFilter(item.id)} aria-pressed={filter === item.id} className={`shrink-0 rounded-[9px] px-3 py-2 text-[10px] font-semibold transition ${filter === item.id ? "bg-[#26302f] text-[#eee9de] shadow-[inset_0_0_0_1px_rgba(255,255,255,.055)]" : "text-[#839087] hover:text-[#cbd0c8]"}`}>{item.label}</button>)}
                  </div>
                  <label className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#111819] px-3 py-2.5 text-[#77847b] focus-within:border-[#dc986a]/35">
                    <Search size={14} />
                    <input value={search} onChange={(event) => setSearch(event.target.value)} className="w-full bg-transparent text-xs text-[#d7dbd3] outline-none placeholder:text-[#69766e] lg:w-36" placeholder="Search pickup area" aria-label="Search pickup area" />
                  </label>
                </div>

                {loading && !board ? <SkeletonGrid /> : visibleBundles.length > 0 ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {visibleBundles.map((bundle) => <BundleCard key={bundle.id} bundle={bundle} shelter={shelters.find((shelter) => shelter.id === bundle.destinationShelterId)} volunteerName={volunteerName} onReserve={setClaimBundle} />)}
                  </div>
                ) : (
                  <div className="empty-card min-h-[280px]"><Boxes size={24} /><p>{bundles.length === 0 ? "The pickup board is clear for now." : "No bundles match this view."}</p><span>{bundles.length === 0 ? "Newly packed winter supplies will appear here as soon as they are listed." : "Try another category or search term."}</span>{search && <button type="button" onClick={() => { setSearch(""); setFilter("ALL"); }} className="mt-3 text-xs font-semibold text-[#dfa071] hover:text-[#f0b184]">Clear filters</button>}</div>
                )}
              </>
            )}
          </div>

          <aside className="space-y-4 xl:sticky xl:top-24">
            <ActivityFeed events={events} connected={connected} />
            <section className="overflow-hidden rounded-[22px] border border-white/[0.075] bg-[#121a1b]">
              <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
                <div className="flex items-center gap-2.5"><div className="grid size-8 place-items-center rounded-xl bg-[#e0925f]/[0.09] text-[#d99a6d]"><AlertTriangle size={16} /></div><div><h2 className="text-sm font-semibold text-[#eeece4]">Shelter pulse</h2><p className="mt-0.5 text-[10px] text-[#77827b]">Current requests nearby</p></div></div>
                <span className="text-[10px] font-semibold text-[#859087]">{shelters.length} shelters</span>
              </div>
              <div className="divide-y divide-white/[0.045]">
                {[...shelters].sort((a, b) => urgencyOrder[a.urgency] - urgencyOrder[b.urgency]).slice(0, 4).map((shelter) => (
                  <div key={shelter.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0"><p className="truncate text-[11px] font-medium text-[#d5d9d1]">{shelter.name}</p><p className="mt-1 truncate text-[10px] text-[#7b887f]">{shelter.area} · {shelter.urgencyNote}</p></div>
                    <UrgencyPill urgency={shelter.urgency} />
                  </div>
                ))}
                {shelters.length === 0 && <p className="px-5 py-5 text-xs text-[#7b887f]">Shelter requests appear when the API is connected.</p>}
              </div>
              {isCoordinator && <div className="border-t border-white/[0.06] px-5 py-3 text-[10px] text-[#748078]">Select a shelter card to revise its urgency.</div>}
            </section>

            <section className="relative overflow-hidden rounded-[22px] border border-[#d88f5d]/15 bg-gradient-to-br from-[#8f5536]/[0.16] via-[#533b2c]/[0.08] to-[#121a1b] p-5">
              <div className="absolute -right-5 -top-8 text-[#e0a074]/[0.06]"><Snowflake size={118} strokeWidth={1} /></div>
              <div className="relative">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.17em] text-[#d09a71]"><Sparkles size={13} />Live dispatch</div>
                <p className="mt-3 max-w-[240px] text-[17px] font-semibold leading-6 tracking-[-0.025em] text-[#e9e4d9]">One careful handoff can change someone’s night.</p>
                <div className="mt-4 flex items-center gap-2 text-[10px] text-[#a38f7c]"><CheckCircle2 size={14} className="text-[#82b98f]" />Stock locks atomically at confirmation</div>
              </div>
            </section>
          </aside>
        </div>

        <footer className="mt-10 flex flex-col justify-between gap-2 border-t border-white/[0.06] pt-5 text-[10px] text-[#657168] sm:flex-row sm:items-center">
          <span>BlanketRun Live · Bengaluru winter relief dispatch</span>
          <span className="flex items-center gap-1.5"><ShieldCheck size={12} /> Inventory confirmation is race-safe</span>
        </footer>
      </main>

      {claimBundle && <ClaimDialog bundle={claimBundle} volunteerName={volunteerName} busy={claimBusy} onClose={() => setClaimBundle(null)} onSubmit={async (quantity) => { setClaimBusy(true); await submitClaim(claimBundle, quantity); setClaimBusy(false); }} />}
      {urgencyTarget && <UrgencyDialog shelter={urgencyTarget} busy={urgencyBusy} onClose={() => setUrgencyTarget(null)} onSubmit={saveUrgency} />}

      {toast && (
        <div className={`fixed bottom-5 left-1/2 z-[60] flex w-[calc(100%-32px)] max-w-[470px] -translate-x-1/2 items-center gap-3 rounded-2xl border px-4 py-3.5 shadow-[0_18px_60px_rgba(0,0,0,.45)] ${toast.tone === "success" ? "border-[#6db888]/25 bg-[#14221a]" : toast.tone === "warning" ? "border-[#e1ac67]/25 bg-[#241d15]" : "border-[#dc7e67]/25 bg-[#281a18]"}`} role="status" aria-live="polite">
          <div className={`grid size-8 shrink-0 place-items-center rounded-xl ${toast.tone === "success" ? "bg-[#6db888]/10 text-[#87c99b]" : toast.tone === "warning" ? "bg-[#e1ac67]/10 text-[#e6b978]" : "bg-[#dc7e67]/10 text-[#ed957b]"}`}>
            {toast.tone === "success" ? <Check size={16} /> : <AlertTriangle size={16} />}
          </div>
          <p className="flex-1 text-xs font-medium text-[#e0e2d9]">{toast.message}</p>
          <button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)} className="grid size-7 place-items-center rounded-lg text-[#89948c] hover:bg-white/[0.06]"><X size={15} /></button>
        </div>
      )}
    </div>
  );
}

export default App;
