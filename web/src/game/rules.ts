// The rules of "The valley below". No drawing, no clock of its own and no randomness beyond the
// seed, so a round can be replayed and tested.
import type { Level, Village } from "./levels.ts";
import { random } from "./terrain.ts";

export const CALL_TIME = 5; // seconds on the radio for one call
export const LOOKOUT_TIME = 6;
export const GAUGE_TIME = 4;
export const SATELLITE_TIME = 8;
export const SIREN_PACE = 0.55; // many people wait to see what a siren means
export const TIRED_PACE = 0.72; // and fewer hurry after an alarm that was not true
export const LONG_WAY_PACE = 0.35; // round by the old path, when the bridge is closed
export const RUNNER_SPEED = 1.9; // cells of the drawn valley per second
export const FALSE_ALARM_ENDS = 34; // seconds until a false alarm proves itself false
export const QUIET = 9; // seconds between a false alarm and the next one
export const LEAD = 8; // seconds from the first alarm until the dam gives way
export const STORY_MINUTES = 0.5; // minutes in the story for each second of play

export type Reason = "call" | "siren" | "runner";
export type GaugeAnswer = "surge" | "spike" | "lost";
export type SkyAnswer = "full" | "low" | "hidden";
export type LookoutAnswer = "outburst" | "calm";

export type Alarm = {
  real: boolean;
  at: number;
  /** What each check will say, fixed when the alarm starts. */
  gauge: GaugeAnswer;
  sky: SkyAnswer;
  /** What the player has asked for: seconds until the answer, 0 once it is in. */
  checks: { gauge?: number; sky?: number; lookout?: number };
};

export type VillageState = {
  /** Share of the people on high ground, 0 to 1. */
  up: number;
  warned: Reason | null;
  /** Seconds after the current alarm. */
  warnedAt: number | null;
  tired: boolean;
  sirenUsed: boolean;
  /** Set when the water comes: nobody else gets up after that. */
  cut: boolean;
};

export type Event = { at: number; kind: string; text: string; village?: number };

export type Game = {
  level: Level;
  time: number;
  alarms: Alarm[];
  /** Which alarm is on, or -1 in the quiet between two. */
  alarm: number;
  nextAlarm: number;
  calls: number;
  /** One radio, one conversation at a time. */
  radio: { to: number | "bridge" | "lookout"; left: number; length: number } | null;
  runner: { x: number; to: number | null };
  villages: VillageState[];
  bridge: { closed: boolean; closedAt: number | null; cut: boolean };
  /** The player knows whether the present alarm is real. */
  known: boolean;
  falseWarnings: number;
  events: Event[];
  over: boolean;
};

export function newGame(level: Level, seed: number): Game {
  const next = random(seed);
  const make = (real: boolean): Alarm => {
    const lost = next() < 0.35;
    const sky = next();
    return {
      real,
      at: 0,
      gauge: lost ? "lost" : real ? "surge" : "spike",
      sky: sky < 0.25 ? "hidden" : real || sky < 0.5 ? "full" : "low",
      checks: {},
    };
  };
  const alarms = next() < level.falseFirst ? [make(false), make(true)] : [make(true)];
  return {
    level,
    time: 0,
    alarms,
    alarm: -1,
    nextAlarm: 3,
    calls: level.calls,
    radio: null,
    runner: { x: level.villages[level.runnerAt].x, to: null },
    villages: level.villages.map(() => ({
      up: 0,
      warned: null,
      warnedAt: null,
      tired: false,
      sirenUsed: false,
      cut: false,
    })),
    bridge: { closed: false, closedAt: null, cut: false },
    known: false,
    falseWarnings: 0,
    events: [],
    over: false,
  };
}

export const current = (g: Game): Alarm | null => g.alarms[g.alarm] ?? null;
/** Seconds since the present alarm went off. */
export const since = (g: Game) => (current(g) ? g.time - current(g)!.at : 0);
/** Seconds until the water would be at a place, if the alarm is real. */
export const until = (g: Game, arrival: number) => arrival - since(g);

function note(g: Game, kind: string, text: string, village?: number) {
  g.events.push({ at: g.time, kind, text, village });
}

export type Block = string | null; // why an action is not possible, or null

export function whyNotCall(g: Game, i: number): Block {
  const v = g.level.villages[i];
  const s = g.villages[i];
  if (!current(g)) return "No alarm";
  if (s.cut) return "The water is here";
  if (v.noSignal) return "No phone signal";
  if (s.warned && s.warned !== "siren") return "Already warned";
  if (g.radio) return "The radio is in use";
  if (g.calls < 1) return "No calls left";
  return null;
}

