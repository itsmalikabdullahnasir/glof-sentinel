"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { dateOf, type Film, mixAt, momentAt, whyBlind } from "@/lib/film";
import { formatArea, formatDate } from "@/lib/format";
import { file } from "@/lib/site";
import { blend, contour, levelFor, makeShore, type Shore, trace } from "@/lib/shore";
import { usePlayback } from "@/lib/usePlayback";
import { FilmBar } from "./FilmBar";

const TALLEST = 600;
const WHY = {
  cloudy: "Hidden by cloud",
  frozen: "Frozen or under snow",
  shaded: "In mountain shadow",
  unsure: "Seen, but not clearly enough to trust",
};

type Props = { film: Film; images: string[]; from: number; to: number };

/** The lake's measured area, played over its own satellite image. */
export function LakeFilm({ film, images, from, to }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const later = useRef<HTMLImageElement>(null);
  const shore = useRef<{ shore: Shore; field: Float32Array } | null>(null);

  const draw = useCallback(
    (day: number) => {
      const element = canvas.current;
      const c = element?.getContext("2d");
      if (!element || !c) return;
      if (!shore.current) {
        const made = makeShore(film.paths, 72)!;
        shore.current = { shore: made, field: new Float32Array(made.w * made.h) };
      }
      const { shore: s, field } = shore.current;
      const mix = mixAt(film, day);
      // The picture changes over quickly, half way between the two photographs.
      if (later.current) later.current.style.opacity = String(Math.min(Math.max(mix * 12 - 5.5, 0), 1));
      const { area, sure } = momentAt(film, day);
      blend(s, mix, field);
      const level = levelFor(field, s.cell, area * (1000 / film.kmWide) ** 2);
      const shape = new Path2D();
      const unit = element.width / 1000;
      trace(shape, contour(field, s, level), unit, 0, 0);
      const px = element.width / element.clientWidth;
      c.clearRect(0, 0, element.width, element.height);
      c.fillStyle = `rgba(42, 167, 177, ${0.5 * sure})`;
      c.fill(shape, "evenodd");
      c.fillStyle = `rgba(243, 247, 246, ${0.45 * (1 - sure)})`;
      c.fill(shape, "evenodd");
      c.lineWidth = 2.5 * px;
      c.setLineDash(sure > 0.5 ? [] : [6 * px, 6 * px]);
      c.strokeStyle = sure > 0.5 ? "#ffe14d" : "#ffffff";
      c.stroke(shape);
      c.setLineDash([]);
    },
    [film],
  );

  const { at, stage, playing, setPlaying, whole, seek } = usePlayback({
    from,
    to,
    start: film.pathDays[film.pathDays.length - 1],
    perSecond: 26,
    autoplay: false,
    draw,
  });

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const watch = new ResizeObserver(([{ contentRect: r }]) => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (!canvas.current) return;
      canvas.current.width = Math.round(r.width * ratio);
      canvas.current.height = Math.round(r.height * ratio);
      draw(at.current);
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, [draw, stage, at]);

  const top = Math.max(...film.stops.map(([, a]) => a)) * 1.1;
  const x = (day: number) => ((day - from) / (to - from)) * 1000;
  const y = (area: number) => 100 - (area / top) * 100;
  // One filled shape for each run of readings without a long gap.
  const runs = useMemo(() => {
    const all: [number, number][][] = [];
    for (const stop of film.stops) {
      const run = all[all.length - 1];
      if (run && stop[0] - run[run.length - 1][0] <= 40) run.push(stop);
      else all.push([stop]);
    }
    return all;
  }, [film]);

  const { area, sure, before, after } = momentAt(film, whole);
  const measured = before === whole;
  const why = whyBlind(film, whole);
  return (
    <figure style={{ maxWidth: Math.max(TALLEST * film.aspect, 340) }}>
      <div
        ref={stage}
        className="relative mx-auto overflow-hidden rounded-lg bg-milk"
        style={{ aspectRatio: film.aspect, maxWidth: TALLEST * film.aspect }}
      >
        {images.map((image, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- static export, already sized
          <img
            key={image}
            ref={i === images.length - 1 ? later : undefined}
            src={file(`views/${image}`)}
            alt={i === 0 ? `${film.name} from space` : ""}
            className="absolute inset-0 h-full w-full"
            draggable={false}
          />
        ))}
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />
        <p className="pointer-events-none absolute top-3 left-3 rounded-md bg-ink/85 px-3 py-2 leading-tight text-white">
          <span className="block font-display text-xl font-bold tabular-nums">
            {sure > 0.5 ? `${formatArea(area)} km²` : "No trusted area"}
          </span>
          <span className="text-[0.95rem] text-milk tabular-nums">{formatDate(dateOf(whole))}</span>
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
        >
          <rect width="1000" height="100" className="fill-milk/50" />
          {runs.map((run) => (
            <path
              key={run[0][0]}
              d={`M${x(run[0][0]) - 1} 100${run.map(([d, a]) => `L${x(d)} ${y(a)}`).join("")}L${x(run[run.length - 1][0]) + 1} 100Z`}
              className="fill-lake/70"
            />
          ))}
        </FilmBar>
      </div>
      <figcaption className="mt-2 min-h-14 text-[0.95rem] text-muted">
        {measured
          ? "Measured on this day."
          : sure > 0.5 && before && after
            ? `Filled in between the readings of ${formatDate(dateOf(before))} and ${formatDate(dateOf(after))}.`
            : `${why ? WHY[why] : "No image"}. ${before ? `The last trusted reading was on ${formatDate(dateOf(before))}.` : "There is no trusted reading yet."}`}
      </figcaption>
    </figure>
  );
}
