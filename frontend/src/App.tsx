import { Holds } from "./components/Holds";
import { ArrowRight, ArrowRightLeft, ChevronDown, House, Layers, MapPin, Package, RefreshCw, Search, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { alertMessage, isEscalation, label, urgencyOrder } from "./dispatch";
import { Modal } from "./components/Dialogs";
import type { Claim } from "./types";
import { ActivityFeed } from "./components/ActivityFeed";
import { BundleCard } from "./components/BundleCard";
import { ClaimDialog, UrgencyDialog } from "./components/Dialogs";
import { api, apiConfigured, ApiError, conflictFrom } from "./lib/api";
import type { ActivityEvent, BoardResponse, Bundle, ConflictResponse, Role, Shelter, Urgency } from "./types";

import { rankPickups, km, matchesStartingArea, type Point } from "./lib/dispatchEngine";
import { active, loadHolds, reassess, snapshot, type HoldRecord } from "./lib/session";
import { Location, Explanation } from "./components/Location";

const DispatchMap = lazy(() => import("./components/DispatchMap"));

const roles: { id: Role; label: string; short: string }[] = [
  { id: "volunteer-a", label: "Volunteer A", short: "A" },
  { id: "volunteer-b", label: "Volunteer B", short: "B" },
  { id: "coordinator", label: "Shelter Coordinator", short: "SC" }
];

const filters = [
  { id: "ALL", label: "All" },
  { id: "BLANKETS", label: "Blankets" },
  { id: "WINTER_KITS", label: "Winter kits" },
  { id: "THERMAL_WEAR", label: "Thermal wear" },
  { id: "QUILTS", label: "Quilts" },
  { id: "SLEEPING_MATS", label: "Sleep mats" }
];

const volunteerNames: Record<Role, string> = {
  "volunteer-a": "Volunteer A",
  "volunteer-b": "Volunteer B",
  coordinator: "Shelter Coordinator"
};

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


function ShelterRow({ shelter, edit }: { shelter: Shelter; edit?: (value: Shelter) => void }) {
  return (
    <article className="shelter">
      <div className="line"><h3>{shelter.name}</h3><span className={"badge " + shelter.urgency}>{label(shelter.urgency)}</span></div>
      <p>{shelter.urgencyNote}</p>
      <div className="line capacity">
        <meter aria-label="Occupancy" max={shelter.capacity || 1} value={shelter.peoplePresent}/>
        {shelter.peoplePresent} / {shelter.capacity} people
      </div>
      {edit && <button className="soft" onClick={() => edit(shelter)}>Update need</button>}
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
  const [conflict, setConflict] = useState<(ConflictResponse & { failed: Bundle }) | null>(null);
  const [urgencyTarget, setUrgencyTarget] = useState<Shelter | null>(null);
  const [urgencyBusy, setUrgencyBusy] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [raceResult, setRaceResult] = useState<string[] | null>(null);
  const [urgentBanner, setUrgentBanner] = useState<{ title: string; detail: string } | null>(null);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const { toast, setToast } = useToast();

  const [confirmRace, setConfirmRace] = useState(false);
  const [holds, setHolds] = useState<HoldRecord[]>(loadHolds);
  const [mapOpen,setMapOpen] = useState(false);
  const [selected,select] = useState("");
  const [origin,setOrigin] = useState<Point>();
  const [mapFocus, setMapFocus] = useState(0);
  const [startingArea, setStartingArea] = useState<string>();
  const [refreshing,setRefreshing] = useState(false);
  const reminders = useRef(new Set<string>());
  const sequence = useRef(0);
  const refreshBoard = useCallback(async (silent = false) => {
    if (!apiConfigured) {
      setLoading(false);
      setConnected(false);
      return;
    }
    const request = ++sequence.current;
    setRefreshing(true);
    if (!silent) setLoading(true);
    try {
      const result = await api.getBoard();
      if (request !== sequence.current) return;
      setBoard(result);
      setConnected(true);
      setNetworkError(null);
      setSyncedAt(new Date());
    } catch (error) {
      if (request !== sequence.current) return;
      setConnected(false);
      setNetworkError(error instanceof Error ? error.message : "Could not load the dispatch board.");
    } finally {
      if (request === sequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!document.hidden || !apiConfigured) void refreshBoard();
    if (!apiConfigured) return;
    const poll = () => { if (!document.hidden) void refreshBoard(true); };
    const timer = window.setInterval(poll, 15_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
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

  useEffect(() => {
    if (board) setHolds(current => current.map(item => reassess(item, board.shelters)));
  }, [board]);

  useEffect(() => {
    try { sessionStorage.setItem("blanketrun.holds", JSON.stringify(holds)); }
    catch { /* Storage may be blocked. The open tab still retains its holds. */ }
    for (const item of holds) {
      if (!item.change || !active(item)) continue;
      const {current} = item.change;
      const key = current.id + "/" + current.version;
      if (reminders.current.has(key)) continue;
      reminders.current.add(key);
      addEvent("shelter_urgency_updated", current.name + " · " + current.urgencyNote, "red");
    }
  }, [holds,addEvent]);

  const bundles = board?.bundles ?? [];
  const shelters = board?.shelters ?? [];
  const activeVolunteerId = role === "volunteer-b" ? "volunteer-b" : "volunteer-a";
  const volunteerName = volunteerNames[role];
  const unitsAvailable = bundles.reduce((total, bundle) => total + Math.max(0, bundle.availableQty), 0);
  const openBundles = bundles.filter((bundle) => bundle.status === "OPEN" && bundle.availableQty > 0);
  const isCoordinator = role === "coordinator";
  const ranked = [...shelters].sort((a,b) => urgencyOrder[a.urgency] - urgencyOrder[b.urgency]);
  const destination = (bundle: Bundle) => shelters.find(item => item.id === bundle.destinationShelterId);
  const rank = (bundle: Bundle) => {
    const shelter = destination(bundle);
    return shelter ? urgencyOrder[shelter.urgency] : 3;
  };
  const query = search.trim().toLowerCase();
  const visible = bundles.filter(bundle =>
    (filter === "ALL" || bundle.category === filter) &&
    [bundle.name, bundle.category, label(bundle.category), bundle.pickupLocation.area, bundle.pickupLocation.landmark]
      .some(value => value.toLowerCase().includes(query))
  ).sort((a,b) => rank(a) - rank(b) || b.availableQty - a.availableQty || a.id.localeCompare(b.id));
  const recommendation = rankPickups(visible,shelters,origin)[0];
  const priority = recommendation?.bundle;
  const sameArea = !!origin && !!priority && matchesStartingArea(startingArea, priority.pickupLocation.area);
  const allRanked = rankPickups(bundles,shelters,origin);
  const alternatives = conflict ? allRanked.filter(item => item.bundle.id !== conflict.failed.id)
    .sort((a,b) => Number(b.bundle.category === conflict.failed.category) - Number(a.bundle.category === conflict.failed.category))
    .slice(0,2) : [];
  const mine = holds.filter(item => item.volunteerId === role);
  function openMap(id: string) {
    if (!visible.some(item => item.id === id)) reset();
    select(id);
    setMapOpen(true);
    setMapFocus(value => value + 1);
  }
  function showList() {
    setMapOpen(false);
    requestAnimationFrame(() => document.getElementById("pickup-" + selected)?.scrollIntoView({block:"center"}));
  }
  const target = isCoordinator ? ranked[0] : priority && destination(priority);
  const busy = claimBusy || fallbackBusy !== null || simulating || urgencyBusy;
  const disabled = !connected || busy;
  const reset = () => { setFilter("ALL"); setSearch(""); };
  const showToast = (message: string, tone: "success" | "warning" | "error" = "success") => setToast({ message, tone });

  function recordClaim(claim: Claim) {
    const bundle = bundles.find(item => item.id === claim.bundleId);
    const original = snapshot(bundle && destination(bundle));
    setHolds(current => [{...claim,original}, ...current]);
  }

  async function submitClaim(bundle: Bundle, quantity: number, volunteerId = activeVolunteerId): Promise<boolean> {
    try {
      const result = await api.createClaim({ bundleId: bundle.id, volunteerId, quantity, expectedVersion: bundle.version });
      setConflict(null);
      setRaceResult(null);
      recordClaim(result.claim);
      const message = alertMessage(result.alertPublished);
      addEvent("claim_reserved", `${quantity} ${bundle.unit} reserved at ${bundle.pickupLocation.area}. ${message}`, "green");
      showToast(`${bundle.name} reserved for 30 minutes. ${message}`, result.alertPublished === false ? "warning" : "success");
      setClaimBundle(null);
      await refreshBoard(true);
      return true;
    } catch (error) {
      const latestConflict = conflictFrom(error);
      if (latestConflict) {
        setClaimBundle(null);
        setConflict({...latestConflict, failed:bundle});
        addEvent("claim_conflict", `${latestConflict.remainingQty} ${bundle.unit} remain.`, "amber");
        showToast("Stock changed while you were claiming. Review the latest stock.", "warning");
        await refreshBoard(true);
      } else {
        setClaimBundle(null);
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
    setToast(null);
    setSimulating(true);
    setRaceResult(null);
    setConflict(null);
    const claimFor = (volunteerId: string) => api.createClaim({
      bundleId: candidate.id,
      volunteerId,
      quantity: 1,
      expectedVersion: candidate.version
    });
    const results = await Promise.allSettled([claimFor("volunteer-a"), claimFor("volunteer-b")]);
    setRaceResult(results.map((result, index) => {
      const name = roles[index].label;
      if (result.status === "fulfilled") {
        const { claim, httpStatus, remainingQty } = result.value;
        recordClaim(claim);
        const detail = `${name} · HTTP ${httpStatus} · Reservation successful · ${claim.quantity} reserved · ${remainingQty} remaining`;
        addEvent("claim_reserved", detail, "green");
        return detail;
      }
      const error = result.reason;
      const collision = conflictFrom(error);
      if (collision) setConflict({...collision, failed:candidate});
      const status = error instanceof ApiError ? "HTTP " + error.status : "No response";
      const detail = `${name} · ${status} · ${collision ? "Conflict prevented · " + collision.remainingQty + " remaining" : error.message}`;
      addEvent(collision ? "claim_conflict" : "request_failed", detail, "red");
      return detail;
    }));
    await refreshBoard(true);
    setSimulating(false);
  }

  async function saveUrgency(urgency: Urgency, note: string) {
    if (!urgencyTarget) return;
    setUrgencyBusy(true);
    const target = urgencyTarget;
    try {
      const result = await api.updateUrgency(target.id, { urgency, note, expectedVersion: target.version });
      const raised = isEscalation(target.urgency, urgency);
      const change = raised ? "Urgency raised" : urgency === target.urgency ? "Note saved" : "Urgency lowered";
      const message = alertMessage(result.alertPublished);
      const detail = `${change} · ${target.name} · ${label(urgency)}. ${message}`;
      addEvent("shelter_urgency_updated", detail, raised ? "red" : "slate");
      setUrgentBanner(raised ? { title: detail, detail: note } : null);
      showToast(detail, result.alertPublished === false ? "warning" : "success");
      setUrgencyTarget(null);
      await refreshBoard(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setUrgencyTarget(null);
        showToast("Shelter need changed in another update. Refreshing the board.", "warning");
        await refreshBoard(true);
      } else {
        setUrgencyTarget(null);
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

  const controls = <>
    <span className="sync">{refreshing ? "Refreshing…" : connected && syncedAt ? "Updated " + nowLabel(syncedAt) : "Unavailable"}</span>
    <button aria-label="Refresh board" disabled={refreshing || !apiConfigured} onClick={() => void refreshBoard()}>
      <RefreshCw size={17} className={refreshing ? "animate-spin" : ""}/>
    </button>
    <button className="button-secondary" disabled={disabled || !openBundles.length} onClick={() => setConfirmRace(true)}>
      <ArrowRightLeft size={16}/> {simulating ? "Testing…" : "Test double claim"}
    </button>
  </>;

  return (
    <>
      <header className="topbar">
        <nav>
          <div className="brand">
            <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <path d="M3 14 18 5l15 9-15 8L3 14ZM3 20l15 8 15-8M3 26l15 8 15-8M11 10l15 8" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>
            </svg>
            BlanketRun <em>Live</em>
          </div>
          <span className="pin"><MapPin size={16}/> Bengaluru</span>
          <div className="tools">{controls}</div>
          <label className="role">
            <span className="avatar">{roles.find(item => item.id === role)?.short}</span>
            <span><small>Simulated role</small>{volunteerName}</span><ChevronDown size={16}/>
            <select aria-label="Simulated role" value={role} onChange={event => setRole(event.target.value as Role)}>
              {roles.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <details className="mobile-tools">
            <summary aria-label="Board actions">•••</summary>
            <div>Bengaluru {controls}</div>
          </details>
        </nav>
      </header>
      <main>
        {!apiConfigured || networkError ? (
          <div className="notice" role="alert">
            <div><b>{board ? "Showing last synced stock" : "Board unavailable"}</b>
              <p>{networkError || "The dispatch API is not configured."}</p>
            </div>
            {apiConfigured && <button className="soft" onClick={() => void refreshBoard()}>Retry</button>}
          </div>
        ) : null}
        {urgentBanner && <div className="notice" role="status">
          <div><b>{urgentBanner.title}</b><p>{urgentBanner.detail}</p></div>
          <button onClick={() => setUrgentBanner(null)} aria-label="Dismiss update"><X/></button>
        </div>}
        {ranked.filter(item => item.urgency === "CRITICAL" &&
          !openBundles.some(bundle => bundle.destinationShelterId === item.id)).map(item =>
          <div className="notice critical" key={item.id}>
            <div><b>Critical · {item.name} · No open stock assigned</b><p>{item.urgencyNote}</p></div>
          </div>
        )}
        {mine.filter(item => active(item) && item.change).map(item => {
          const {previous,current} = item.change!;
          const change = previous.urgency === current.urgency ? "Note changed" :
            isEscalation(previous.urgency,current.urgency) ? "Priority increased" : "Priority decreased";
          return <div className="notice advisory" role="status" key={item.id}>
            <div><b>{change} · {current.name} · {label(previous.urgency)} → {label(current.urgency)}</b>
              <p>{current.urgencyNote}</p><p>Your pickup stays assigned to this shelter.</p>
              <button onClick={() => openMap(item.bundleId)}>View on map</button>
              <button onClick={() => document.getElementById("hold-" + item.id)?.scrollIntoView({block:"center"})}>Review pickup</button>
              <button className="soft" onClick={() => setHolds(current => current.map(h => h.id === item.id ? {...h,change:undefined} : h))}>Acknowledge</button>
            </div>
          </div>;
        })}
        {connected && target && (isCoordinator || priority) ? (
          <section className="hero">
            <div className="tag">{!isCoordinator && "Dispatch recommendation · "}{label(target.urgency)} need · {isCoordinator ? target.area : priority?.pickupLocation.area}</div>
            <h1>{isCoordinator ? target.name : priority?.name}</h1>
            <p>{isCoordinator ? target.urgencyNote : "For " + target.name}</p>
            <div className="actions">
              <button className="button-primary" disabled={busy} onClick={() => isCoordinator ? setUrgencyTarget(target) : setClaimBundle(priority!)}>
                {isCoordinator ? "Update need" : "Reserve pickup"} <ArrowRight size={18}/>
              </button>
              {!isCoordinator && priority && <button className="mapLink" onClick={() => openMap(priority.id)}><MapPin size={16}/>View on map</button>}
              <span>{isCoordinator ? `${target.peoplePresent} / ${target.capacity} people` : `${priority?.availableQty} available · ${priority?.pickupWindow}`}</span>
            </div>
            {!isCoordinator && recommendation && <div className="reason">
              <Explanation result={recommendation} sameArea={sameArea}/>
              <small>{sameArea ? "Same area" : recommendation.approach !== undefined ? km(recommendation.approach) + " to pickup · straight line" :
                recommendation.leg !== undefined ? km(recommendation.leg) + " to shelter · straight line" : "Distance unavailable"}</small>
            </div>}
          </section>
        ) : loading && !board ? <div className="skeleton-card" role="status">Loading dispatch board…</div> : null}
        <section className="metrics">
          <div><Package/><b>{board ? openBundles.length : "—"}</b> Open pickups</div>
          <div><Layers/><b>{board ? unitsAvailable : "—"}</b> Units available</div>
          <div><House/><b>{board ? shelters.filter(item => item.urgency !== "NORMAL").length : "—"}</b> Urgent shelters</div>
        </section>
        {raceResult && <section className="notice" aria-live="polite">
          <div className="race"><b>Double claim results{isCoordinator && conflict && " · Switch to a volunteer to review alternatives"}</b>{raceResult.map(detail => <p key={detail}>{detail}</p>)}</div>
          <button onClick={() => setRaceResult(null)} aria-label="Dismiss results"><X/></button>
        </section>}
        {conflict && !isCoordinator && <section className="box conflict" role="alert">
          <div className="line"><h2>Stock changed · {conflict.remainingQty} remaining</h2>
            <button aria-label="Dismiss conflict" onClick={() => setConflict(null)}><X/></button>
          </div>
          <p>{conflict.failed.name} changed before your reservation could be confirmed.</p>
          <b>Other available pickups</b>
          {!alternatives.length && <p>No other open pickups.</p>}
          {alternatives.map(({bundle:item,shelter,approach,leg}) => <div className="line" key={item.id}>
            <div>{item.name} · {item.availableQty} available
              <p>{item.category === conflict.failed.category ? "Same category" : "Different supplies"} · {label(item.category)} · {item.pickupLocation.area} → {shelter.name} · {label(shelter.urgency)}
                {approach !== undefined ? " · " + km(approach) + " to pickup" : leg !== undefined && " · " + km(leg) + " to shelter"}</p>
            </div>
            <button className="soft" disabled={disabled || refreshing} onClick={() => void fallbackClaim(item)}>
              {fallbackBusy === item.id ? "Claiming…" : "Claim 1"}
            </button>
          </div>)}
        </section>}
        <div className="board">
          <div>
            {!isCoordinator && <Holds holds={mine} bundles={bundles} map={openMap}
              refresh={() => refreshBoard(true)} update={claim => {
                setHolds(current => current.map(item => item.id === claim.id ? claim : item));
                if (claim.status === "COMPLETED") {
                  addEvent("pickup_completed", `${claim.quantity} collected by ${volunteerNames[claim.volunteerId as Role]}`, "green");
                  showToast("Pickup completed");
                }
              }}/>}
            <section className="box" id="inventory">
              <div className="inventoryTools">
                <div className="switch">
                  <button aria-pressed={!mapOpen} onClick={showList}>List</button>
                  <button aria-pressed={mapOpen} onClick={() => { if (!selected && priority) select(priority.id); setMapOpen(true); }}>Map</button>
                </div>
                <Location change={(point, area) => { setOrigin(point); setStartingArea(area); }}/>
              </div>
              <div className="line head"><h2>{isCoordinator ? "Pickup stock" : "Available pickups"}</h2>
                <label className="search"><Search size={16}/>
                  <input type="search" aria-label="Search area or item" placeholder="Search area or item" value={search} onChange={event => setSearch(event.target.value)}/>
                </label>
              </div>
              <div className="filters">{filters.map(item =>
                <button key={item.id} aria-pressed={item.id === filter} onClick={() => setFilter(item.id)}>{item.label}</button>
              )}</div>
              {mapOpen ? <Suspense fallback={<p>Loading map…</p>}>
                <DispatchMap bundles={visible} all={bundles} shelters={shelters} selected={selected} select={select}
                  reserve={isCoordinator ? undefined : setClaimBundle} edit={isCoordinator ? setUrgencyTarget : undefined}
                  origin={origin} startingArea={startingArea} focusRequest={mapFocus} disabled={disabled} list={showList}/>
              </Suspense> : visible.map(item => <BundleCard selected={selected === item.id} onMap={() => openMap(item.id)} key={item.id} bundle={item} shelter={destination(item)}
                coordinator={isCoordinator} onReserve={setClaimBundle} disabled={disabled}/>)}
              {!visible.length && <div className="empty">
                <p>{!board ? loading ? "Loading pickups…" : "Inventory unavailable" : bundles.length ? "No matching pickups" : "No pickups listed"}</p>
                {(search || filter !== "ALL") && <button className="soft" onClick={reset}>Reset filters</button>}
              </div>}
            </section>
          </div>
          <aside>
            <section className="box">
              <div className="line"><h2>Shelter needs</h2><span className="badge">{board ? shelters.length : "—"}</span></div>
              {ranked.map(item => <ShelterRow key={item.id} shelter={item} edit={isCoordinator && connected ? setUrgencyTarget : undefined}/>)}
              {!ranked.length && <p>{board ? "No shelters listed" : "Waiting for shelter data"}</p>}
            </section>
            {board && <details className="box briefing">
              <summary>Dispatch briefing</summary>
              <p>{ranked.filter(item => item.urgency === "CRITICAL").length} critical shelters · {unitsAvailable} units available.
                {allRanked.length > 0 && " Highest priority across all stock: " + allRanked[0].bundle.name + " for " + allRanked[0].shelter.name + "."}</p>
              {ranked.map(item => <p key={item.id}><b>{item.name}</b> · {allRanked.filter(entry => entry.shelter.id === item.id)
                .map(entry => entry.bundle.name + " × " + entry.bundle.availableQty).join(", ") || "No assigned stock available"}</p>)}
              <p>This session · {holds.filter(item => item.status === "COMPLETED").length} pickups completed</p>
            </details>}
            <ActivityFeed events={events}/>
          </aside>
        </div>
      </main>
      {confirmRace && <Modal titleId="race" busy={false} onClose={() => setConfirmRace(false)}>
        <div className="dialog-body"><h2 id="race">Test double claim</h2>
          <p>Both volunteers will request one unit of {openBundles[0]?.name}. Each successful request reserves real demo stock for 30 minutes.</p>
          <button className="button-primary" disabled={disabled || !openBundles.length} onClick={() => {
            setConfirmRace(false);
            void runSimultaneousClaim();
          }}>Run test</button>
          <button onClick={() => setConfirmRace(false)}>Cancel</button>
        </div>
      </Modal>}
      {claimBundle && <ClaimDialog bundle={claimBundle} volunteerName={volunteerName} busy={claimBusy} onClose={() => setClaimBundle(null)} onSubmit={async (quantity) => { setClaimBusy(true); await submitClaim(claimBundle, quantity); setClaimBusy(false); }} />}
      {urgencyTarget && <UrgencyDialog shelter={urgencyTarget} busy={urgencyBusy} onClose={() => setUrgencyTarget(null)} onSubmit={saveUrgency} />}

      {toast && (
        <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite">
          <p>{toast.message}</p>
          <button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)} className="dismiss-button"><X size={15} /></button>
        </div>
      )}
    </>
  );
}

export default App;
