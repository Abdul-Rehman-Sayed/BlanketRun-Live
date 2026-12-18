import {
  ArrowUpRight,
  BedDouble,
  Clock3,
  MapPin,
  PackageOpen,
  Shirt,
  Snowflake,
  Sparkles
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Bundle, Shelter } from "../types";

const categoryIcons: Record<string, LucideIcon> = {
  BLANKETS: Snowflake,
  WINTER_KITS: Sparkles,
  THERMAL_WEAR: Shirt,
  QUILTS: BedDouble,
  SLEEPING_MATS: BedDouble
};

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
  const CategoryIcon = categoryIcons[bundle.category] ?? PackageOpen;
  const share = bundle.totalQty > 0 ? Math.min(100, Math.max(0, (bundle.availableQty / bundle.totalQty) * 100)) : 0;
  const isOpen = bundle.availableQty > 0 && bundle.status === "OPEN";

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[22px] border border-white/[0.075] bg-[#121a1b] transition duration-200 hover:-translate-y-0.5 hover:border-[#df8c59]/45 hover:bg-[#151e1f]">
      <div className="flex items-start justify-between gap-4 px-5 pt-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl border border-[#dc986a]/20 bg-[#dc986a]/10 text-[#e7a274]">
            <CategoryIcon size={20} strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a7aaa1]">{categoryLabels[bundle.category] ?? "Winter relief"}</p>
            <h3 className="mt-1 truncate text-[16px] font-semibold tracking-[-0.02em] text-[#f0ede5]">{bundle.name}</h3>
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.13em] ${isOpen ? "bg-[#54a77b]/10 text-[#79c496]" : "bg-white/[0.06] text-[#a4aaa4]"}`}>
          {isOpen ? "Open" : "Reserved"}
        </span>
      </div>

      <p className="px-5 pt-3 text-[13px] leading-5 text-[#a9b0ab]">{bundle.description}</p>

      <div className="mx-5 mt-4 rounded-xl border border-white/[0.055] bg-black/15 px-3.5 py-3">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="flex items-center gap-2 text-[#b8beb7]"><MapPin size={14} className="text-[#d89061]" />{bundle.pickupLocation.area}</span>
          <span className="flex shrink-0 items-center gap-1.5 text-[#8f9992]"><Clock3 size={13} />{bundle.pickupWindow}</span>
        </div>
        <div className="mt-2 truncate text-[11px] text-[#77827b]">{bundle.pickupLocation.landmark}</div>
      </div>

      <div className="px-5 pt-4">
        <div className="mb-2 flex items-end justify-between gap-4">
          <div>
            <span className="text-[25px] font-semibold leading-none tracking-[-0.055em] text-[#f2eee5]">{bundle.availableQty}</span>
            <span className="ml-1.5 text-xs text-[#929c95]">{bundle.unit} available</span>
          </div>
          <span className="pb-0.5 text-[11px] text-[#849088]">of {bundle.totalQty}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]" role="progressbar" aria-label={`${bundle.availableQty} ${bundle.unit} available`} aria-valuenow={bundle.availableQty} aria-valuemin={0} aria-valuemax={bundle.totalQty}>
          <div className={`h-full rounded-full transition-all ${share < 25 ? "bg-[#dc8256]" : "bg-gradient-to-r from-[#d98e5e] to-[#e3b17c]"}`} style={{ width: `${share}%` }} />
        </div>
      </div>

      {shelter && (
        <div className="mx-5 mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/[0.055] bg-white/[0.025] px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[#adb6ae]"><BedDouble size={14} /></div>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium text-[#d3d6cf]">{shelter.name}</p>
              <p className="mt-0.5 text-[10px] text-[#818c84]">{shelter.area}</p>
            </div>
          </div>
          {shelter.urgency !== "NORMAL" && (
            <span className={`shrink-0 text-[9px] font-bold uppercase tracking-[0.13em] ${shelter.urgency === "CRITICAL" ? "text-[#ef8a66]" : "text-[#e5ae72]"}`}>
              {shelter.urgency}
            </span>
          )}
        </div>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 px-5 pb-5 pt-4">
        <span className="text-[11px] text-[#78847d]">Picked up by <span className="text-[#b7beb7]">{volunteerName}</span></span>
        <button
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#e69a69] px-3.5 py-2.5 text-xs font-bold text-[#1f1915] shadow-[0_5px_18px_rgba(221,139,91,0.12)] transition hover:bg-[#f0ad7b] disabled:cursor-not-allowed disabled:bg-white/[0.08] disabled:text-[#7f8982] disabled:shadow-none"
          type="button"
          onClick={() => onReserve(bundle)}
          disabled={!isOpen}
        >
          {isOpen ? "Reserve" : "Fully reserved"}
          {isOpen && <ArrowUpRight size={14} />}
        </button>
      </div>
    </article>
  );
}
