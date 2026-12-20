import { useId, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { locations, km, type Point, type Recommendation } from "../lib/dispatchEngine";
import { label } from "../dispatch";
import { Modal } from "./Dialogs";

const areas = [
  ["Majestic","blr-majestic-thermal-layers"], ["Gandhi Nagar","shelter-majestic-transit"],
  ["Indiranagar","blr-indiranagar-winter-kits"], ["Koramangala","blr-koramangala-fleece-blankets"],
  ["Jayanagar","blr-jayanagar-sleeping-mats"], ["Shivajinagar","shelter-shivajinagar-womens"],
  ["Whitefield","blr-whitefield-quilts"]
];

export function Location({ change }: { change: (origin?: Point, area?: string) => void }) {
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
      change(locations[event.target.value], event.target.selectedOptions[0]?.text);
    }}>
      <option value="">Starting area</option>
      {area === "gps" && <option value="gps">My location</option>}
      {areas.map(([name,id]) => <option key={id} value={id}>{name}</option>)}
    </select>
    <button onClick={locate}><LocateFixed size={16}/>Use my location</button>
    <small role="status">{message}</small>
  </div>;
}

export function Explanation({result, sameArea}: {result: Recommendation; sameArea: boolean}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const {shelter,occupancy,approach,leg,combined,score,factors} = result;
  let accumulated = 0;
  return <>
    <button className="soft" aria-haspopup="dialog" onClick={() => setOpen(true)}>Why this pickup?</button>
    {open && <Modal titleId={titleId} busy={false} onClose={() => setOpen(false)}>
      <div className="dialog-body scorePanel">
        <h2 id={titleId}>Why this pickup?</h2>
        <p>{result.bundle.name} serves {shelter.name}, which has {label(shelter.urgency).toLowerCase()} urgency
          {occupancy !== undefined && " and " + Math.round(occupancy * 100) + "% occupancy"}. {result.bundle.availableQty} of {result.bundle.totalQty} units are available.</p>
        <strong className="scoreValue">{score.toFixed(1)} <small>/ 100 dispatch score</small></strong>
        {factors.map(factor => {
          const before = Math.round(accumulated * 10);
          accumulated += factor.points;
          const contribution = (Math.round(accumulated * 10) - before) / 10;
          return <div className="scoreFactor" key={factor.title}>
            <div className="line">{factor.title}<span>{factor.signal === undefined ? "Weight redistributed" : contribution.toFixed(1) + " pts"}</span></div>
            <progress aria-label={factor.title + " contribution"} value={contribution} max={100}/>
          </div>;
        })}
        <p>Approximate straight-line distances</p>
        <p>To pickup · {sameArea ? "Same area" : km(approach)}<br/>
          To shelter · {km(leg)}{!sameArea && combined !== undefined && <><br/>Total · {km(combined)}</>}</p>
        <button className="soft" onClick={() => setOpen(false)}>Close</button>
      </div>
    </Modal>}
  </>;
}
