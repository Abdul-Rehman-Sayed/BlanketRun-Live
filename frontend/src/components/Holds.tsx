import { useEffect, useState } from "react";
import { Package } from "lucide-react";
import type { Bundle } from "../types";
import { api, ApiError } from "../lib/api";
import { Modal } from "./Dialogs";

import type { HoldRecord } from "../lib/session";
import { remainingSeconds, reservationTime, timestampMs } from "../lib/time";

interface Props {
  map: (id: string) => void;
  holds: HoldRecord[];
  bundles: Bundle[];
  refresh: () => Promise<void>;
  update: (claim: HoldRecord) => void;
}

function Hold({ claim, name, area, map, refresh, update }: Pick<Props, "refresh" | "update" | "map"> & {
  claim: HoldRecord;
  name: string;
  area?: string;
}) {
  const [now, setNow] = useState(Date.now);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const closed = !!claim.unavailable || claim.status !== "RESERVED";
  const seconds = remainingSeconds(claim.expiresAt, now);
  const ended = seconds <= 0;
  const reserved = reservationTime(claim.createdAt);
  const duration = (timestampMs(claim.expiresAt) ?? 0) - (timestampMs(claim.createdAt) ?? 0);
  const progress = reserved && duration > 0 ? seconds * 1000 / duration : seconds / 1800;
  useEffect(() => {
    if (ended || closed) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ended, closed]);

  async function complete() {
    setBusy(true);
    try {
      const result = await api.completeClaim(claim.id);
      if (result.claim.status !== "COMPLETED") throw new Error("Unconfirmed");
      update({...claim,status:result.claim.status, change:undefined});
    } catch (failure) {
      const terminal = failure instanceof ApiError && [404, 409].includes(failure.status);
      if (terminal) update({...claim, unavailable: failure.message, change:undefined});
      setError(terminal ? failure.message : "Could not verify completion. Try again.");
    } finally {
      setConfirm(false);
      setBusy(false);
      await refresh();
    }
  }

  return <article className="hold" id={"hold-" + claim.id}>
    <Package className="holdIcon" size={22} aria-hidden="true"/>
    <div className="holdDetails"><b>{name} × {claim.quantity}</b>
      <p>{area ?? "Pickup area unavailable"} → {claim.original?.name ?? "Destination unavailable"}</p>
      {reserved && <p>{reserved}</p>}
      <div className={"holdTime" + (!closed && !ended && seconds < 300 ? " holdSoon" : "")}>
        {claim.status === "COMPLETED" ? "Pickup completed" : claim.unavailable || (ended ? "Hold ended · refresh to check stock" : error ||
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + " remaining")}
        {!closed && !ended && <progress aria-label="Reservation time remaining" value={Math.min(1, progress)} max={1}/>}
      </div>
    </div>
    <div className="holdActions">
      <button className="soft" onClick={() => map(claim.bundleId)}>View on map</button>
      {!ended && !closed && <button className="soft" disabled={busy} onClick={() => setConfirm(true)}>Complete pickup</button>}
    </div>
    {confirm && <Modal titleId="complete" busy={busy} onClose={() => setConfirm(false)}>
      <div className="dialog-body">
        <h2 id="complete">Confirm pickup</h2>
        <p>{ended ? "Hold ended · refresh to check stock" : `Have you collected ${claim.quantity} × ${name}?`}</p>
        <button className="button-primary" disabled={ended || busy} onClick={complete}>{busy ? "Saving…" : "Confirm collection"}</button>
        <button disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
      </div>
    </Modal>}
  </article>;
}

export function Holds({ holds, bundles, map, refresh, update }: Props) {
  if (!holds.length) return null;
  return <section className="box conflict">
    <h2>My pickups · This session</h2>
    {holds.map(claim => <Hold key={claim.id} map={map} area={bundles.find(item => item.id === claim.bundleId)?.pickupLocation.area} claim={claim} refresh={refresh} update={update}
      name={bundles.find(item => item.id === claim.bundleId)?.name ?? claim.bundleId}/>)}
  </section>;
}
