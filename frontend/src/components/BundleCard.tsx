import { ArrowRight, Bed, Layers, Package, Shirt, FoldVertical } from "lucide-react";
import type { Bundle, Shelter } from "../types";
import { label } from "../dispatch";

const icons: Record<string, typeof Package> = {
  BLANKETS: Layers, SLEEPING_MATS: Bed, THERMAL_WEAR: Shirt, QUILTS: FoldVertical
};

export function BundleCard({ bundle, shelter, onMap, selected, onReserve, disabled, coordinator }: {
  onMap: () => void;
  selected: boolean;
  coordinator: boolean;
  bundle: Bundle;
  shelter?: Shelter;
  onReserve: (bundle: Bundle) => void;
  disabled: boolean;
}) {
  const Icon = icons[bundle.category] ?? Package;
  const open = bundle.availableQty > 0 && bundle.status === "OPEN";
  return (
    <article className={selected ? "pickup selected" : "pickup"} id={"pickup-" + bundle.id}>
      <button title="View on map" aria-label={"Map " + bundle.name} onClick={onMap} className={"tile " + bundle.category}><Icon size={23} /></button>
      <div className="description">
        <h3>{bundle.name}</h3>
        <p>{bundle.pickupLocation.area} {shelter && <><ArrowRight size={14}/> {shelter.name}</>}</p>
        <details>
          <summary>{bundle.pickupWindow} · Details</summary>
          <p>{label(bundle.category)} · {bundle.totalQty} {bundle.unit} total</p>
          <p>{bundle.description}</p>
          <p>{bundle.pickupLocation.address} · {bundle.pickupLocation.landmark}</p>
        </details>
      </div>
      <div className="quantity"><b>{bundle.availableQty}</b> available</div>
      {!coordinator && <button className="soft" disabled={!open || disabled} onClick={() => onReserve(bundle)}>
        {open ? "Reserve" : "Fully reserved"}
      </button>}
    </article>
  );
}
