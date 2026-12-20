import { Minus, Plus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Bundle, Shelter, Urgency } from "../types";

export function Modal({ children, titleId, busy, onClose }: {
  children: ReactNode;
  titleId: string;
  busy: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="dialog-panel" aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        if (!busy) onClose();
      }}>
      {children}
    </dialog>
  );
}

interface ClaimDialogProps {
  bundle: Bundle;
  volunteerName: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (quantity: number) => void;
}

export function ClaimDialog({ bundle, volunteerName, busy, onClose, onSubmit }: ClaimDialogProps) {
  const [quantity, setQuantity] = useState(1);
  const cap = Math.min(10, bundle.availableQty);
  useEffect(() => setQuantity(1), [bundle.id]);

  return (
    <Modal titleId="claim-title" busy={busy} onClose={onClose}>
        <div className="dialog-header">
          <div>
            <p className="dialog-kicker">Pickup reservation</p>
            <h2 id="claim-title" className="dialog-title">Reserve this bundle</h2>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close dialog" className="dismiss-button"><X size={18} /></button>
        </div>

        <div className="dialog-body">
          <div className="dialog-summary">
            <p className="dialog-summary-title">{bundle.name}</p>
            <p className="dialog-summary-meta">{bundle.pickupLocation.area} · {bundle.pickupWindow}</p>
            <p className="dialog-summary-note">Reserved for <strong>{volunteerName}</strong> · expires after 30 minutes</p>
          </div>

          <div className="quantity-row">
            <div>
              <p className="field-title">How many {bundle.unit}?</p>
              <p className="field-help">Up to {cap} per reservation</p>
            </div>
            <div className="quantity-control">
              <button type="button" aria-label="Remove one" disabled={quantity <= 1 || busy} onClick={() => setQuantity((value) => Math.max(1, value - 1))}><Minus size={15} /></button>
              <span className="tabular-nums" aria-live="polite">{quantity}</span>
              <button type="button" aria-label="Add one" disabled={quantity >= cap || busy} onClick={() => setQuantity((value) => Math.min(cap, value + 1))}><Plus size={15} /></button>
            </div>
          </div>

          <div className="dialog-note">
            Stock is checked again when you confirm. If another volunteer gets there first, we’ll show remaining stock and other available pickups.
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" onClick={onClose} disabled={busy} className="button-secondary">Keep browsing</button>
          <button type="button" onClick={() => onSubmit(quantity)} disabled={busy || cap < 1} className="button-primary">{busy ? "Checking stock…" : `Confirm ${quantity} ${bundle.unit}`}</button>
        </div>
    </Modal>
  );
}

interface UrgencyDialogProps {
  shelter: Shelter;
  busy: boolean;
  onClose: () => void;
  onSubmit: (urgency: Urgency, note: string) => void;
}

const urgencyOptions: { value: Urgency; label: string; detail: string }[] = [
  { value: "NORMAL", label: "Steady", detail: "Current stock can meet today's need." },
  { value: "HIGH", label: "High need", detail: "Supplies are running low." },
  { value: "CRITICAL", label: "Critical", detail: "Immediate help is needed tonight." }
];

export function UrgencyDialog({ shelter, busy, onClose, onSubmit }: UrgencyDialogProps) {
  const [urgency, setUrgency] = useState<Urgency>(shelter.urgency);
  const [note, setNote] = useState(shelter.urgencyNote);
  const valid = note.trim().length >= 8 && note.trim().length <= 500;

  return (
    <Modal titleId="urgency-title" busy={busy} onClose={onClose}>
        <div className="dialog-header">
          <div>
            <p className="dialog-kicker">Shelter coordinator</p>
            <h2 id="urgency-title" className="dialog-title">Update current need</h2>
            <p className="dialog-summary-meta">{shelter.name} · {shelter.area}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close dialog" className="dismiss-button"><X size={18} /></button>
        </div>

        <div className="dialog-body">
          <fieldset className="urgency-fieldset">
            <legend className="field-title">Set urgency</legend>
            <div className="urgency-options">
              {urgencyOptions.map((option) => (
                <button key={option.value} type="button" aria-pressed={urgency === option.value} onClick={() => setUrgency(option.value)} className={`urgency-choice urgency-choice-${option.value.toLowerCase()} ${urgency === option.value ? "urgency-choice-selected" : ""}`}>
                  <span>{option.label}</span>
                  <small>{option.detail}</small>
                </button>
              ))}
            </div>
          </fieldset>

          <label className="field-label">
            <span className="field-title">What changed?</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} placeholder="Add a short, practical note for volunteers…" />
            <span className="field-counter tabular-nums">{note.length}/500 · at least 8 characters</span>
          </label>

        </div>

        <div className="dialog-footer">
          <button type="button" onClick={onClose} disabled={busy} className="button-secondary">Cancel</button>
          <button type="button" onClick={() => onSubmit(urgency, note.trim())} disabled={busy || !valid} className="button-primary">{busy ? "Publishing update…" : "Save shelter need"}</button>
        </div>
    </Modal>
  );
}
