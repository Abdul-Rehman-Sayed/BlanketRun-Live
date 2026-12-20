import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { label } from "../dispatch";
import { distance, km, locations, type Point } from "../lib/dispatchEngine";
import type { Bundle, Shelter } from "../types";

interface Props {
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

function fit(map: L.Map, points: Point[]) {
  if (points.length) map.fitBounds(points, { padding: [35,35], maxZoom: 14, animate: false });
  else map.setView([12.97,77.61],11);
}

export default function DispatchMap({bundles, all, shelters, selected, select, origin, reserve, edit, disabled, list}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [revision,setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const pickup = bundles.find(item => item.id === selected);
  const shelter = shelters.find(item => item.id === selected);
  const destination = shelters.find(item => item.id === pickup?.destinationShelterId);
  const point = locations[selected];
  const end = destination && locations[destination.id];
  const points = [...bundles,...shelters].flatMap(item => locations[item.id] ? [locations[item.id]!] : []);
  if (origin) points.push(origin);
  const initial = useRef(points);

  useEffect(() => {
    const instance = L.map(root.current!, {scrollWheelZoom:false, attributionControl:false});
    map.current = instance;
    L.control.attribution({prefix:false}).addTo(instance);
    fit(instance,initial.current);
    instance.on("moveend", () => setRevision(value => value + 1));
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom:19, referrerPolicy:"strict-origin-when-cross-origin", keepBuffer: 1
    }).on("tileerror", () => setFailed(true)).addTo(instance);
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(root.current!);
    return () => { observer.disconnect(); instance.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const group = L.layerGroup().addTo(map.current!);
    const displayedPoints = new Map<string,L.LatLng>();
    const occupied: L.Point[] = [L.point(35,35), L.point(35,78)];
    const instance = map.current!;
    function mark(position: Point, kind: string, title: string, id: string, text: string) {
      const active = id === selected || id === destination?.id;
      const icon = L.divIcon({className: "marker " + kind + (active ? " chosen" : ""),
        html: "<span>" + text + "</span>", iconSize:[34,34]});
      const anchor = instance.latLngToContainerPoint(position);
      let pixel = anchor;
      const size = instance.getSize();
      const inside = (p: L.Point) => p.x >= 22 && p.x <= size.x - 22 && p.y >= 22 && p.y <= size.y - 35;
      const overlaps = () => occupied.some(p => p.distanceTo(pixel) < 56);
      for (let step = 1; step < 100 && (overlaps() || (inside(anchor) && !inside(pixel))); step++) {
        const radius = 66 * Math.ceil(step / 8);
        pixel = anchor.add([radius * Math.cos(step * Math.PI / 4),radius * Math.sin(step * Math.PI / 4)]);
      }
      occupied.push(pixel);
      const displayed = instance.containerPointToLatLng(pixel);
      if (pixel !== anchor) L.polyline([position,displayed],{color:"#526976",weight:1}).addTo(group);
      displayedPoints.set(id,displayed);
      const marker = L.marker(displayed,{icon,title,zIndexOffset:active?500:0}).addTo(group);
      marker.getElement()?.setAttribute("aria-label",title);
      marker.on("click",()=>select(id));
    }
    for (const item of bundles) {
      const pos = locations[item.id];
      if (pos) mark(pos,"stock",item.name + " · " + item.availableQty + " available",item.id,String(Number(item.availableQty)));
    }
    for (const item of shelters) {
      const pos = locations[item.id];
      if (pos) mark(pos,item.urgency,item.name + " · " + label(item.urgency),item.id,item.urgency[0]);
    }
    if (origin) mark(origin,"person","Your location","self","You");
    const from = displayedPoints.get(selected);
    const to = destination && displayedPoints.get(destination.id);
    if (pickup && from && to) {
      L.polyline([from,to],{color:"#086c63",dashArray:"3 5",weight:3}).addTo(group);
    }
    return () => { group.remove(); };
  }, [bundles,shelters,selected,destination,origin,point,end,pickup,select,revision]);

  useEffect(() => {
    const position = selected === "self" ? origin : point;
    if (position && !map.current?.getBounds().contains(position)) map.current?.panTo(position);
  }, [selected, point, origin]);

  return <section className="geo">
    <p>Illustrative Bengaluru locations · Tiles and directions may reveal the viewed area to the provider.</p>
    <div className="legend">
      <span>● Pickup quantity</span><span>N Normal</span><span>H High</span><span>C Critical</span>
      {origin && <span>You</span>}
    </div>
    <select aria-label="Select map point" value={selected} onChange={event=>select(event.target.value)}>
      <option value="">Select map point</option>
      {[...bundles,...shelters].map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      {origin && <option value="self">Your location</option>}
    </select>
    <div className="mapCanvas" ref={root}/>
    {failed && <p role="alert">Map tiles unavailable. <button onClick={list}>Use list</button></p>}
    <div className="mapTools">
      <button onClick={() => fit(map.current!, points)}>Fit all</button>
      <button onClick={() => map.current?.setView(origin ?? [12.97,77.61],12)}>Recenter</button>
    </div>
    {selected && !point && selected !== "self" && <p>Location unavailable for this selection.</p>}
    {pickup && <>
      <h3>{pickup.name} · {pickup.availableQty} available</h3>
      <p>{pickup.pickupLocation.area} · {pickup.pickupWindow} → {destination?.name || "Unassigned"}</p>
      {origin && <p>To pickup · {km(distance(origin,point))}</p>}
      {end && point && <p>Dotted line · Straight-line connection to shelter · {km(distance(point,end))}</p>}
      {reserve && <button className="soft" disabled={disabled || pickup.availableQty <= 0 || pickup.status !== "OPEN"} onClick={() => reserve(pickup)}>Reserve</button>}
    </>}
    {shelter && <>
      <h3>{shelter.name} · {shelter.area}</h3>
      <p>{label(shelter.urgency)} · {shelter.peoplePresent}/{shelter.capacity} people · {shelter.urgencyNote}</p>
      <p>Assigned stock · {all.filter(item => item.destinationShelterId === selected && item.availableQty > 0 && item.status === "OPEN")
        .map(item => item.name + " × " + item.availableQty).join(", ") || "None available"}</p>
      {edit && <button className="soft" disabled={disabled} onClick={() => edit(shelter)}>Update need</button>}
    </>}
    {point && (pickup || shelter) && <a target="_blank" rel="noreferrer" href={"https://www.google.com/maps/dir/?api=1&destination="+point.join(",")}>Directions to demo point ↗</a>}
    {!pickup && !shelter && <p>{selected === "self" ? "Your selected position" : "Choose a pickup or shelter for details."}</p>}
  </section>;
}
