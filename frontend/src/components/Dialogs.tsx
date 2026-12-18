import { Minus, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Bundle, Shelter, Urgency } from "../types";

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
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="claim-title" className="w-full max-w-[430px] overflow-hidden rounded-[26px] border border-white/10 bg-[#151e20] shadow-[0_30px_100px_rgba(0,0,0,0.55)]">
        <div className="flex items-start justify-between border-b border-white/[0.07] px-6 py-5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#dc986a]">Atomic pickup reservation</p>
            <h2 id="claim-title" className="mt-2 text-xl font-semibold tracking-[-0.035em] text-[#f2eee5]">Reserve this bundle</h2>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close dialog" className="grid size-9 place-items-center rounded-xl text-[#89948c] transition hover:bg-white/[0.07] hover:text-white disabled:opacity-40"><X size={18} /></button>
        </div>

        <div className="space-y-5 px-6 py-5">
          <div className="rounded-2xl border border-white/[0.07] bg-black/15 p-4">
            <p className="text-sm font-semibold text-[#e7e5dc]">{bundle.name}</p>
            <p className="mt-1 text-xs text-[#929d95]">{bundle.pickupLocation.area} · {bundle.pickupWindow}</p>
            <p className="mt-3 text-[11px] text-[#77847d]">Reserved for <span className="text-[#cbd0c8]">{volunteerName}</span> · expires after 30 minutes</p>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-[#e2e3dc]">How many {bundle.unit}?</p>
              <p className="mt-1 text-xs text-[#849088]">Up to {cap} per reservation</p>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-1.5">
              <button type="button" aria-label="Remove one" disabled={quantity <= 1 || busy} onClick={() => setQuantity((value) => Math.max(1, value - 1))} className="grid size-8 place-items-center rounded-lg text-[#a5aea6] transition hover:bg-white/[0.07] disabled:opacity-30"><Minus size={15} /></button>
              <span className="min-w-5 text-center text-sm font-bold tabular-nums text-white" aria-live="polite">{quantity}</span>
              <button type="button" aria-label="Add one" disabled={quantity >= cap || busy} onClick={() => setQuantity((value) => Math.min(cap, value + 1))} className="grid size-8 place-items-center rounded-lg text-[#e6a170] transition hover:bg-white/[0.07] disabled:opacity-30"><Plus size={15} /></button>
            </div>
          </div>

          <div className="rounded-xl border border-[#e5a36f]/15 bg-[#e5a36f]/[0.06] px-3.5 py-3 text-xs leading-5 text-[#c9aa8e]">
            Stock is checked again when you confirm. If another volunteer gets there first, we’ll show live remaining stock and nearby alternatives.
          </div>
        </div>

        <div className="flex gap-3 border-t border-white/[0.07] px-6 py-5">
          <button type="button" onClick={onClose} disabled={busy} className="flex-1 rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold text-[#c0c8c0] transition hover:bg-white/[0.04] disabled:opacity-40">Keep browsing</button>
          <button type="button" onClick={() => onSubmit(quantity)} disabled={busy || cap < 1} className="flex-1 rounded-xl bg-[#e69a69] px-4 py-3 text-sm font-bold text-[#211914] transition hover:bg-[#f1ad7c] disabled:cursor-wait disabled:opacity-60">{busy ? "Checking stock…" : `Confirm ${quantity} ${bundle.unit}`}</button>
        </div>
      </section>
    </div>
  );
}

interface UrgencyDialogProps {
  shelter: Shelter;
  busy: boolean;
  onClose: () => void;
  onSubmit: (urgency: Urgency, note: string) => void;
}

const urgencyOptions: { value: Urgency; label: string; detail: string; tint: string }[] = [
  { value: "NORMAL", label: "Steady", detail: "Current stock can meet today's need.", tint: "border-white/10 text-[#b9c2ba]" },
  { value: "HIGH", label: "High need", detail: "Supplies are running low.", tint: "border-[#e8b371]/30 text-[#e8b371]" },
  { value: "CRITICAL", label: "Critical", detail: "Immediate help is needed tonight.", tint: "border-[#e98363]/35 text-[#ee9271]" }
];

export function UrgencyDialog({ shelter, busy, onClose, onSubmit }: UrgencyDialogProps) {
  const [urgency, setUrgency] = useState<Urgency>(shelter.urgency);
  const [note, setNote] = useState(shelter.urgencyNote);
  const valid = note.trim().length >= 8 && note.trim().length <= 500;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="urgency-title" className="w-full max-w-[480px] overflow-hidden rounded-[26px] border border-white/10 bg-[#151e20] shadow-[0_30px_100px_rgba(0,0,0,0.55)]">
        <div className="flex items-start justify-between border-b border-white/[0.07] px-6 py-5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#dc986a]">Shelter coordinator</p>
            <h2 id="urgency-title" className="mt-2 text-xl font-semibold tracking-[-0.035em] text-[#f2eee5]">Update current need</h2>
            <p className="mt-1 text-xs text-[#929d95]">{shelter.name} · {shelter.area}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close dialog" className="grid size-9 place-items-center rounded-xl text-[#89948c] transition hover:bg-white/[0.07] hover:text-white disabled:opacity-40"><X size={18} /></button>
        </div>

        <div className="space-y-5 px-6 py-5">
          <fieldset>
            <legend className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#aab2aa]">Set urgency</legend>
            <div className="grid grid-cols-3 gap-2">
              {urgencyOptions.map((option) => (
                <button key={option.value} type="button" aria-pressed={urgency === option.value} onClick={() => setUrgency(option.value)} className={`rounded-xl border p-3 text-left transition ${option.tint} ${urgency === option.value ? "bg-white/[0.07] ring-1 ring-white/15" : "bg-transparent hover:bg-white/[0.035]"}`}>
                  <span className="block text-xs font-bold">{option.label}</span>
                  <span className="mt-1.5 block text-[10px] leading-4 text-[#849088]">{option.detail}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-[#aab2aa]">What changed?</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} className="w-full resize-none rounded-xl border border-white/10 bg-black/20 px-3.5 py-3 text-sm leading-5 text-[#e7e9e1] outline-none transition placeholder:text-[#647068] focus:border-[#d99363]/60 focus:ring-2 focus:ring-[#d99363]/10" placeholder="Add a short, practical note for volunteers…" />
            <span className="mt-1.5 block text-right text-[10px] text-[#77847d]">{note.length}/500 · at least 8 characters</span>
          </label>
          {urgency !== shelter.urgency && urgency !== "NORMAL" && (
            <div className="rounded-xl border border-[#e68e68]/20 bg-[#e68e68]/[0.07] px-3.5 py-3 text-xs leading-5 text-[#d7a18a]">
              Raising this need to {urgency.toLowerCase()} will send an SNS coordinator alert.
            </div>
          )}
        </div>

        <div className="flex gap-3 border-t border-white/[0.07] px-6 py-5">
          <button type="button" onClick={onClose} disabled={busy} className="flex-1 rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold text-[#c0c8c0] transition hover:bg-white/[0.04] disabled:opacity-40">Cancel</button>
          <button type="button" onClick={() => onSubmit(urgency, note.trim())} disabled={busy || !valid} className="flex-1 rounded-xl bg-[#e69a69] px-4 py-3 text-sm font-bold text-[#211914] transition hover:bg-[#f1ad7c] disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Publishing update…" : "Save shelter need"}</button>
        </div>
      </section>
    </div>
  );
}
