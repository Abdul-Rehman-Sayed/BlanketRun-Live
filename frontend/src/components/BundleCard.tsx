import type { Bundle, Shelter } from "../types";

const categoryLabels: Record<string, string> = {
  BLANKETS: "Blankets",
  WINTER_KITS: "Winter kits",
  THERMAL_WEAR: "Thermal wear",
  QUILTS: "Quilts",
  SLEEPING_MATS: "Sleeping mats"
};

interface BundleCardProps {
  bundle: Bundle;
  shelter?: Shelter;
  volunteerName: string;
  onReserve: (bundle: Bundle) => void;
}

export function BundleCard({ bundle, shelter, volunteerName, onReserve }: BundleCardProps) {
  const share = bundle.totalQty > 0 ? Math.min(100, Math.max(0, (bundle.availableQty / bundle.totalQty) * 100)) : 0;
  const isOpen = bundle.availableQty > 0 && bundle.status === "OPEN";
  const urgencyLabel = shelter?.urgency && shelter.urgency !== "NORMAL"
    ? shelter.urgency.charAt(0) + shelter.urgency.slice(1).toLowerCase()
    : null;

  return (
    <article className="bundle-card">
      <div className="bundle-card-header">
        <div className="min-w-0">
          <p className="category-label">{categoryLabels[bundle.category] ?? "Winter relief"}</p>
          <h3 className="bundle-title">{bundle.name}</h3>
        </div>
        <span className={`status-pill ${isOpen ? "status-open" : "status-reserved"}`}>
          {isOpen ? "Open" : "Reserved"}
        </span>
      </div>

      <p className="bundle-description">{bundle.description}</p>

      <div className="bundle-location">
        <div className="bundle-meta-row">
          <span>{bundle.pickupLocation.area}</span>
          <span className="tabular-nums">{bundle.pickupWindow}</span>
        </div>
        <p className="bundle-landmark">{bundle.pickupLocation.landmark}</p>
      </div>

      <div className="bundle-availability">
        <div className="availability-row">
          <div>
            <span className="available-count tabular-nums">{bundle.availableQty}</span>
            <span className="available-label">{bundle.unit} available</span>
          </div>
          <span className="total-count tabular-nums">of {bundle.totalQty}</span>
        </div>
        <div className="progress-track" role="progressbar" aria-label={`${bundle.availableQty} ${bundle.unit} available`} aria-valuenow={bundle.availableQty} aria-valuemin={0} aria-valuemax={bundle.totalQty}>
          <div className={`progress-fill ${share < 25 ? "progress-low" : "progress-available"}`} style={{ width: `${share}%` }} />
        </div>
      </div>

      {shelter && (
        <div className="assigned-shelter">
          <div className="min-w-0">
            <p className="assigned-label">Assigned shelter</p>
            <p className="assigned-name">{shelter.name}</p>
          </div>
          {urgencyLabel && <span className={`urgency-pill ${shelter.urgency === "CRITICAL" ? "urgency-critical" : "urgency-high"}`}>{urgencyLabel}</span>}
        </div>
      )}

      <div className="bundle-card-footer">
        <span>Picked up by <strong>{volunteerName}</strong></span>
        <button
          className="button-primary reserve-button"
          type="button"
          onClick={() => onReserve(bundle)}
          disabled={!isOpen}
        >
          {isOpen ? "Reserve" : "Fully reserved"}
        </button>
      </div>
    </article>
  );
}