export function whyNotSiren(g: Game, i: number): Block {
  const s = g.villages[i];
  if (!current(g)) return "No alarm";
  if (!g.level.villages[i].siren) return "No siren here";
  if (s.cut) return "The water is here";
  if (s.sirenUsed) return "Already sounded";
  if (s.warned) return "Already warned";
  return null;
}

export function whyNotRunner(g: Game, i: number): Block {
  const s = g.villages[i];
  if (!current(g)) return "No alarm";
  if (s.cut) return "The water is here";
  if (s.warned && s.warned !== "siren") return "Already warned";
  if (g.runner.to !== null) return "The runner is on the way";
  return null;
}

export function whyNotBridge(g: Game): Block {
  if (!current(g)) return "No alarm";
  if (g.bridge.cut) return "The water is here";
  if (g.bridge.closed) return "Closed";
  if (g.radio) return "The radio is in use";
  if (g.calls < 1) return "No calls left";
  return null;
}

export function whyNotLookout(g: Game): Block {
  const a = current(g);
  if (!a) return "No alarm";
  if (a.checks.lookout !== undefined) return "Asked";
  if (g.radio) return "The radio is in use";
  if (g.calls < 1) return "No calls left";
  return null;
}

export const runnerTime = (g: Game, i: number) =>
  Math.abs(g.level.villages[i].x - g.runner.x) / RUNNER_SPEED + 2;

function dial(g: Game, to: number | "bridge" | "lookout", length: number) {
  g.calls--;
  g.radio = { to, left: length, length };
}

export function call(g: Game, i: number) {
  if (whyNotCall(g, i)) return;
  dial(g, i, CALL_TIME);
  note(g, "dial", `Calling ${g.level.villages[i].name}.`, i);
}
export function closeBridge(g: Game) {
  if (whyNotBridge(g)) return;
  dial(g, "bridge", CALL_TIME);
  note(g, "dial", "Calling the guards at the bridge.");
}
export function askLookout(g: Game) {
  if (whyNotLookout(g)) return;
  dial(g, "lookout", LOOKOUT_TIME);
  current(g)!.checks.lookout = LOOKOUT_TIME;
  note(g, "dial", "Calling the shepherd near the lake.");
}
export function siren(g: Game, i: number) {
  if (whyNotSiren(g, i)) return;
  g.villages[i].sirenUsed = true;
  warn(g, i, "siren");
}
export function sendRunner(g: Game, i: number) {
  if (whyNotRunner(g, i)) return;
  g.runner.to = i;
  note(g, "run", `The runner sets off for ${g.level.villages[i].name}.`, i);
}
export function readGauge(g: Game) {
  const a = current(g);
  if (a && a.checks.gauge === undefined) a.checks.gauge = GAUGE_TIME;
}
export function askSatellite(g: Game) {
  const a = current(g);
  if (a && a.checks.sky === undefined) a.checks.sky = SATELLITE_TIME;
}

/** The player decides the alarm is false. If it is not, nothing stops the water. */
export function standDown(g: Game) {
  const a = current(g);
  if (!a || g.known) return;
  if (a.real) {
    note(g, "wrong", "The shepherd calls you: the water is on its way. This alarm is real.");
    g.known = true;
  } else endFalse(g, "You called it off. The alarm was false.");
}

const HOW: Record<Reason, string> = {
  call: "answers the call. People start to walk up.",
  siren: "hears the siren. Some people go, others wait to see.",
  runner: "is warned by the runner. People start to walk up.",
};

function warn(g: Game, i: number, by: Reason) {
  const s = g.villages[i];
  s.warned = by;
  s.warnedAt ??= since(g);
  note(g, by, `${g.level.villages[i].name} ${HOW[by]}`, i);
}

function endFalse(g: Game, text: string) {
  g.villages.forEach((s) => {
    if (s.warned) {
      s.tired = true;
      g.falseWarnings++;
    }
    s.warned = null;
    s.warnedAt = null;
  });
  if (g.radio && g.radio.to !== "lookout") g.radio = null;
  g.runner.to = null;
  g.bridge.closed = false;
  g.bridge.closedAt = null;
  note(g, "false", g.falseWarnings ? `${text} People walk home tired.` : text);
  g.alarm = -1;
  g.known = false;
  g.nextAlarm = g.time + QUIET;
}

export function pace(g: Game, v: Village, s: VillageState): number {
  let p = 1 / g.level.climb;
  if (s.warned === "siren") p *= SIREN_PACE;
  if (s.tired) p *= TIRED_PACE;
  if (v.overBridge && (g.bridge.closed || g.bridge.cut)) p *= LONG_WAY_PACE;
  return p;
}

