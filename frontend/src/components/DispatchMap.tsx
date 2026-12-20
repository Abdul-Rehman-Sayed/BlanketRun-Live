import { useEffect, useId, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Building2, LocateFixed, MapPin, Maximize2, Minimize2, Package, Scan } from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { label } from "../dispatch";
import { distance, km, locations, matchesStartingArea, type Point } from "../lib/dispatchEngine";
import type { Bundle, Shelter } from "../types";

interface Props {
  focusRequest: number;
  startingArea?: string;
  bundles: Bundle[];
  all: Bundle[];
  shelters: Shelter[];
  selected: string;
  select: (id: string) => void;
  origin?: Point;
  reserve?: (bundle: Bundle) => void;
  edit?: (shelter: Shelter) => void;
  disabled: boolean;
  list: () => void;
}

type MarkerKind = "stock" | "person" | Shelter["urgency"];
interface MapPoint {
  id: string;
  point: Point;
  kind: MarkerKind;
  name: string;
  area: string;
  quantity?: number;
}

const center: Point = [12.97, 77.61];
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
const markerIcon = (kind: MarkerKind) => kind === "stock" ? Package : kind === "person" ? MapPin : Building2;
const markerWidth = (point: MapPoint) => point.quantity === undefined ? 34 : Math.max(49, 31 + String(point.quantity).length * 8);

function MarkerContent({ point }: { point: MapPoint }) {
  const Icon = markerIcon(point.kind);
  return <><Icon size={17} aria-hidden="true"/>{point.quantity !== undefined && <span>{point.quantity}</span>}</>;
}

function fit(map: L.Map, points: Point[]) {
  if (points.length) map.fitBounds(points, { padding: [45, 45], maxZoom: 14, animate: false });
  else map.setView(center, 11);
}

interface MapViewProps {
  points: MapPoint[];
  selected: string;
  destination?: string;
  select: Props["select"];
}

function StreetMap({ points, selected, destination, select, onFailure, origin }: MapViewProps & {
  origin?: Point;
  onFailure: () => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  const [ready, setReady] = useState(false);
  const [zoomRevision, setZoomRevision] = useState(0);
  const initialPoints = useRef(points);
  const lastFocus = useRef<string>(undefined);
  useEffect(() => {
    const element = canvas.current!;
    const instance = L.map(element, { scrollWheelZoom: false, attributionControl: false });
    map.current = instance;
    L.control.attribution({ prefix: false }).addTo(instance);
    const layer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution, maxZoom: 19, referrerPolicy: "strict-origin-when-cross-origin", keepBuffer: 1
    });
    let usable = false;
    let failed = false;
    let timeout: number | undefined;
    layer.on("loading", () => {
      usable = failed = false;
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => { if (!usable) onFailure(); }, 12000);
    });
    layer.on("tileload", () => { usable = true; setReady(true); });
    layer.on("tileerror", () => { failed = true; });
    layer.on("load", () => {
      window.clearTimeout(timeout);
      if (failed && !usable) onFailure();
    });
    fit(instance, initialPoints.current.filter(point => point.kind !== "person").map(point => point.point));
    instance.on("zoomend", () => setZoomRevision(value => value + 1));
    layer.addTo(instance);
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    observer.observe(element);
    const frame = requestAnimationFrame(() => instance.invalidateSize({ pan: false }));
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      observer.disconnect();
      instance.remove();
      map.current = null;
      lastFocus.current = undefined;
    };
  }, [onFailure]);

  useEffect(() => {
    const instance = map.current!;
    const group = L.layerGroup().addTo(instance);
    const start = points.find(point => point.id === selected);
    const end = points.find(point => point.id === destination);
    const displayed = new Map<string, L.LatLng>();
    const occupied: { position: L.Point; width: number }[] = [];
    const ordered = [...points].sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
    for (const point of ordered) {
      const active = point.id === selected || point.id === destination;
      const size: [number, number] = [markerWidth(point), 34];
      const anchor = instance.project(point.point);
      let position = anchor;
      const overlaps = () => occupied.some(other =>
        Math.abs(other.position.x - position.x) < (other.width + size[0]) / 2 + 4 &&
        Math.abs(other.position.y - position.y) < 38);
      for (let step = 0; overlaps() && step < 24; step++) {
        const radius = 42 * (1 + Math.floor(step / 8));
        const angle = step * Math.PI / 4;
        position = anchor.add([radius * Math.cos(angle), radius * Math.sin(angle)]);
      }
      occupied.push({ position, width: size[0] });
      const location = instance.unproject(position);
      displayed.set(point.id, location);
      const icon = L.divIcon({
        className: "marker " + point.kind + (active ? " chosen" : ""),
        html: renderToStaticMarkup(<MarkerContent point={point}/>), iconSize: size
      });
      const marker = L.marker(location, { icon, title: point.name, zIndexOffset: active ? 500 : 0 }).addTo(group);
      marker.getElement()?.setAttribute("aria-label", point.name);
      marker.on("click", () => select(point.id));
    }
    const from = displayed.get(selected);
    const to = destination && displayed.get(destination);
    if (from && to) L.polyline([from, to], {
      color: "#086c63", dashArray: "4 7", weight: 3, interactive: false
    }).addTo(group);
    const focus = selected + ":" + (destination ?? "");
    if (start && lastFocus.current !== focus) {
      if (end && !instance.getBounds().pad(-.12).contains(L.latLngBounds([start.point, end.point]))) {
        fit(instance, [start.point, end.point]);
      } else if (!instance.getBounds().pad(-.12).contains(start.point)) {
        instance.panTo(start.point, { animate: false });
      }
    }
    lastFocus.current = focus;
    return () => { group.remove(); };
  }, [points, selected, destination, select, zoomRevision]);

  return <>
    <div className="mapCanvas" ref={canvas}/>
    {!ready && <p className="mapLoading" role="status">Loading street map…</p>}
    <div className="streetTools">
      <button aria-label="Fit dispatch locations" title="Fit dispatch locations" onClick={() =>
        map.current && fit(map.current, points.filter(point => point.kind !== "person").map(point => point.point))}><Scan size={17}/></button>
      <button aria-label="Recenter map" title="Recenter map" onClick={() =>
        map.current?.setView(origin ?? center, 12, { animate: false })}><LocateFixed size={17}/></button>
    </div>
  </>;
}

