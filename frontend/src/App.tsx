import {
  AlertTriangle,
  CircleHelp,
  RefreshCw,
  Search,
  X,
  Zap
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityFeed } from "./components/ActivityFeed";
import { BundleCard } from "./components/BundleCard";
import { ClaimDialog, UrgencyDialog } from "./components/Dialogs";
import { api, apiConfigured, ApiError, conflictFrom } from "./lib/api";
import type { ActivityEvent, BoardResponse, Bundle, ConflictResponse, Role, Shelter, Urgency } from "./types";

const roles: { id: Role; label: string; short: string }[] = [
  { id: "volunteer-a", label: "Volunteer A", short: "A" },
  { id: "volunteer-b", label: "Volunteer B", short: "B" },
  { id: "coordinator", label: "Shelter Coordinator", short: "SC" }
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
    <div className="bundle-grid" aria-label="Loading pickup bundles" role="status">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="skeleton-card">
          <div className="skeleton-line skeleton-title" />
          <div className="skeleton-line skeleton-copy" />
          <div className="skeleton-block" />
          <div className="skeleton-line skeleton-action" />
        </div>
      ))}
    </div>
  );
}

function StatTile({ label, value, note }: {
  label: string;
  value: string | number;
  note: string;
}) {
  return (
    <div className="stat-cell">
      <p className="stat-label">{label}</p>
      <div className="stat-value-row">
        <span className="stat-value tabular-nums">{value}</span>
        <span className="stat-note">{note}</span>
      </div>
    </div>
  );
}

function UrgencyPill({ urgency }: { urgency: Urgency }) {
  const className = urgency === "CRITICAL"
    ? "urgency-critical"
    : urgency === "HIGH"
      ? "urgency-high"
      : "urgency-normal";
  const label = urgency.charAt(0) + urgency.slice(1).toLowerCase();
  return <span className={`urgency-pill ${className}`}>{label}</span>;
}

