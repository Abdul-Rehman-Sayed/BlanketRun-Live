import { useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { locations, km, type Point, type Recommendation } from "../lib/dispatchEngine";
import { label } from "../dispatch";

const areas = [
  ["Majestic","blr-majestic-thermal-layers"], ["Gandhi Nagar","shelter-majestic-transit"],
  ["Indiranagar","blr-indiranagar-winter-kits"], ["Koramangala","blr-koramangala-fleece-blankets"],
  ["Jayanagar","blr-jayanagar-sleeping-mats"], ["Shivajinagar","shelter-shivajinagar-womens"],
  ["Whitefield","blr-whitefield-quilts"]
];

export function Location({ change }: { change: (origin?: Point) => void }) {
  const [area,setArea] = useState("");
  const [message,setMessage] = useState("");
  const token = useRef(0);
  function locate() {
    if (!navigator.geolocation) return setMessage("Location unsupported. Choose an area.");
    const id = ++token.current;
    setMessage("Locating…");
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (id !== token.current) return;
      change([coords.latitude,coords.longitude]);
      setArea("gps");
      setMessage("");
    }, error => {
      if (id === token.current) setMessage(error.code === 1 ? "Permission denied. Choose an area." : "GPS unavailable. Choose an area.");
    }, {timeout:10000});
  }
  return <div className="location">
    <select aria-label="Starting area" value={area} onChange={event => {
      token.current++;
      setMessage("");
      setArea(event.target.value);
      change(locations[event.target.value]);
    }}>
      <option value="">Starting area</option>
      {area === "gps" && <option value="gps">My location</option>}
      {areas.map(([name,id]) => <option key={id} value={id}>{name}</option>)}
    </select>
    <button onClick={locate}><LocateFixed size={16}/>Use my location</button>
    <small role="status">{message}</small>
  </div>;
}

export function Explanation({result}: {result: Recommendation}) {
  const {shelter,occupancy,approach,leg,combined,score,factors} = result;
  return <details className="why">
    <summary>Why this pickup?</summary>
    <p>{label(shelter.urgency)} urgency{occupancy !== undefined && " · " + Math.round(occupancy*100) + "% occupancy"} · {result.bundle.availableQty} of {result.bundle.totalQty} available</p>
    <p>Straight line · To pickup {km(approach)} · To shelter {km(leg)} · Total {km(combined)}</p>
    <b>Dispatch score · {score.toFixed(1)}/100</b>
    {factors.map(f => <div className="line" key={f.title}>{f.title} ({f.weight}%)
      <span>{f.signal === undefined ? "Weight redistributed" : f.points.toFixed(1) + " pts"}</span></div>)}
  </details>;
}
