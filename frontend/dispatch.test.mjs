import assert from "node:assert/strict";
import test from "node:test";
import { distance, rankPickups } from "./src/lib/dispatchEngine.ts";
import { active, loadHolds, reassess } from "./src/lib/session.ts";
import { remainingSeconds, reservationTime } from "./src/lib/time.ts";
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

test("Reservation timestamps display in IST for ISO strings and Unix timestamps", () => {
  const iso = "2026-12-20T06:45:00.000Z";
  const epoch = Date.parse(iso);
  for (const value of [iso, epoch, epoch / 1000, String(epoch / 1000)]) {
    assert.equal(reservationTime(value), "Reserved at 12:15 PM · 20 Dec");
  }
  assert.equal(reservationTime("2026-12-20T21:30:00Z"), "Reserved at 3:00 AM · 21 Dec");
  for (const value of [undefined, null, "", "Invalid Date", "2026-13-20T12:00:00Z", "2026-02-30T12:00:00Z", NaN]) {
    assert.equal(reservationTime(value), undefined);
  }
});

test("Legacy session records keep their expiry independently of the reservation time", () => {
  const expiry = Date.parse("2026-12-20T07:00:00Z");
  globalThis.sessionStorage = { getItem: () => JSON.stringify([
    null, { id: "missing-time", expiresAt: expiry / 1000 },
    { id: "malformed-time", createdAt: "bad", expiresAt: expiry }
  ]) };
  try {
    const legacy = loadHolds();
    assert.equal(legacy.length, 2);
    for (const item of legacy) {
      assert.equal(reservationTime(item.createdAt), undefined);
      assert.equal(remainingSeconds(item.expiresAt, expiry - 299_500), 300);
      assert.equal(remainingSeconds(item.expiresAt, expiry), 0);
    }
    assert.equal(remainingSeconds("bad", expiry), 0);
  } finally {
    delete globalThis.sessionStorage;
  }
});