function ShelterCard({ shelter, onUpdate }: { shelter: Shelter; onUpdate: (shelter: Shelter) => void }) {
  const fill = shelter.capacity > 0 ? Math.min(100, (shelter.peoplePresent / shelter.capacity) * 100) : 0;
  return (
    <article className="shelter-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-primary">{shelter.name}</h3>
          <p className="mt-1 text-xs text-muted">{shelter.area}</p>
        </div>
        <UrgencyPill urgency={shelter.urgency} />
      </div>
      <p className="shelter-note">{shelter.urgencyNote}</p>
      <div className="shelter-capacity-row">
        <span><span className="tabular-nums">{shelter.peoplePresent} / {shelter.capacity}</span> people tonight</span>
        <span className="tabular-nums">{Math.round(fill)}% capacity</span>
      </div>
      <div className="capacity-track"><div className={`capacity-fill ${fill > 85 ? "capacity-high" : "capacity-normal"}`} style={{ width: `${fill}%` }} /></div>
      <button type="button" onClick={() => onUpdate(shelter)} className="text-button mt-4">
        Update need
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
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-block">
            <h1 className="brand-title">BlanketRun Live</h1>
            <p className="brand-context">Winter relief dispatch</p>
          </div>

          <nav className="role-switcher" aria-label="Switch role">
            {roles.map(({ id, label, short }) => (
              <button key={id} type="button" onClick={() => setRole(id)} aria-label={label} aria-pressed={role === id} className={`role-tab ${role === id ? "role-tab-active" : ""}`}>
                <span className="role-label-full">{label}</span>
                <span className="role-label-short">{short}</span>
              </button>
            ))}
          </nav>

          <div className="topbar-actions">
            <span className="header-sync tabular-nums">{syncedAt ? `Updated ${nowLabel(syncedAt)}` : "Waiting for board"}</span>
            <button type="button" onClick={() => void refreshBoard()} aria-label="Refresh board" className="refresh-button"><RefreshCw size={15} /></button>
            <button type="button" onClick={() => void runSimultaneousClaim()} disabled={!connected || simulating || openBundles.length === 0} className="button-primary simulate-button">
              {simulating ? <RefreshCw size={15} className="animate-spin" /> : <Zap size={15} />}
              {simulating ? "Two claims in flight…" : "Simulate simultaneous claim"}
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard">

        {(!apiConfigured || networkError) && (
          <div className={`notice ${apiConfigured ? "notice-warning" : "notice-info"}`} role="status">
            <div className="notice-copy">
              {apiConfigured ? <AlertTriangle size={17} /> : <CircleHelp size={17} />}
              <div>
                <p className="notice-title">{apiConfigured ? "Dispatch API is unreachable" : "Connect the live dispatch board"}</p>
                <p className="notice-detail">{apiConfigured ? networkError : "Set VITE_API_URL in frontend/.env.local to the ApiUrl output from the SAM stack. Board inventory is never replaced with mock data."}</p>
              </div>
            </div>
            {apiConfigured && <button type="button" onClick={() => void refreshBoard()} className="button-secondary">Retry connection</button>}
          </div>
        )}

        {criticalShelter && !urgentBanner && (
          <div className="notice notice-critical">
            <div>
              <p className="notice-title">Critical need · {criticalShelter.name}</p>
              <p className="notice-detail">{criticalShelter.urgencyNote}</p>
            </div>
            <span className="urgency-pill urgency-critical">Needs attention</span>
          </div>
        )}

        {urgentBanner && (
          <div className="notice notice-critical notice-dismissible">
            <div>
              <p className="notice-title">Mid-route priority change · {urgentBanner.title}</p>
              <p className="notice-detail">{urgentBanner.detail}</p>
            </div>
            <button type="button" onClick={() => setUrgentBanner(null)} aria-label="Dismiss alert" className="dismiss-button"><X size={15} /></button>
          </div>
        )}

        <section className="stats-grid" aria-label="Dispatch summary">
          <StatTile label="Open pickup bundles" value={loading && !board ? "—" : openBundles.length} note="Ready to claim" />
          <StatTile label="Units available" value={loading && !board ? "—" : unitsAvailable} note="Across Bengaluru" />
          <StatTile label="Urgent shelters" value={loading && !board ? "—" : shelters.filter((shelter) => shelter.urgency !== "NORMAL").length} note="Need a response" />
          <StatTile label="Role in view" value={isCoordinator ? "Shelter" : `Volunteer ${role === "volunteer-b" ? "B" : "A"}`} note={isCoordinator ? "Coordinator" : "Dispatch mode"} />
        </section>

        {raceResult && (
          <section className="race-result" aria-live="polite">
            <div>
              <p className="notice-title">Race resolved safely</p>
              <p className="notice-detail">{raceResult.winner} received <span className="status-success">200 OK</span>. {raceResult.conflict} received <span className="status-conflict">409 Conflict</span> with fresh stock and alternatives.</p>
            </div>
            <button type="button" onClick={() => setRaceResult(null)} className="button-secondary">Dismiss result</button>
          </section>
        )}

        {conflict && (
          <section className="conflict-card" aria-live="polite">
            <div className="conflict-heading">
              <div>
                <p className="notice-title">Stock moved before your claim landed</p>
                <p className="notice-detail">{conflict.message} <span className="tabular-nums">{conflict.remainingQty} units remain.</span></p>
              </div>
              <button type="button" onClick={() => setConflict(null)} aria-label="Dismiss conflict" className="dismiss-button"><X size={15} /></button>
            </div>
            {conflict.alternatives.length > 0 ? (
              <div className="alternative-list">
                <div className="alternative-heading"><p>Open alternatives nearby</p><span>Freshly queried from the pickup board</span></div>
                {conflict.alternatives.map((alternative) => (
                  <div key={alternative.id} className="alternative-item">
                    <div className="min-w-0"><p className="truncate text-sm font-semibold text-primary">{alternative.name}</p><p className="mt-1 text-xs text-muted"><span className="tabular-nums">{alternative.availableQty}</span> {alternative.unit} · {alternative.pickupLocation.area}</p></div>
                    <button type="button" onClick={() => void fallbackClaim(alternative)} disabled={fallbackBusy !== null} className="button-secondary fallback-button">{fallbackBusy === alternative.id ? "Claiming…" : "Claim 1"}</button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-inline">No other open bundle is available right now. Refresh the board shortly.</p>
            )}
          </section>
        )}

        <div className="content-grid">
          <div className="main-column">
            <div className="section-heading">
              <div>
                <h2>{isCoordinator ? "Shelter needs" : "Ready for pickup"}</h2>
                <p>{isCoordinator ? "Adjust priority as conditions change on the ground." : "Every unit updates the moment a claim is confirmed."}</p>
              </div>
            </div>

            {isCoordinator ? (
              <div className="coordinator-content">
                {loading && !board ? <div className="shelter-grid"><div className="skeleton-card" /><div className="skeleton-card" /></div> : shelters.length > 0 ? (
                  <div className="shelter-grid">
                    {[...shelters].sort((a, b) => urgencyOrder[a.urgency] - urgencyOrder[b.urgency]).map((shelter) => <ShelterCard key={shelter.id} shelter={shelter} onUpdate={setUrgencyTarget} />)}
                  </div>
                ) : (
                  <div className="empty-card"><p>No shelter records are on the board yet.</p><span>Load the seed data to bring the coordinator view online.</span></div>
                )}
                <div className="panel stock-panel">
                  <div className="panel-heading"><div><h3>Open pickup stock</h3><p>A quick view of bundles ready for reassignment</p></div><span className="stock-count tabular-nums">{openBundles.length} open</span></div>
                  <div className="stock-list">
                    {openBundles.slice(0, 4).map((bundle) => <div key={bundle.id} className="stock-row"><div className="min-w-0"><p className="truncate text-sm font-medium text-primary">{bundle.name}</p><p className="mt-1 text-xs text-muted">{bundle.pickupLocation.area} · {bundle.destinationShelterId.replaceAll("shelter-", "")}</p></div><span className="shrink-0 text-sm font-semibold text-primary tabular-nums">{bundle.availableQty} {bundle.unit}</span></div>)}
                    {openBundles.length === 0 && <p className="empty-inline">No pickup bundles are open right now.</p>}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="filter-search-row">
                  <div className="filter-tabs">
                    {filters.map((item) => <button key={item.id} type="button" onClick={() => setFilter(item.id)} aria-pressed={filter === item.id} className={`filter-tab ${filter === item.id ? "filter-tab-active" : ""}`}>{item.label}</button>)}
                  </div>
                  <label className="search-field">
                    <Search size={14} />
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search pickup area" aria-label="Search pickup area" />
                  </label>
                </div>

                {loading && !board ? <SkeletonGrid /> : visibleBundles.length > 0 ? (
                  <div className="bundle-grid">
                    {visibleBundles.map((bundle) => <BundleCard key={bundle.id} bundle={bundle} shelter={shelters.find((shelter) => shelter.id === bundle.destinationShelterId)} volunteerName={volunteerName} onReserve={setClaimBundle} />)}
                  </div>
                ) : (
                  <div className="empty-card"><p>{bundles.length === 0 ? "The pickup board is clear for now." : "No bundles match this view."}</p><span>{bundles.length === 0 ? "Newly packed winter supplies will appear here as soon as they are listed." : "Try another category or search term."}</span>{search && <button type="button" onClick={() => { setSearch(""); setFilter("ALL"); }} className="text-button mt-3">Clear filters</button>}</div>
                )}
              </>
            )}
          </div>

          <aside className="sidebar">
            <ActivityFeed events={events} />
            <section className="panel shelter-pulse">
              <div className="panel-heading">
                <div><h2>Shelter urgency</h2><p>Current requests nearby</p></div>
                <span className="shelter-count tabular-nums">{shelters.length} shelters</span>
              </div>
              <div className="shelter-list">
                {[...shelters].sort((a, b) => urgencyOrder[a.urgency] - urgencyOrder[b.urgency]).slice(0, 4).map((shelter) => (
                  <div key={shelter.id} className="shelter-row">
                    <div className="min-w-0"><p className="truncate text-sm font-medium text-primary">{shelter.name}</p><p className="mt-1 truncate text-xs text-muted">{shelter.area} · {shelter.urgencyNote}</p></div>
                    <UrgencyPill urgency={shelter.urgency} />
                  </div>
                ))}
                {shelters.length === 0 && <p className="empty-inline">Shelter requests appear when the API is connected.</p>}
              </div>
              {isCoordinator && <div className="panel-footnote">Select a shelter card to revise its urgency.</div>}
            </section>
          </aside>
        </div>
      </main>

      {claimBundle && <ClaimDialog bundle={claimBundle} volunteerName={volunteerName} busy={claimBusy} onClose={() => setClaimBundle(null)} onSubmit={async (quantity) => { setClaimBusy(true); await submitClaim(claimBundle, quantity); setClaimBusy(false); }} />}
      {urgencyTarget && <UrgencyDialog shelter={urgencyTarget} busy={urgencyBusy} onClose={() => setUrgencyTarget(null)} onSubmit={saveUrgency} />}

      {toast && (
        <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite">
          <p>{toast.message}</p>
          <button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)} className="dismiss-button"><X size={15} /></button>
        </div>
      )}
    </div>
  );
}

export default App;