function AreaOverview({ points, selected, destination, select }: MapViewProps) {
  const grid = useId();
  const locations = points.filter(point => point.kind !== "person");
  if (!locations.length) return <p className="overviewEmpty">No dispatch locations are available.</p>;
  const local = [...locations.map(point => point.point)];
  const west = Math.min(...local.map(point => point[1]));
  const east = Math.max(...local.map(point => point[1]));
  const south = Math.min(...local.map(point => point[0]));
  const north = Math.max(...local.map(point => point[0]));
  const midLat = (north + south) / 2;
  const lonScale = Math.cos(midLat * Math.PI / 180);
  const scale = Math.min(530 / Math.max(.025, (east - west) * lonScale), 230 / Math.max(.025, north - south));
  const project = ([lat, lon]: Point) => [320 + (lon - (east + west) / 2) * lonScale * scale, 160 - (lat - midLat) * scale];
  const visible = points.filter(point => {
    const [x, y] = project(point.point);
    return x > 20 && x < 620 && y > 25 && y < 287;
  });
  const start = visible.find(point => point.id === selected);
  const end = visible.find(point => point.id === destination);
  const from = start && project(start.point);
  const to = end && project(end.point);
  return <svg className="overview" viewBox="0 0 640 320" role="group" aria-label="Dispatch locations by latitude and longitude">
    <defs><pattern id={grid} width={32} height={32} patternUnits="userSpaceOnUse">
      <path d="M 32 0 H 0 V 32" fill="none" stroke="#dce9e6" strokeWidth={1}/>
    </pattern></defs>
    <rect width="100%" height="100%" fill={`url(#${grid})`}/>
    <text x={19} y={25} className="overviewLabel">N ↑</text>
    {from && to && <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke="#086c63" strokeWidth={3} strokeDasharray="4 6"/>}
    {[...visible].sort((a, b) => Number(a.id === selected) - Number(b.id === selected)).map(point => {
      const [x, y] = project(point.point);
      const size = markerWidth(point);
      const active = point.id === selected || point.id === destination;
      return <foreignObject key={point.id} x={x - size / 2} y={y - 17} width={size} height={34}>
        <button className={`marker ${point.kind}${active ? " chosen" : ""}`} aria-label={point.name}
          title={point.name} onClick={() => select(point.id)}><MarkerContent point={point}/></button>
      </foreignObject>;
    })}
    {visible.filter(point => point.kind === "stock").map(point => {
      const [x, y] = project(point.point);
      const name = point.area.replace(/ \d+(?:st|nd|rd|th) Block$/i, "");
      return <text className="overviewLabel" key={point.id} textAnchor="middle" x={Math.max(55, Math.min(585, x))} y={y + 35}>{name}</text>;
    })}
  </svg>;
}

