import type { Bundle, Shelter, Urgency } from "../types";

export type Point = [number, number];

export const locations: Record<string, Point | undefined> = {
  "blr-koramangala-fleece-blankets": [12.935, 77.621],
  "blr-indiranagar-winter-kits": [12.978, 77.641],
  "blr-majestic-thermal-layers": [12.976, 77.572],
  "blr-whitefield-quilts": [12.984, 77.752],
  "blr-jayanagar-sleeping-mats": [12.928, 77.583],
  "shelter-majestic-transit": [12.981, 77.58],
  "shelter-koramangala-community": [12.941, 77.627],
  "shelter-shivajinagar-womens": [12.986, 77.605],
  "shelter-whitefield-community": [12.971, 77.749]
};

export function distance(a?: Point, b?: Point) {
  if (!a || !b || ![...a, ...b].every(Number.isFinite)) return undefined;
  const rad = Math.PI / 180;
  const h = Math.sin((a[0] - b[0]) * rad / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((a[1] - b[1]) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function km(value?: number) {
  return value === undefined ? "Unavailable" : value.toFixed(1) + " km";
}

export function matchesStartingArea(startingArea: string | undefined, pickupArea: string) {
  return !!startingArea && (pickupArea + " ").toLowerCase().startsWith(startingArea.toLowerCase() + " ");
}

const urgency: Record<Urgency, number> = { CRITICAL: 1, HIGH: .65, NORMAL: .25 };
const decay = (d?: number) => d === undefined ? undefined : 5 / (5 + d);
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;

export function rankPickups(bundles: Bundle[], shelters: Shelter[], origin?: Point) {
  return bundles.flatMap(bundle => {
    const shelter = shelters.find(item => item.id === bundle.destinationShelterId);
    if (!shelter || !Number.isFinite(urgency[shelter.urgency]) || bundle.status !== "OPEN" ||
        !positive(bundle.availableQty) || !positive(bundle.totalQty) || bundle.availableQty > bundle.totalQty) return [];
    const point = locations[bundle.id];
    const approach = distance(origin, point);
    const leg = distance(point, locations[shelter.id]);
    const combined = approach !== undefined && leg !== undefined ? approach + leg : undefined;
    const occupancy = positive(shelter.capacity) && Number.isFinite(shelter.peoplePresent) && shelter.peoplePresent >= 0
      ? shelter.peoplePresent / shelter.capacity : undefined;
    const inputs = [
      { title: "Urgency", weight: 45, signal: urgency[shelter.urgency] },
      { title: "Distance to pickup", weight: 25, signal: decay(approach) },
      { title: "Stock available", weight: 15, signal: bundle.availableQty / bundle.totalQty },
      { title: "Occupancy", weight: 10, signal: occupancy === undefined ? undefined : Math.min(1, occupancy) },
      { title: "Distance to shelter", weight: 5, signal: decay(leg) }
    ];
    const weight = inputs.reduce((total, input) => total + (input.signal === undefined ? 0 : input.weight), 0);
    const factors = inputs.map(input => ({ ...input, points: (input.signal ?? 0) * input.weight * 100 / weight }));
    const score = Math.min(100, factors.reduce((sum, item) => sum + item.points, 0));
    return [{ bundle, shelter, approach, leg, combined, occupancy, factors, score }];
  }).sort((a,b) => b.score - a.score || a.bundle.id.localeCompare(b.bundle.id));
}

export type Recommendation = ReturnType<typeof rankPickups>[number];
