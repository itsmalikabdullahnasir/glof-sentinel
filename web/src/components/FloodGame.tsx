"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Vec } from "@/game/math";
import { Sound } from "@/game/sound";
import { dryHomes, isOver, type Level, mayBuild, run, stars, total, used, wetHamlets } from "@/flood/rules";
import { FloodScene } from "@/flood/scene";
import { dryOut, fillPits, makeSim, pour, release, shape, type Sim, standing, step, stepTime } from "@/flood/sim";
import { type Grid, heightAt, hidden, type Land, meet, readHeights } from "@/land/grid";
import type { Camera } from "@/land/scene";
import { file } from "@/lib/site";

export type FloodLake = { slug: string; name: string; land: Pick<Land, "km" | "spot">; level: Level };
type Mode = "save" | "pour";
type Tool = "look" | "wall" | "dig" | "water";
type Phase = "plan" | "flood" | "end";
type Result = { dry: number; stars: number; first: number | null };

const KEY = "glof-flood-best";
const SPEED = 80; // seconds of flood in one second of play
const SPRING = 2500; // cubic metres a second from a finger
const button = "min-h-11 cursor-pointer rounded-md border border-milk/40 px-4 py-2 hover:border-white aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-ink disabled:cursor-default disabled:opacity-45";

const picture = (src: string) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = fail;
    image.src = src;
  });

