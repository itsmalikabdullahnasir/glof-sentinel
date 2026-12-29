"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dateOf, type Film, mixAt, momentAt, whyBlind } from "@/lib/film";
import { formatArea } from "@/lib/format";
import { blend, contour, levelFor, makeShore, parsePath, type Shore, trace } from "@/lib/shore";
import { usePlayback } from "@/lib/usePlayback";
import { FilmBar } from "./FilmBar";

const LABEL = 38; // pixels under each lake for its name and area
const GAP = 10;

type Box = { x: number; y: number; w: number; h: number };
/** Outline edges in kilometres. */
type Size = { left: number; top: number; w: number; h: number; name: string };

const short = (name: string) =>
  name.replace(/^Lake (near|in upper) /, "").replace(/ (Glacier lake|valley lake|Lake)$/, "");

function sizeOf(film: Film): Size {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const ring of film.paths.flatMap(parsePath)) {
    ring.forEach((v, i) => (i % 2 ? ys : xs).push(v));
  }
  const km = film.kmWide / 1000;
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return {
    left,
    top,
    w: (Math.max(...xs) - left) * km,
    h: (Math.max(...ys) - top) * km,
    name: short(film.name),
  };
}

/** Puts the lakes on the plate, biggest first and close to the middle. Null when they do not fit. */
function place(sizes: Size[], width: number, height: number, scale: number): Box[] | null {
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].h * sizes[b].w - sizes[a].h * sizes[a].w);
  const boxes: Box[] = [];
  for (const i of order) {
    const w = Math.max(sizes[i].w * scale, sizes[i].name.length * 7.4 + 4, 62);
    const h = sizes[i].h * scale + LABEL;
    let best: Box | null = null;
    let nearest = Infinity;
    for (let y = 0; y + h <= height; y += 9) {
      for (let x = 0; x + w <= width; x += 9) {
        const far =
          Math.abs(x + w / 2 - width / 2) / width + Math.abs(y + h / 2 - height / 2) / height;
        if (far >= nearest) continue;
        const free = Object.values(boxes).every(
          (b) => x >= b.x + b.w + GAP || b.x >= x + w + GAP || y >= b.y + b.h + GAP || b.y >= y + h + GAP,
        );
        if (free) {
          best = { x, y, w, h };
          nearest = far;
        }
      }
    }
    if (!best) return null;
    boxes[i] = best;
  }
  return boxes;
}

function layout(sizes: Size[], width: number, height: number) {
  let low = 5;
  let high = 260;
  let found = { scale: low, boxes: place(sizes, width, height, low) };
  for (let i = 0; i < 9; i++) {
    const scale = (low + high) / 2;
    const boxes = place(sizes, width, height, scale);
    if (boxes) {
      found = { scale, boxes };
      low = scale;
    } else high = scale;
  }
  return found;
}

