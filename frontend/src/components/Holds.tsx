import { useEffect, useState } from "react";
import type { Bundle } from "../types";
import { api, ApiError } from "../lib/api";
import { Modal } from "./Dialogs";

import type { HoldRecord } from "../lib/session";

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
  const seconds = (claim.expiresAt ?? 0) - Math.floor(now / 1000);
  const ended = seconds <= 0;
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

  return <div className="line hold" id={"hold-" + claim.id}>
    <div><b>{name} × {claim.quantity}</b>
      <p>{area} → {claim.original?.name ?? "Destination unavailable"}</p>
      <p>Reserved {new Date(claim.createdAt).toLocaleString("en-IN")}</p>
      <button onClick={() => map(claim.bundleId)}>View on map</button>
      <p>{claim.status === "COMPLETED" ? "Pickup completed" : claim.unavailable || (ended ? "Hold ended · refresh to check stock" : error ||
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + " remaining")}</p>
    </div>
    {!ended && !closed && <button className="soft" disabled={busy} onClick={() => setConfirm(true)}>Complete pickup</button>}
    {confirm && <Modal titleId="complete" busy={busy} onClose={() => setConfirm(false)}>
      <div className="dialog-body">
        <h2 id="complete">Confirm pickup</h2>
        <p>{ended ? "Hold ended · refresh to check stock" : `Have you collected ${claim.quantity} × ${name}?`}</p>
        <button className="button-primary" disabled={ended || busy} onClick={complete}>{busy ? "Saving…" : "Confirm collection"}</button>
        <button disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
      </div>
    </Modal>}
  </div>;
}

export function Holds({ holds, bundles, map, refresh, update }: Props) {
  if (!holds.length) return null;
  return <section className="box conflict">
    <h2>My pickups · This session</h2>
    {holds.map(claim => <Hold key={claim.id} map={map} area={bundles.find(item => item.id === claim.bundleId)?.pickupLocation.area} claim={claim} refresh={refresh} update={update}
      name={bundles.find(item => item.id === claim.bundleId)?.name ?? claim.bundleId}/>)}
  </section>;
}