export function FloodGame({ lakes }: { lakes: FloodLake[] }) {
  const [here, setHere] = useState(0);
  const [mode, setMode] = useState<Mode>("save");
  const [best, setBest] = useState<Record<string, number>>({});
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows the best results
    try { setBest(JSON.parse(localStorage.getItem(KEY) ?? "{}")); } catch {}
  }, []);
  const won = useCallback((slug: string, n: number) => {
    setBest((old) => {
      const next = { ...old, [slug]: Math.max(old[slug] ?? 0, n) };
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);
  const lake = lakes[here];
  const go = (i: number) => { setHere(i); document.getElementById("flood")?.scrollIntoView({ block: "start" }); };
  return (
    <>
      <Stage key={`${lake.slug} ${mode}`} lake={lake} mode={mode} onMode={setMode} onWon={won} onNext={() => go((here + 1) % lakes.length)} next={lakes[(here + 1) % lakes.length].name} />
      <section className="mx-auto mt-12 max-w-6xl px-4 sm:px-6">
        <h2 className="text-2xl font-bold">Pick a valley</h2>
        <p className="mt-2 text-muted">The first ones are the easiest.</p>
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {lakes.map((l, i) => (
            <li key={l.slug}>
              <button type="button" onClick={() => go(i)} aria-current={i === here ? "true" : undefined} className="group block w-full cursor-pointer overflow-hidden rounded-lg bg-ink text-left text-white aria-[current]:outline-3 aria-[current]:outline-offset-2 aria-[current]:outline-lake">
                {/* eslint-disable-next-line @next/next/no-img-element -- static export, already sized */}
                <img src={file(`land/${l.slug}-small.webp`)} alt="" width={256} height={192} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                <span className="block px-3 pt-2 leading-snug">{l.name}</span>
                <span className="block px-3 pb-2.5"><Stars n={best[l.slug] ?? 0} /></span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Stars({ n, big }: { n: number; big?: boolean }) {
  return (
    <span role="img" aria-label={`${n} of 3 stars`} className={`flex gap-1 ${big ? "mt-1" : ""}`}>
      {[1, 2, 3].map((i) => (
        <svg key={i} viewBox="0 0 20 20" className={big ? "size-8" : "size-4"} aria-hidden="true">
          <path d="m10 1.6 2.6 5.4 5.9.8-4.3 4.1 1 5.9L10 15l-5.2 2.8 1-5.9L1.5 7.8l5.9-.8z" fill={i <= n ? "#f6b93b" : "none"} stroke={i <= n ? "#f6b93b" : "#9fb0b3"} strokeWidth="1.4" />
        </svg>
      ))}
    </span>
  );
}

type Play = {
  sim: Sim; grid: Grid; scene: FloodScene; camera: Camera; goal: { yaw: number; pitch: number; distance: number };
  mud: Float32Array | null; phase: Phase; owed: number; spring: number | null; cell: number; stroke: number | null; taking: boolean; dirty: boolean; wet: string;
};

function Stage({ lake, mode, onMode, onWon, onNext, next }: { lake: FloodLake; mode: Mode; onMode: (m: Mode) => void; onWon: (slug: string, stars: number) => void; onNext: () => void; next: string }) {
  const { level, land, slug, name } = lake;
  const saving = mode === "save";
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const play = useRef<Play | null>(null);
  const sound = useRef<Sound | null>(null);
  const fingers = useRef(new Map<number, [number, number]>());
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [phase, setPhase] = useState<Phase>("plan");
  const [tool, setTool] = useState<Tool>(saving ? "wall" : "water");
  const [earth, setEarth] = useState(level.earth);
  const [clock, setClock] = useState({ minutes: 0, dry: total(level), water: 0 });
  const [tries, setTries] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [loud, setLoud] = useState(false);
  const [note, setNote] = useState("");
  const all = total(level);

  useEffect(() => {
    let gone = false, frame = 0;
    let scene: FloodScene | null = null;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    Promise.all([picture(file(`land/${slug}.png`)), picture(file(`land/${slug}.webp`))])
      .then(([heights, photo]) => {
        if (gone || !canvas.current) return;
        const n = heights.width;
        const paper = document.createElement("canvas");
        paper.width = paper.height = n;
        const c = paper.getContext("2d", { willReadFrequently: true })!;
        c.drawImage(heights, 0, 0);
        const grid = readHeights(c.getImageData(0, 0, n, n).data, n, land.km);
        scene = new FloodScene(canvas.current, grid, photo);
        const sim = makeSim(fillPits(grid.up.map((v) => v / grid.unit), n), n, (land.km * 1000) / (n - 1));
        const spot = (k: number): Vec => {
          const [x, z] = [((k % n) / (n - 1)) * 2 - 1, (Math.floor(k / n) / (n - 1)) * 2 - 1];
          return [x, heightAt(grid, x, z), z];
        };
        const points = [level.source, ...level.hamlets.map((h) => h.at)].map(spot);
        const middle = [0, 1, 2].map((a) => (Math.min(...points.map((p) => p[a])) + Math.max(...points.map((p) => p[a]))) / 2) as Vec;
        const reach = Math.max(...points.map((p) => Math.hypot(p[0] - middle[0], p[2] - middle[2])));
        const distance = 0.45 + reach * 2.15;
        // The side from which most of the homes can be seen.
        let view = { yaw: 0.5, pitch: 0.8, distance }, seen = -1;
        for (const pitch of [0.72, 0.9]) for (let i = 0; i < 16; i++) {
          const yaw = (i * Math.PI) / 8, flat = Math.cos(pitch) * distance;
          const eye: Vec = [middle[0] + Math.sin(yaw) * flat, middle[1] + Math.sin(pitch) * distance, middle[2] + Math.cos(yaw) * flat];
          const free = points.filter((p) => !hidden(grid, eye, [p[0], p[1] + 0.012, p[2]])).length;
          if (free > seen) [view, seen] = [{ yaw, pitch, distance }, free];
        }
        const p: Play = (play.current = {
          sim, grid, scene, goal: view, camera: { ...view, distance: calm ? distance : distance + 1.1, yaw: view.yaw - (calm ? 0 : 0.7), at: middle },
          mud: null, phase: "plan", owed: 0, spring: null, cell: level.source, stroke: null, taking: false, dirty: true, wet: "",
        });
        scene.setMade(sim);
        if (saving) scene.setHouses(level.hamlets, sim);
        setState("ready");
        let before = performance.now(), told = 0;
        const tick = (now: number) => {
          frame = requestAnimationFrame(tick);
          if (document.hidden || !scene) return;
          const dt = Math.min((now - before) / 1000, 0.05);
          before = now;
          const running = saving ? p.phase === "flood" : true;
          if (running) {
            p.owed += dt * SPEED;
            for (let i = 0; i < 6 && p.owed > 0; i++) {
              if (saving) p.owed -= run(sim, level);
              else {
                const t = stepTime(sim);
                if (p.spring !== null) pour(sim, p.spring, SPRING * t);
                step(sim, t);
                p.owed -= t;
              }
            }
            p.owed = Math.min(p.owed, 4);
            p.dirty = true;
            if (saving) {
              const wet = wetHamlets(sim, level).join();
              if (wet !== p.wet) { p.wet = wet; scene.setHouses(level.hamlets, sim); }
              if (isOver(sim, level)) {
                p.phase = "end";
                const dry = dryHomes(sim, level), got = stars(dry, level.without, all);
                const firsts = level.hamlets.map((h) => sim.since[h.at]).filter((t) => t >= 0);
                setPhase("end");
                setResult({ dry, stars: got, first: firsts.length ? Math.round(Math.min(...firsts) / 60) : null });
                onWon(slug, got);
              }
            }
            if (now - told > 200) {
              told = now;
              setClock({ minutes: Math.floor(sim.time / 60), dry: dryHomes(sim, level), water: standing(sim) / 1e6 });
              const strength = saving ? release(level.volume, level.lasts, sim.time - 240) / ((2 * level.volume) / level.lasts) : p.spring !== null ? 0.7 : 0.15;
              sound.current?.roar(strength);
            }
          }
          if (p.dirty) { scene.setWater(sim, p.mud); p.dirty = false; }
          const [cam, want] = [p.camera, p.goal], ease = 1 - Math.exp(-dt * (calm ? 60 : 4));
          cam.yaw += (want.yaw - cam.yaw) * ease;
          cam.pitch += (want.pitch - cam.pitch) * ease;
          cam.distance += (want.distance - cam.distance) * ease;
          scene.draw(cam, now / 1000);
          const taken: [number, number][] = [];
          for (const tag of labels.current?.children ?? []) {
            const el = tag as HTMLElement, k = Number(el.dataset.at), at = spot(k);
            const xy = scene.project([at[0], at[1] + 0.014, at[2]]);
            const show = xy && !hidden(grid, scene.eye, [at[0], at[1] + 0.02, at[2]]);
            el.style.opacity = show ? "1" : "0";
            if (el.dataset.home) el.dataset.lost = String(sim.most[k] > 0.3);
            if (!xy) continue;
            // A longer stem lifts a sign above the ones that are already there.
            let lift = 0;
            while (show && lift < 140 && taken.some(([a, b]) => Math.abs(a - xy[0]) < 84 && Math.abs(b - (xy[1] - lift)) < 27)) lift += 9;
            if (show) taken.push([xy[0], xy[1] - lift]);
            el.style.setProperty("--stem", `${16 + lift}px`);
            el.style.transform = `translate(${xy[0].toFixed(1)}px, ${xy[1].toFixed(1)}px)`;
          }
        };
        frame = requestAnimationFrame(tick);
      })
      .catch(() => !gone && setState("failed"));
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      sound.current?.close();
      sound.current = null;
      scene?.destroy();
      play.current = null;
    };
  }, [slug, land, level, saving, all, onWon]);

  const move = (yaw: number, pitch: number, zoom = 1) => {
    const p = play.current;
    if (!p) return;
    p.goal = { yaw: p.goal.yaw + yaw, pitch: Math.min(1.5, Math.max(0.15, p.goal.pitch + pitch)), distance: Math.min(4.5, Math.max(0.35, p.goal.distance * zoom)) };
  };

  /** Builds, digs or takes back one piece. */
  const work = (k: number, start: boolean) => {
    const p = play.current;
    if (!p || (tool !== "wall" && tool !== "dig") || p.phase === "end") return;
    const how = tool === "wall" ? 1 : -1;
    if (start) p.taking = p.sim.made[k] === how;
    if (p.taking) { if (p.sim.made[k] !== how) return; shape(p.sim, k, 0); }
    else {
      if (p.sim.made[k] === how) return;
      if (!mayBuild(p.sim, saving ? level : { ...level, hamlets: [] }, k)) return;
      if (saving && p.sim.made[k] === 0 && used(p.sim) >= level.earth) return setNote("No earth left. Tap a piece to take it back.");
      if (!shape(p.sim, k, how)) return;
    }
    setNote("");
    p.scene.setMade(p.sim);
    p.dirty = true;
    setEarth(level.earth - used(p.sim));
  };
  /** From the last piece to this one without gaps. */
  const drag = (k: number) => {
    const p = play.current!;
    const n = p.sim.n, from = p.stroke;
    if (from === null) work(k, true);
    else if (from !== k) {
      const [x0, y0, x1, y1] = [from % n, Math.floor(from / n), k % n, Math.floor(k / n)];
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      if (steps < 40) for (let i = 1; i <= steps; i++) work(Math.round(y0 + ((y1 - y0) * i) / steps) * n + Math.round(x0 + ((x1 - x0) * i) / steps), false);
    }
    p.stroke = k;
  };
  const under = (e: React.PointerEvent): number | null => {
    const p = play.current;
    if (!p) return null;
    const box = e.currentTarget.getBoundingClientRect();
    const hit = meet(p.grid, p.scene.eye, p.scene.through(e.clientX - box.left, e.clientY - box.top, p.camera.at));
    if (!hit) return null;
    const n = p.sim.n, k = Math.round(((hit[1] + 1) / 2) * (n - 1)) * n + Math.round(((hit[0] + 1) / 2) * (n - 1));
    point(k);
    return k;
  };
  const point = (k: number) => {
    const p = play.current!;
    const n = p.sim.n;
    p.cell = k;
    p.scene.setCursor(((k % n) / (n - 1)) * 2 - 1, (Math.floor(k / n) / (n - 1)) * 2 - 1, tool !== "look");
  };

  const down = (e: React.PointerEvent) => {
    const p = play.current;
    if (!p) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.current.size > 1) { p.stroke = p.spring = null; return; }
    if (tool === "look" || e.button === 2) return;
    const k = under(e);
    if (k === null) return;
    if (tool === "water") p.spring = k;
    else { p.stroke = null; drag(k); }
  };
  const moved = (e: React.PointerEvent) => {
    const p = play.current;
    if (!p) return;
    const old = fingers.current.get(e.pointerId);
    if (!old) { if (tool !== "look" && e.pointerType === "mouse") under(e); return; }
    const other = [...fingers.current].find(([id]) => id !== e.pointerId);
    if (other) {
      const [x, y] = other[1];
      move((old[0] - e.clientX) * 0.003, (e.clientY - old[1]) * 0.0025, Math.hypot(old[0] - x, old[1] - y) / Math.max(20, Math.hypot(e.clientX - x, e.clientY - y)));
    } else if (tool === "look" || e.buttons === 2) move((old[0] - e.clientX) * 0.006, (e.clientY - old[1]) * 0.005);
    else {
      const k = under(e);
      if (k !== null) { if (tool === "water") p.spring = k; else drag(k); }
    }
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
  };
  const up = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (play.current) play.current.spring = play.current.stroke = null;
  };
  const key = (e: React.KeyboardEvent) => {
    const p = play.current;
    const ways: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!p) return;
    const way = ways[e.key];
    if (way && tool === "look") move(way[0] * 0.12, way[1] * -0.08);
    else if (way) {
      // Up on the keyboard is away from the camera.
      const turn = Math.round(p.goal.yaw / (Math.PI / 2)), n = p.sim.n;
      let [x, y] = way;
      for (let i = 0; i < ((turn % 4) + 4) % 4; i++) [x, y] = [y, -x];
      const [i, j] = [(p.cell % n) + x, Math.floor(p.cell / n) + y];
      if (i > 0 && j > 0 && i < n - 1 && j < n - 1) point(j * n + i);
    } else if (e.key === "Enter" || e.key === " ") {
      if (tool === "water") p.spring = p.spring === null ? p.cell : null;
      else work(p.cell, true);
    } else if (e.key === "+" || e.key === "=") move(0, 0, 0.85);
    else if (e.key === "-") move(0, 0, 1.18);
    else return;
    e.preventDefault();
  };

  const release_ = () => {
    const p = play.current;
    if (!p) return;
    dryOut(p.sim);
    p.phase = "flood";
    p.owed = 0;
    setPhase("flood");
    setTries((t) => t + 1);
    setNote("");
  };
  const again = () => {
    const p = play.current;
    if (!p) return;
    p.mud = Float32Array.from(p.sim.most); // the mud shows where the water was
    dryOut(p.sim);
    p.phase = "plan";
    p.wet = "";
    p.dirty = true;
    p.scene.setHouses(level.hamlets, p.sim);
    sound.current?.roar(0);
    setPhase("plan");
    setResult(null);
    setClock({ minutes: 0, dry: all, water: 0 });
  };
  const clear = () => {
    const p = play.current;
    if (!p) return;
    for (let k = 0; k < p.sim.made.length; k++) if (p.sim.made[k]) shape(p.sim, k, 0);
    if (!saving) dryOut(p.sim);
    p.scene.setMade(p.sim);
    p.dirty = true;
    setEarth(level.earth);
    setNote("");
  };
  const hear = () => {
    sound.current ??= new Sound();
    sound.current.mute(loud);
    setLoud(!loud);
  };
  const choose = (t: Tool) => { setTool(t); play.current?.scene.setCursor(0, 0, false); };

  const say = phase === "end" && result
    ? null
    : note || (!saving ? "Hold your finger on a mountain. Water runs out of it."
      : phase === "flood" ? "You can still build while the water comes."
      : tries === 0 ? "The lake will break out. Watch it once, then stop it with walls and channels."
      : "Brown ground was under water last time. Draw walls to turn the water away from the homes.");
  const tools: [Tool, string][] = saving ? [["wall", "Wall"], ["dig", "Dig"], ["look", "Turn"]] : [["water", "Water"], ["wall", "Wall"], ["dig", "Dig"], ["look", "Turn"]];

  return (
    <section id="flood" className="bg-ink text-white">
      <div className="relative h-[50svh] min-h-[340px] overflow-hidden bg-[radial-gradient(120%_90%_at_50%_30%,#3d6a74_0%,#1c424b_45%,#10262c_100%)] md:h-[min(70svh,800px)]">
        <canvas
          ref={canvas}
          tabIndex={0}
          role="application"
          aria-label={`The valley of ${name} in 3D. Choose a tool below. Arrow keys move the mark, Enter builds.`}
          className={`absolute inset-0 h-full w-full touch-none transition-opacity duration-700 focus-visible:outline-milk ${tool === "look" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"} ${state === "ready" ? "opacity-100" : "opacity-0"}`}
          onPointerDown={down}
          onPointerMove={moved}
          onPointerUp={up}
          onPointerCancel={up}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={key}
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-ink/80 to-transparent" />
        <div ref={labels} className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div data-at={level.source} className="absolute top-0 left-0 opacity-0">
            <span className="absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center whitespace-nowrap">
              <span className="rounded-md bg-lake px-2.5 py-0.5 font-display font-bold">The lake</span>
              <span className="h-[var(--stem)] w-0.5 bg-lake" />
            </span>
          </div>
          {saving && level.hamlets.map((h) => (
            <div key={h.at} data-at={h.at} data-home="1" className="group absolute top-0 left-0 opacity-0">
              <span className="absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center whitespace-nowrap">
                <span className="rounded bg-white px-2 text-[0.95rem] font-semibold text-ink group-data-[lost=true]:bg-umber group-data-[lost=true]:text-amber">
                  {h.homes} homes<span className="hidden group-data-[lost=true]:inline"> flooded</span>
                </span>
                <span className="h-[var(--stem)] w-0.5 bg-white group-data-[lost=true]:bg-umber" />
              </span>
            </div>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 mx-auto flex max-w-[88rem] items-start justify-between gap-6 px-4 pt-4 sm:px-6 sm:pt-6">
          <div>
            <h1 className="text-2xl font-bold sm:text-5xl">Turn the water</h1>
            <p className="mt-1 text-milk">{name}</p>
          </div>
          <p className="shrink-0 text-right leading-tight tabular-nums">
            <span className="block font-display text-xl font-bold sm:text-4xl">{saving ? `${clock.dry} of ${all}` : `${clock.water.toFixed(1)} million m³`}</span>
            <span className="text-milk">{saving ? (phase === "plan" ? "homes" : `homes dry, ${clock.minutes} min`) : "on the ground"}</span>
          </p>
        </div>
        {state !== "ready" && (
          <p className="absolute inset-0 grid place-items-center px-6 text-center text-milk" role="status">
            {state === "loading" ? "Building the mountains" : "The 3D view could not start in this browser."}
          </p>
        )}
      </div>
      <div className="mx-auto max-w-[88rem] px-4 pt-4 pb-7 sm:px-6">
        {phase === "end" && result ? (
          <div className="flex flex-wrap items-center gap-x-10 gap-y-4" role="status">
            <div>
              <Stars n={result.stars} big />
              <p className="mt-2 font-display text-2xl font-bold">{result.dry === all ? "Every home stayed dry" : `${result.dry} of ${all} homes stayed dry`}</p>
              <p className="mt-1 max-w-xl text-milk">
                With no walls at all, {level.without} stay dry.{" "}
                {result.first !== null && `The first homes went under after ${result.first} minutes.`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button type="button" className="min-h-12 cursor-pointer rounded-md bg-amber px-6 py-3 font-semibold text-umber hover:bg-white" onClick={again}>{result.stars === 3 ? "Do it with less earth" : "Change the plan"}</button>
              <button type="button" className={`${button} min-h-12`} onClick={onNext}>Next: {next}</button>
            </div>
          </div>
        ) : (
          <>
            <p className="min-h-[3.2rem] max-w-2xl sm:min-h-0" role="status">{say}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              {tools.map(([t, text]) => <button key={t} type="button" className={button} aria-pressed={tool === t} onClick={() => choose(t)}>{text}</button>)}
              {saving && <span className="px-1 tabular-nums"><b>{earth}</b> earth left</span>}
              {saving && phase === "plan" && <button type="button" className="min-h-12 cursor-pointer rounded-md bg-amber px-6 py-2.5 font-semibold text-umber hover:bg-white" onClick={release_} disabled={state !== "ready"}>Let the water go</button>}
              {saving && phase === "flood" && <button type="button" className={button} onClick={again}>Stop and plan again</button>}
            </div>
          </>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-milk/20 pt-2 text-milk">
          <button type="button" className="min-h-11 cursor-pointer underline underline-offset-4 hover:text-white" onClick={() => onMode(saving ? "pour" : "save")}>{saving ? "Just pour water" : "Save the homes"}</button>
          <button type="button" className="min-h-11 cursor-pointer underline underline-offset-4 hover:text-white" onClick={clear}>{saving ? "Take all walls away" : "Clear everything"}</button>
          <button type="button" className="min-h-11 cursor-pointer underline underline-offset-4 hover:text-white" onClick={hear}>Sound: {loud ? "on" : "off"}</button>
          <span className="flex gap-2">
            <button type="button" className="size-11 cursor-pointer rounded-md border border-milk/40 hover:border-white" onClick={() => move(0, 0, 0.8)} aria-label="Closer">+</button>
            <button type="button" className="size-11 cursor-pointer rounded-md border border-milk/40 hover:border-white" onClick={() => move(0, 0, 1.25)} aria-label="Further away">−</button>
          </span>
          <span>The homes are made up. This is not a flood map.</span>
        </div>
      </div>
    </section>
  );
}
