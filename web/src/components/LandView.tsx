"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Vec } from "@/game/math";
import { type Grid, heightAt, hidden, type Land, readHeights, standAt } from "@/land/grid";
import { type Camera, LandScene } from "@/land/scene";
import { dateOf, type Film, mixAt, momentAt } from "@/lib/film";
import { formatArea, formatDate } from "@/lib/format";
import { blend, contour, levelFor, makeShore, type Shore, trace } from "@/lib/shore";
import { file } from "@/lib/site";
import { usePlayback } from "@/lib/usePlayback";
import { FilmBar } from "./FilmBar";

type Props = { slug: string; name: string; region: string; land: Land; film: Film | null; from: number; to: number; lakes: { slug: string; name: string }[] };
type Mark = { key: string; text: string; at: Vec; kind: "lake" | "place" | "peak" | "north" };
type View = Pick<Camera, "yaw" | "pitch" | "distance">;

const ALL: View = { yaw: 0.55, pitch: 0.5, distance: 3.9 };
const ABOVE: View = { yaw: 0, pitch: 1.4, distance: 3.4 };
const PIECES = 1000;

const picture = (src: string) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = fail;
    image.src = src;
  });

export function LandView({ slug, name, region, land, film, from, to, lakes }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<LandScene | null>(null);
  const grid = useRef<Grid | null>(null);
  const shore = useRef<{ shore: Shore; field: Float32Array; paper: HTMLCanvasElement } | null>(null);
  const camera = useRef<Camera>({ ...ALL, distance: 5.2, at: [0, 0, 0] });
  const goal = useRef<View>(ALL);
  const stand = useRef<View>(ALL);
  const middle = useRef<Vec>([0, 0, 0]);
  const lakeAt = useRef<Vec>([0, 0, 0]);
  const [turning, setTurning] = useState(true);
  const spin = useRef(true);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [marks, setMarks] = useState<Mark[]>([]);

  // Paints the lake of one day, for the scene to lay over the land.
  const draw = useCallback(
    (day: number) => {
      if (!film || !scene.current) return;
      if (!shore.current) {
        const made = makeShore(film.paths, 72)!;
        const paper = document.createElement("canvas");
        paper.width = PIECES;
        paper.height = Math.round(PIECES / film.aspect);
        shore.current = { shore: made, field: new Float32Array(made.w * made.h), paper };
      }
      const { shore: s, field, paper } = shore.current;
      const c = paper.getContext("2d")!;
      const { area, sure } = momentAt(film, day);
      blend(s, mixAt(film, day), field);
      const shape = new Path2D();
      trace(shape, contour(field, s, levelFor(field, s.cell, area * (1000 / film.kmWide) ** 2)), PIECES / 1000, 0, 0);
      const green = Math.round(sure * 255);
      c.fillStyle = `rgb(0 ${green} 0)`;
      c.fillRect(0, 0, paper.width, paper.height);
      c.fillStyle = `rgb(255 ${green} 0)`;
      c.fill(shape, "evenodd");
      c.lineWidth = Math.max(2, 9 / film.kmWide);
      c.strokeStyle = `rgb(255 ${green} 255)`;
      c.stroke(shape);
      scene.current.setFilm(paper);
    },
    [film],
  );
  const { at, stage, playing, setPlaying, whole, seek } = usePlayback({
    from, to, start: film ? film.pathDays[film.pathDays.length - 1] : to, perSecond: 26, autoplay: false, draw,
  });

  useEffect(() => {
    let gone = false;
    let frame = 0;
    let made: LandScene | null = null;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm) setTurning((spin.current = false));
    Promise.all([picture(file(`land/${slug}.png`)), picture(file(`land/${slug}.webp`))])
      .then(([heights, photo]) => {
        if (gone || !canvas.current) return;
        const n = heights.width;
        const paper = document.createElement("canvas");
        paper.width = paper.height = n;
        const c = paper.getContext("2d", { willReadFrequently: true })!;
        c.drawImage(heights, 0, 0);
        const g = (grid.current = readHeights(c.getImageData(0, 0, n, n).data, n, land.km));
        made = scene.current = new LandScene(canvas.current, g, photo, land.film);
        const on = (x: number, z: number, lift: number): Vec => [x, heightAt(g, x, z) + lift, z];
        let top = 0;
        for (let i = 1; i < g.up.length; i++) if (g.up[i] > g.up[top]) top = i;
        const cell = 2 / (n - 1);
        const [px, pz] = [-1 + (top % n) * cell, -1 + Math.floor(top / n) * cell];
        const [sx, sz] = [land.spot[0] * 2 - 1, land.spot[1] * 2 - 1];
        lakeAt.current = on(sx, sz, 0);
        middle.current = [0, lakeAt.current[1], 0];
        stand.current = standAt(g, lakeAt.current, [px, pz]);
        setMarks([
          { key: "lake", text: name, at: on(sx, sz, 0.004), kind: "lake" },
          { key: "peak", text: `${land.high.toLocaleString("en")} m`, at: on(px, pz, 0.01), kind: "peak" },
          { key: "north", text: "North", at: [0, -0.02, -1.08], kind: "north" },
          ...land.places.map(([text, u, v], i): Mark => ({ key: `${text}${i}`, text, at: on(u * 2 - 1, v * 2 - 1, 0.012), kind: "place" })),
        ]);
        camera.current.at = [...middle.current];
        if (calm) Object.assign(camera.current, ALL);
        draw(at.current);
        setState("ready");
        let before = 0;
        const tick = (now: number) => {
          frame = requestAnimationFrame(tick);
          if (document.hidden || !made) return;
          const dt = Math.min((now - before) / 1000, 0.05);
          before = now;
          const [cam, want] = [camera.current, goal.current];
          if (spin.current) want.yaw += dt * 0.07;
          const ease = 1 - Math.exp(-dt * (calm ? 60 : 3.6));
          cam.yaw += (want.yaw - cam.yaw) * ease;
          cam.pitch += (want.pitch - cam.pitch) * ease;
          cam.distance += (want.distance - cam.distance) * ease;
          // Close up the camera looks at the lake, from far away at the whole block.
          const close = Math.min(Math.max((3 - cam.distance) / 1.6, 0), 1);
          cam.at = cam.at.map((_, a) => middle.current[a] + (lakeAt.current[a] - middle.current[a]) * close) as Vec;
          made.draw(cam, now / 1000);
          const taken: [number, number, number][] = [];
          for (const tag of labels.current?.children ?? []) {
            const el = tag as HTMLElement;
            const p = (el.dataset.at ?? "").split(",").map(Number) as Vec;
            const xy = made.project(p);
            const wide = el.dataset.kind === "north" ? 40 : 12 + (el.textContent?.length ?? 0) * (el.dataset.kind === "lake" ? 9 : 7.5);
            const free = xy && taken.every(([a, b, w]) => Math.abs(a - xy[0]) > (w + wide) / 2 || Math.abs(b - xy[1]) > 26);
            const show = xy && free && !(el.dataset.kind !== "lake" && hidden(g, made.eye, [p[0], p[1] + 0.01, p[2]]));
            if (show) taken.push([xy[0], xy[1], wide]);
            el.style.opacity = show ? "1" : "0";
            if (xy) el.style.transform = `translate(${xy[0].toFixed(1)}px, ${xy[1].toFixed(1)}px)`;
          }
        };
        frame = requestAnimationFrame(tick);
      })
      .catch(() => !gone && setState("failed"));
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      made?.destroy();
      scene.current = null;
      shore.current = null;
    };
  }, [slug, name, land, draw, at]);

  const stop = () => setTurning((spin.current = false));
  /** Go to a view by the shorter way round. */
  const look = (view: View) => {
    stop();
    const round = 2 * Math.PI;
    goal.current = { ...view, yaw: view.yaw + Math.round((goal.current.yaw - view.yaw) / round) * round };
  };
  const move = (yaw: number, pitch: number, zoom = 1) => {
    const want = goal.current;
    goal.current = {
      yaw: want.yaw + yaw,
      pitch: Math.min(1.5, Math.max(0.06, want.pitch + pitch)),
      distance: Math.min(5, Math.max(0.35, want.distance * zoom)),
    };
  };
  const fingers = useRef(new Map<number, [number, number]>());
  const drag = (e: React.PointerEvent) => {
    const old = fingers.current.get(e.pointerId);
    if (!old) return;
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId);
    if (others.length) {
      const [x, y] = others[0][1];
      move(0, 0, Math.hypot(old[0] - x, old[1] - y) / Math.max(20, Math.hypot(e.clientX - x, e.clientY - y)));
    } else move((old[0] - e.clientX) * 0.006, (e.clientY - old[1]) * 0.005);
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
  };
  const keys: Record<string, [number, number, number]> = {
    ArrowLeft: [-0.12, 0, 1], ArrowRight: [0.12, 0, 1], ArrowUp: [0, 0.08, 1], ArrowDown: [0, -0.08, 1], "+": [0, 0, 0.85], "=": [0, 0, 0.85], "-": [0, 0, 1.18],
  };

  const top = film ? Math.max(...film.stops.map(([, a]) => a)) * 1.1 : 1;
  const bars = useMemo(() => {
    const all: [number, number][][] = [];
    for (const stop of film?.stops ?? []) {
      const run = all[all.length - 1];
      if (run && stop[0] - run[run.length - 1][0] <= 40) run.push(stop);
      else all.push([stop]);
    }
    return all;
  }, [film]);
  const x = (day: number) => ((day - from) / (to - from)) * 1000;
  const now = film && momentAt(film, whole);
  const here = lakes.findIndex((l) => l.slug === slug);
  const next = lakes[(here + 1) % lakes.length];
  const button = "min-h-11 cursor-pointer rounded-md border border-milk/40 px-4 py-2 hover:border-white";

  return (
    <section className="bg-ink text-white">
      <div ref={stage} className="relative h-[68svh] min-h-[430px] overflow-hidden bg-[radial-gradient(120%_90%_at_50%_30%,#3d6a74_0%,#1c424b_45%,#10262c_100%)] md:h-[min(76svh,860px)]">
        <canvas
          ref={canvas}
          tabIndex={0}
          role="img"
          aria-label={`${name} and its mountains as a 3D model. Drag, or use the arrow keys, to turn it. Plus and minus zoom.`}
          className={`absolute inset-0 h-full w-full cursor-grab touch-pan-y transition-opacity duration-700 focus-visible:outline-milk active:cursor-grabbing ${state === "ready" ? "opacity-100" : "opacity-0"}`}
          onPointerDown={(e) => { stop(); e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, [e.clientX, e.clientY]); }}
          onPointerMove={drag}
          onPointerUp={(e) => fingers.current.delete(e.pointerId)}
          onPointerCancel={(e) => fingers.current.delete(e.pointerId)}
          onKeyDown={(e) => { const k = keys[e.key]; if (k) { e.preventDefault(); stop(); move(...k); } }}
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-ink/75 to-transparent" />
        <div ref={labels} className="pointer-events-none absolute inset-0" aria-hidden="true">
          {marks.map((m) => (
            <div key={m.key} data-at={m.at.join()} data-kind={m.kind} className="absolute top-0 left-0 opacity-0 transition-opacity duration-200">
              {m.kind === "north" ? (
                <span className="block -translate-x-1/2 text-sm text-milk">North</span>
              ) : (
                <span className="absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center whitespace-nowrap">
                  <span className={m.kind === "lake" ? "rounded-md bg-white px-2.5 py-1 font-display font-bold text-ink" : m.kind === "peak" ? "rounded bg-ink/80 px-1.5 text-sm font-semibold" : "rounded bg-amber px-1.5 text-sm font-semibold text-umber"}>{m.text}</span>
                  <span className={`w-0.5 ${m.kind === "lake" ? "h-9 bg-white" : m.kind === "peak" ? "h-3 bg-ink/80" : "h-5 bg-amber"}`} />
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 mx-auto flex max-w-[88rem] flex-wrap items-start justify-between gap-x-8 gap-y-2 px-4 pt-5 sm:px-6 sm:pt-7">
          <div>
            <h1 className="text-3xl font-bold sm:text-5xl">{name}</h1>
            <p className="mt-1 text-milk">{region}</p>
          </div>
          {now && (
            <p className="leading-tight tabular-nums sm:text-right">
              <span className="block font-display text-2xl font-bold sm:text-4xl">{now.sure > 0.5 ? `${formatArea(now.area)} km²` : "Not seen"}</span>
              <span className="text-milk">{formatDate(dateOf(whole))}</span>
            </p>
          )}
        </div>
        {state !== "ready" && (
          <p className="absolute inset-0 grid place-items-center px-6 text-center text-milk" role="status">
            {state === "loading" ? "Building the mountains" : "The 3D view could not start in this browser. The lake page has the pictures and the numbers."}
          </p>
        )}
      </div>
      <div className="mx-auto max-w-[88rem] px-4 pt-5 pb-8 sm:px-6">
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={button} onClick={() => look({ ...ALL, yaw: goal.current.yaw })}>Whole block</button>
          <button type="button" className={button} onClick={() => look(stand.current)}>By the lake</button>
          <button type="button" className={button} onClick={() => look(ABOVE)}>From above</button>
          <button type="button" className={button} onClick={() => move(0, 0, 0.8)} aria-label="Zoom in">+</button>
          <button type="button" className={button} onClick={() => move(0, 0, 1.25)} aria-label="Zoom out">−</button>
          <button type="button" className={button} onClick={() => { spin.current = !turning; setTurning(!turning); }}>{turning ? "Stop turning" : "Keep turning"}</button>
        </div>
        {film ? (
          <div className="mt-6">
            <FilmBar from={from} to={to} day={whole} playing={playing} onPlay={() => setPlaying(!playing)} onSeek={seek} label="Day of the film" dark>
              <rect width="1000" height="100" fill="#1b3b43" />
              {bars.map((run) => (
                <path key={run[0][0]} d={`M${x(run[0][0]) - 1} 100${run.map(([d, a]) => `L${x(d)} ${100 - (a / top) * 100}`).join("")}L${x(run[run.length - 1][0]) + 1} 100Z`} fill="#2aa7b1" />
              ))}
            </FilmBar>
          </div>
        ) : (
          <p className="mt-6 max-w-2xl text-milk">There is no trusted reading of water here in these two years, so only the land is shown.</p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link href={`/3d/${next.slug}`} className="rounded-md bg-amber px-5 py-3 font-semibold text-umber hover:bg-white">Next: {next.name}</Link>
          <Link href={`/lakes/${slug}`} className="py-2 underline underline-offset-4">All readings of this lake</Link>
        </div>
      </div>
    </section>
  );
}