/** Moves the round on. Call it often, with small steps. */
export function step(g: Game, dt: number) {
  if (g.over) return;
  g.time += dt;
  const { level } = g;
  if (g.alarm < 0) {
    for (const s of g.villages) s.up = Math.max(s.up - dt / 12, 0);
    if (g.time < g.nextAlarm) return;
    const which = g.alarms.findIndex((a) => a.at === 0);
    g.alarm = which;
    g.alarms[which].at = g.time;
    note(g, "alarm", "The river gauge below the lake has sent an alarm.");
    return;
  }
  const a = current(g)!;
  const passed = since(g);

  for (const key of ["gauge", "sky"] as const) {
    const left = a.checks[key];
    if (left) {
      a.checks[key] = Math.max(left - dt, 0);
      if (a.checks[key] === 0) note(g, key, ANSWERS[key === "gauge" ? a.gauge : a.sky]);
    }
  }
  if (g.radio) {
    g.radio.left -= dt;
    if (g.radio.left <= 0) {
      const { to } = g.radio;
      g.radio = null;
      if (to === "lookout") {
        a.checks.lookout = 0;
        g.known = true;
        if (a.real) note(g, "real", ANSWERS.outburst);
        else {
          endFalse(g, ANSWERS.calm);
          return;
        }
      } else if (to === "bridge") {
        if (!g.bridge.cut) {
          g.bridge.closed = true;
          g.bridge.closedAt = passed;
          note(g, "bridge", "The bridge is closed. The road is clear.");
        }
      } else if (!g.villages[to].cut) warn(g, to, "call");
    }
  }
  if (g.runner.to !== null) {
    const goal = level.villages[g.runner.to].x;
    const gap = goal - g.runner.x;
    const move = RUNNER_SPEED * dt;
    if (Math.abs(gap) > move) g.runner.x += Math.sign(gap) * move;
    else {
      const i = g.runner.to;
      g.runner.x = goal;
      g.runner.to = null;
      if (!g.villages[i].cut && (!g.villages[i].warned || g.villages[i].warned === "siren")) warn(g, i, "runner");
    }
  }

  level.villages.forEach((v, i) => {
    const s = g.villages[i];
    if (s.cut) return;
    if (s.warned) s.up = Math.min(s.up + pace(g, v, s) * dt, 1);
    if (a.real && passed >= v.arrival) {
      s.cut = true;
      g.known = true;
      note(g, "water", s.up >= 0.995 ? `The water is at ${v.name}. Everyone is up.` : `The water is at ${v.name}.`, i);
    }
  });
  if (level.bridge && a.real && !g.bridge.cut && passed >= level.bridge.arrival) {
    g.bridge.cut = true;
    note(g, "water", g.bridge.closed ? "The bridge is gone. Nobody was on it." : "The bridge is gone. It was still open.");
  }
  if (!a.real && passed >= FALSE_ALARM_ENDS) {
    endFalse(g, "No water came. The alarm was false.");
    return;
  }
  const last = Math.max(...level.villages.map((v) => v.arrival));
  if (a.real && passed >= last + 5) g.over = true;
}

export const ANSWERS: Record<GaugeAnswer | SkyAnswer | LookoutAnswer, string> = {
  surge: "The gauge shows the river rising fast, and still rising.",
  spike: "The gauge jumped once, then went back to normal.",
  lost: "The gauge has gone silent. It may be broken, or washed away.",
  full: "The last picture shows a very full lake. It cannot show what happened since.",
  low: "The last picture shows a small lake, with little water to lose.",
  hidden: "The last picture shows only cloud.",
  outburst: "The shepherd shouts over the noise: the dam is gone, the water is coming.",
  calm: "The shepherd says the lake is still. A falling rock hit the gauge.",
};

export type Result = {
  people: number;
  reached: number;
  /** 0 to 100, rounded down so that 100 means everyone. */
  percent: number;
  villages: {
    name: string;
    people: number;
    reached: number;
    by: Reason | null;
    warnedAt: number | null;
    arrival: number;
  }[];
  road: { people: number; reached: number } | null;
  falseWarnings: number;
  callsLeft: number;
};

export function result(g: Game): Result {
  const villages = g.level.villages.map((v, i) => {
    const s = g.villages[i];
    return {
      name: v.name,
      people: v.people,
      reached: s.up >= 0.995 ? v.people : Math.floor(v.people * s.up),
      by: s.warned,
      warnedAt: s.warnedAt,
      arrival: v.arrival,
    };
  });
  const b = g.level.bridge;
  const road = b ? { people: b.travellers, reached: g.bridge.closed ? b.travellers : 0 } : null;
  const all = road ? [...villages, road] : villages;
  const people = all.reduce((sum, v) => sum + v.people, 0);
  const reached = all.reduce((sum, v) => sum + v.reached, 0);
  return {
    people,
    reached,
    percent: Math.floor((reached / people) * 100),
    villages,
    road,
    falseWarnings: g.falseWarnings,
    callsLeft: g.calls,
  };
}