export default function DispatchMap({ bundles, all, shelters, selected, select, origin, startingArea, focusRequest, reserve, edit, disabled, list }: Props) {
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const section = useRef<HTMLElement>(null);
  const onFailure = useMemo(() => () => setFailed(true), []);
  const pickup = all.find(item => item.id === selected);
  const shelter = shelters.find(item => item.id === selected);
  const destination = shelters.find(item => item.id === pickup?.destinationShelterId);
  const point = selected === "self" ? origin : locations[selected];
  const end = destination && locations[destination.id];
  const points = useMemo(() => {
    const visible = pickup && !bundles.some(item => item.id === pickup.id) ? [...bundles, pickup] : bundles;
    const entries: MapPoint[] = [];
    for (const item of visible) {
      const point = locations[item.id];
      if (point) entries.push({ id: item.id, point, kind: "stock", name: `${item.name} · ${item.availableQty} available`,
        quantity: item.availableQty, area: item.pickupLocation.area });
    }
    for (const item of shelters) {
      const point = locations[item.id];
      if (point) entries.push({ id: item.id, point, kind: item.urgency, name: `${item.name} · ${label(item.urgency)}`, area: item.area });
    }
    if (origin) entries.push({ id: "self", point: origin, kind: "person", name: "Starting position", area: "" });
    return entries;
  }, [bundles, pickup, shelters, origin]);
  useEffect(() => {
    if (focusRequest) section.current?.scrollIntoView({ block: "start" });
  }, [focusRequest]);
  const view = { points, selected, destination: destination?.id, select };
  return <section className={`geo${expanded ? " geoExpanded" : ""}`} ref={section} aria-label="Dispatch map">
    <div className="mapHeading">
      <div><h3>Dispatch map</h3><p>Illustrative locations in Bengaluru</p></div>
      <button className="soft" aria-pressed={expanded} onClick={() => {
        setExpanded(value => !value);
        requestAnimationFrame(() => section.current?.scrollIntoView({ block: "start" }));
      }}>{expanded ? <Minimize2 size={16}/> : <Maximize2 size={16}/>} {expanded ? "Collapse map" : "Expand map"}</button>
    </div>
    <select aria-label="Select map point" value={points.some(point => point.id === selected) ? selected : ""} onChange={event => select(event.target.value)}>
      <option value="">Select map point</option>
      {points.map(point => <option key={point.id} value={point.id}>{point.name}</option>)}
    </select>
    <div className={`mapSurface${failed ? " mapFallback" : ""}`}>
      {failed ? <>
        <div className="fallbackHeading"><strong role="status">Area overview · Street map unavailable</strong></div>
        <AreaOverview {...view}/>
        <div className="fallbackActions">
          <button className="soft" onClick={() => setFailed(false)}>Retry map</button>
          <button className="soft" onClick={list}>Return to list</button>
        </div>
      </> : <StreetMap {...view} onFailure={onFailure} origin={origin}/>}
      <div className="legend" aria-label="Map legend">
        <span className="stock"><Package size={14}/>Pickup</span>
        <span className="CRITICAL"><Building2 size={14}/>Critical</span>
        <span className="HIGH"><Building2 size={14}/>High</span>
        <span className="NORMAL"><Building2 size={14}/>Normal</span>
        {origin && <span className="person"><MapPin size={14}/>Start</span>}
      </div>
    </div>
    <div className="mapSelection" aria-live="polite">
      {selected && !point && <p>Location unavailable for this selection.</p>}
      {pickup && <>
        <h3>{pickup.name} · {pickup.availableQty} available</h3>
        <p>{pickup.pickupLocation.area} · {pickup.pickupWindow} → {destination?.name || "Unassigned"}</p>
        {origin && <p>To pickup · {matchesStartingArea(startingArea, pickup.pickupLocation.area) ? "Same area" : `${km(distance(origin, point))} straight line`}</p>}
        {end && point && <p>Dotted line · {km(distance(point, end))} straight line to shelter</p>}
        {reserve && <button className="soft" disabled={disabled || pickup.availableQty <= 0 || pickup.status !== "OPEN"} onClick={() => reserve(pickup)}>Reserve</button>}
      </>}
      {shelter && <>
        <h3>{shelter.name} · {shelter.area}</h3>
        <p>{label(shelter.urgency)} · {shelter.peoplePresent}/{shelter.capacity} people · {shelter.urgencyNote}</p>
        <p>Assigned stock · {all.filter(item => item.destinationShelterId === selected && item.availableQty > 0 && item.status === "OPEN")
          .map(item => item.name + " × " + item.availableQty).join(", ") || "None available"}</p>
        {edit && <button className="soft" disabled={disabled} onClick={() => edit(shelter)}>Update need</button>}
      </>}
      {point && (pickup || shelter) && <a target="_blank" rel="noreferrer" href={"https://www.google.com/maps/dir/?api=1&destination=" + point.join(",")}>Directions to demo point ↗</a>}
      {!pickup && !shelter && <p>{selected === "self" ? "Your selected starting position" : "Choose a pickup or shelter for details."}</p>}
    </div>
  </section>;
}
