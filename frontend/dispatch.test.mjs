import assert from "node:assert/strict";
import test from "node:test";
import { distance, rankPickups } from "./src/lib/dispatchEngine.ts";
import { active, reassess } from "./src/lib/session.ts";
import { isEscalation } from "./src/dispatch.ts";

const stock = {id:"a", availableQty:4, totalQty:5, status:"OPEN", destinationShelterId:"s"};
const shelter = {id:"s", urgency:"HIGH", version:1, urgencyNote:"Previous note", capacity:0, peoplePresent:3};
const hold = {status:"RESERVED", original:shelter, expiresAt:Date.now()/1000+60};

test("Haversine and absent points", () => {
  assert.ok(Math.abs(distance([0,0],[0,1])-111.195)<.01);
  assert.equal(distance(undefined,[0,0]), undefined);
});
test("Invalid or unavailable inventory is excluded", () => {
  assert.deepEqual(rankPickups([], [shelter]), []);
  assert.deepEqual(rankPickups([stock], []), []);
  for (const availableQty of [0,-1,NaN,6,1.5]) {
    assert.deepEqual(rankPickups([{...stock,availableQty}], [shelter]), []);
  }
});
test("Unknown distances and zero capacity redistribute points, ties use ID", () => {
  const [first] = rankPickups([{...stock,id:"b"},stock],[shelter]);
  assert.equal(first.bundle.id,"a");
  assert.equal(first.occupancy,undefined);
  assert.equal(first.approach,undefined);
  assert.ok(Math.abs(first.score-(45*.65+15*.8)*100/60)<1e-8);
});
test("Urgency and available location influence ranking", () => {
  const choices = [stock,{...stock,id:"b",destinationShelterId:"t"}];
  assert.equal(rankPickups(choices,[shelter,{...shelter,id:"t",urgency:"CRITICAL"}])[0].bundle.id,"b");
  const local = ["blr-whitefield-quilts","blr-majestic-thermal-layers"].map(id=>({...stock,id}));
  assert.equal(rankPickups(local,[shelter],[12.984,77.752])[0].bundle.id,local[0].id);
});
test("All urgency transitions, notes and duplicate refreshes", () => {
  const levels = ["NORMAL","HIGH","CRITICAL"];
  for (const a of levels) for (const b of levels) {
    assert.equal(isEscalation(a,b),levels.indexOf(a)<levels.indexOf(b));
  }
  const next = {...shelter,version:2,urgency:"CRITICAL"};
  const result = reassess(hold,[next]);
  assert.equal(result.change.current.urgency,"CRITICAL");
  const acknowledged = {...result,change:undefined};
  assert.equal(reassess(acknowledged,[next]),acknowledged);
  assert.ok(reassess(acknowledged,[{...next,version:3,urgencyNote:"New note"}]).change);
});
test("Ended holds stop receiving changes", () => {
  const old = {...hold,expiresAt:1};
  assert.equal(active(old),false);
  assert.equal(reassess(old,[{...shelter,version:2,urgency:"NORMAL"}]),old);
});
