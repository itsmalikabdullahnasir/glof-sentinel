import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LEVELS, type Level } from "../src/game/levels.ts";
import * as rules from "../src/game/rules.ts";
import { makeTerrain, NX, NZ } from "../src/game/terrain.ts";
import { BREACH, STEP, Water } from "../src/game/water.ts";

const [darkut, chatiboi, shisper] = LEVELS;

/** A seed whose first alarm is real, or false. */
function seedFor(level: Level, real: boolean): number {
  for (let seed = 1; seed < 500; seed++) if (rules.newGame(level, seed).alarms[0].real === real) return seed;
  throw new Error("no such seed");
}

/** Plays a round. The plan is asked what to do ten times a second. */
function play(level: Level, seed: number, plan: (g: rules.Game) => void = () => {}): rules.Game {
  const g = rules.newGame(level, seed);
  for (let i = 0; i < 6000 && !g.over; i++) {
    rules.step(g, 0.1);
    if (rules.current(g)) plan(g);
  }
  assert.ok(g.over, "the round ends");
  return g;
}

test("village names and river distances match the data file", () => {
  const data = JSON.parse(readFileSync(new URL("../../data/settlements.json", import.meta.url), "utf-8"));
  for (const level of LEVELS) {
    for (const v of level.villages) {
      const found = data[level.id].find((s: { name: string }) => s.name.startsWith(v.name));
      assert.equal(found?.river_km, v.km, v.name);
    }
  }
});

test("the drawn water reaches each village when the rules say so, and never the high ground", () => {
  for (const level of LEVELS) {
    const land = makeTerrain(level);
    const water = new Water(land);
    const seen = new Map<string, number>();
    const last = Math.max(...level.villages.map((v) => v.arrival)) + 5;
    for (let i = 0; i * STEP < last; i++) {
      const at = i * STEP;
      if (water.open < 1) water.breach(Math.min(Math.max(((at - rules.LEAD) * level.pace) / BREACH, 0), 1));
      water.step(STEP * level.pace);
      level.villages.forEach((v, j) => {
        const home = land.homes[j];
        if (!seen.has(v.id) && water.near(home.x, home.z, 3) > 0.25) seen.set(v.id, at);
      });
      const b = level.bridge;
      if (b && !seen.has("bridge") && water.near(b.x, land.riverZ(b.x), 2) > 0.4) seen.set("bridge", at);
    }
    for (const v of level.villages) {
      assert.ok(Math.abs(seen.get(v.id)! - v.arrival) < 2.5, `${v.id}: ${seen.get(v.id)} not ${v.arrival}`);
    }
    if (level.bridge) assert.ok(Math.abs(seen.get("bridge")! - level.bridge.arrival) < 2.5, `bridge ${seen.get("bridge")}`);
    for (const s of land.safe) assert.equal(water.near(s.x, s.z, 4), 0);
    assert.equal(water.depth.length, NX * NZ);
    assert.ok(!water.depth.some(Number.isNaN));
  }
});

test("without a warning nobody gets up", () => {
  for (const level of LEVELS) {
    const r = rules.result(play(level, seedFor(level, true)));
    assert.equal(r.reached, 0);
    assert.equal(r.percent, 0);
  }
});

test("a good plan gets everyone up, in every valley", () => {
  const one = play(darkut, 1, (g) => {
    rules.call(g, 0);
    rules.sendRunner(g, 3);
    rules.siren(g, 2);
    if (g.villages[0].warned) rules.call(g, 1);
  });
  assert.equal(rules.result(one).percent, 100);

  const two = play(chatiboi, seedFor(chatiboi, true), (g) => {
    rules.call(g, 0);
    rules.sendRunner(g, 1);
    rules.siren(g, 2);
    if (g.villages[0].warned) rules.call(g, 3);
    if (g.villages[3].warned) rules.call(g, 4);
    if (g.villages[3].up === 1) rules.closeBridge(g);
  });
  assert.equal(rules.result(two).percent, 100);

  const three = play(shisper, seedFor(shisper, true), (g) => {
    rules.siren(g, 0);
    rules.siren(g, 3);
    if (g.villages[2].warned) rules.sendRunner(g, 5);
    else rules.sendRunner(g, 2);
    rules.call(g, 0);
    if (g.villages[0].warned === "call") rules.closeBridge(g);
    if (g.bridge.closed) rules.call(g, 1);
    if (g.villages[1].warned) rules.call(g, 4);
  });
  assert.equal(rules.result(three).percent, 100);
});

test("closing the bridge too early leaves people on the wrong side", () => {
  const g = play(chatiboi, seedFor(chatiboi, true), (g) => {
    rules.closeBridge(g);
    rules.call(g, 3);
  });
  const r = rules.result(g);
  assert.equal(r.road!.reached, r.road!.people);
  const late = play(chatiboi, seedFor(chatiboi, true), (g) => {
    if (rules.since(g) > 70) rules.call(g, 3);
    rules.closeBridge(g);
  });
  assert.ok(rules.result(late).villages[3].reached < 140);
});

test("a false alarm that is acted on costs calls and trust, and the real one still comes", () => {
  const seed = seedFor(shisper, false);
  const g = play(shisper, seed, (g) => {
    if (g.alarm === 0) rules.call(g, 0);
  });
  assert.equal(g.alarms.length, 2);
  assert.equal(g.falseWarnings, 1);
  assert.equal(g.villages[0].tired, true);
  assert.equal(g.calls, shisper.calls - 1);
  assert.ok(g.villages[0].cut);
});

test("calling off a real alarm does not stop the water", () => {
  const g = play(darkut, 1, (g) => rules.standDown(g));
  assert.equal(rules.result(g).reached, 0);
  assert.ok(g.events.some((e) => e.kind === "wrong"));
});

test("the shepherd always knows, and asking uses a call", () => {
  for (const real of [true, false]) {
    const g = rules.newGame(chatiboi, seedFor(chatiboi, real));
    while (!rules.current(g)) rules.step(g, 0.1);
    rules.askLookout(g);
    for (let i = 0; i < 65; i++) rules.step(g, 0.1);
    assert.equal(g.calls, chatiboi.calls - 1);
    assert.equal(rules.current(g) !== null, real);
    assert.equal(g.events.some((e) => e.kind === (real ? "real" : "false")), true);
  }
});

test("limits hold: one call at a time, no signal, no second siren, no more calls than there are", () => {
  const g = rules.newGame(darkut, 1);
  rules.call(g, 0);
  assert.equal(g.radio, null); // no alarm yet
  while (!rules.current(g)) rules.step(g, 0.1);
  rules.call(g, 0);
  rules.call(g, 1);
  assert.equal(g.calls, 3);
  assert.equal(rules.whyNotCall(g, 3), "No phone signal");
  assert.equal(rules.whyNotSiren(g, 0), "No siren here");
  rules.siren(g, 2);
  assert.equal(rules.whyNotSiren(g, 2), "Already sounded");
  g.calls = 0;
  g.radio = null;
  assert.equal(rules.whyNotCall(g, 1), "No calls left");
});