/** All lakes at one scale, growing and shrinking through two years of readings. */
export function LakePlate({ films, from, to }: { films: Film[]; from: number; to: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<(HTMLSpanElement | null)[]>([]);
  const count = useRef<HTMLSpanElement>(null);
  const shores = useRef<{ shore: Shore; field: Float32Array }[]>([]);
  const sizes = useMemo(() => films.map(sizeOf), [films]);
  const [plate, setPlate] = useState<{ scale: number; boxes: Box[] | null; w: number; h: number } | null>(null);

  const draw = useCallback(
    (day: number) => {
      const c = canvas.current?.getContext("2d");
      if (!c || !plate?.boxes) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, plate.w, plate.h);
      let sureOnes = 0;
      films.forEach((film, i) => {
        const box = plate.boxes![i];
        const { left, top, w, h } = sizes[i];
        const unit = (film.kmWide / 1000) * plate.scale;
        const dx = box.x + (box.w - w * plate.scale) / 2 - left * unit;
        const dy = box.y + (box.h - LABEL - h * plate.scale) - top * unit;
        const { area, sure } = momentAt(film, day);
        const label = labels.current[i];
        if (sure > 0.5) sureOnes++;
        if (label) {
          label.textContent =
            sure > 0.5
              ? `${formatArea(area)} km²`
              : whyBlind(film, day) === "frozen"
                ? "frozen"
                : "not seen";
        }
        const ready = shores.current[i];
        if (!ready) return;
        const { shore, field } = ready;
        blend(shore, mixAt(film, day), field);
        const level = levelFor(field, shore.cell, area * (1000 / film.kmWide) ** 2);
        const shape = new Path2D();
        trace(shape, contour(field, shore, level), unit, dx, dy);
        // Without a trusted reading the water turns to pale ice with an uncertain edge.
        c.fillStyle = `rgba(207, 231, 228, ${0.16 * (1 - sure)})`;
        c.fill(shape, "evenodd");
        c.setLineDash([3, 4]);
        c.lineWidth = 1;
        c.strokeStyle = `rgba(207, 231, 228, ${0.6 * (1 - sure)})`;
        c.stroke(shape);
        c.setLineDash([]);
        if (sure === 0) return;
        c.globalAlpha = sure;
        c.fillStyle = "#17808b";
        c.fill(shape, "evenodd");
        const deep = 11 / unit; // rings every 11 pixels from the shore
        for (let ring = 1; ring <= 3; ring++) {
          if (deep < shore.cell * 0.6 && ring > 1) break;
          const inner = new Path2D();
          trace(inner, contour(field, shore, level - deep * ring), unit, dx, dy);
          c.fillStyle = ["#1f939e", "#2aa7b1", "#46bcc3"][ring - 1];
          c.fill(inner, "evenodd");
        }
        c.lineWidth = 1.5;
        c.strokeStyle = "#cfe7e4";
        c.stroke(shape);
        c.globalAlpha = 1;
      });
      if (count.current) count.current.textContent = `${sureOnes} of ${films.length}`;
    },
    [films, plate, sizes],
  );

  const { at, stage, playing, setPlaying, whole, seek } = usePlayback({
    from,
    to,
    start: from + 0.72 * (to - from),
    perSecond: 20,
    autoplay: true,
    draw,
  });

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const watch = new ResizeObserver(([{ contentRect: r }]) => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.current) {
        canvas.current.width = r.width * ratio;
        canvas.current.height = r.height * ratio;
      }
      setPlate({ ...layout(sizes, r.width, r.height), w: r.width, h: r.height });
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, [sizes, stage]);

  // Working out the distances takes a moment, so do one lake at a time.
  useEffect(() => {
    let timer = 0;
    const next = () => {
      const film = films[shores.current.length];
      if (!film) return;
      const shore = makeShore(film.paths, 48)!;
      shores.current.push({ shore, field: new Float32Array(shore.w * shore.h) });
      draw(at.current);
      timer = window.setTimeout(next, 0);
    };
    next();
    draw(at.current);
    return () => window.clearTimeout(timer);
  }, [films, draw, at]);

  const reads = useMemo(() => {
    const bins = new Array(104).fill(0);
    for (const f of films) {
      const seen = new Set<number>();
      for (const [day] of f.stops) seen.add(Math.min(Math.floor(((day - from) / (to - from)) * 104), 103));
      for (const b of seen) bins[b]++;
    }
    return bins as number[];
  }, [films, from, to]);

  const date = new Date(`${dateOf(whole)}T00:00:00Z`);
  const part = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(date);
  return (
    <div>
      <div ref={stage} className="relative h-[37rem] sm:h-[33rem] lg:h-[35rem]">
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />
        {plate?.boxes?.map((b, i) => (
          <Link
            key={films[i].slug}
            href={`/lakes/${films[i].slug}`}
            className="group absolute flex flex-col justify-end rounded-md text-center text-[0.8rem] leading-[1.2] hover:bg-white/5"
            style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
          >
            <span className="font-semibold text-white group-hover:underline">{sizes[i].name}</span>
            <span
              ref={(el) => {
                labels.current[i] = el;
              }}
              className="pb-1 text-milk/75 tabular-nums"
            />
          </Link>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-1">
        <p className="font-display text-3xl font-bold tabular-nums sm:text-4xl">
          {part({ day: "numeric", month: "short" })}{" "}
          <span className="text-milk/75">{part({ year: "numeric" })}</span>
        </p>
        <p className="text-milk/85">
          <span ref={count} className="font-semibold text-white tabular-nums" /> lakes measured around
          this day
        </p>
      </div>
      <div className="mt-4">
        <FilmBar
          from={from}
          to={to}
          day={whole}
          playing={playing}
          onPlay={() => setPlaying(!playing)}
          onSeek={seek}
          label="Day of the film"
          dark
        >
          {reads.map((n, i) => (
            <rect
              key={i}
              x={(i / 104) * 1000 + 1}
              width={1000 / 104 - 2.4}
              y={100 - Math.max((n / films.length) * 100, 3)}
              height={Math.max((n / films.length) * 100, 3)}
              className="fill-[#2aa7b1]"
            />
          ))}
        </FilmBar>
      </div>
    </div>
  );
}
