"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CONFIDENCE, formatArea, formatDate, STATUS } from "@/lib/format";
import type { Observation } from "@/lib/types";

const HEIGHT = 340;
const MARGIN = { top: 16, right: 14, bottom: 62, left: 52 };
const DAY = 86_400_000;
const RANGES = [
  ["all", "All"],
  ["year", "Last 12 months"],
] as const;

const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
const isTrusted = (o: Observation) => o.confidence === "high" || o.confidence === "medium";

function niceStep(top: number): number {
  const power = 10 ** Math.floor(Math.log10(top / 4));
  return [1, 2, 5, 10].map((m) => m * power).find((s) => top / s <= 5) ?? top;
}

/** Month starts inside the range, thinned out to fit the width. */
function months(from: number, to: number, width: number): Date[] {
  const every = [1, 2, 3, 6].find((n) => ((to - from) / DAY / 30.4 / n) * 58 < width) ?? 12;
  const found = [];
  const day = new Date(from);
  for (let m = day.getUTCMonth(); ; m++) {
    const start = new Date(Date.UTC(day.getUTCFullYear(), m, 1));
    if (start.getTime() > to) return found;
    if (start.getTime() >= from && start.getUTCMonth() % every === 0) found.push(start);
  }
}

export function AreaChart({ name, observations }: { name: string; observations: Observation[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [range, setRange] = useState<"all" | "year">("all");
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(entry.contentRect.width, 280)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const shown = useMemo(() => {
    const last = time(observations[observations.length - 1].date);
    return range === "all"
      ? observations
      : observations.filter((o) => time(o.date) > last - 365 * DAY);
  }, [observations, range]);

  const from = time(shown[0].date) - 5 * DAY;
  const to = time(shown[shown.length - 1].date) + 5 * DAY;
  const measured = shown.filter((o) => o.area !== null);
  const trusted = measured.filter(isTrusted);
  const largest = Math.max(...(trusted.length ? trusted : measured).map((o) => o.area ?? 0), 0);
  // The scale follows the trusted readings, so a false low confidence one cannot squash them.
  const lowest = Math.max(...measured.map((o) => o.area ?? 0), 0);
  const top = largest > 0 ? largest * 1.25 : Math.max(Math.min(lowest, 0.1), 0.05);
  const right = width - MARGIN.right;
  const floor = HEIGHT - MARGIN.bottom;
  const x = (t: number) => MARGIN.left + ((t - from) / (to - from)) * (right - MARGIN.left);
  const y = (area: number) => floor - (Math.min(area, top) / top) * (floor - MARGIN.top);
  const step = niceStep(top);
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const seasons = [...new Set(shown.map((o) => o.date.slice(0, 4)))]
    .map((year) => [time(`${year}-08-01`), time(`${year}-10-15`)])
    .map(([a, b]) => [Math.max(a, from), Math.min(b, to)])
    .filter(([a, b]) => b > a);

  const current = active === null ? null : shown[Math.min(active, shown.length - 1)];

  function nearest(clientX: number, target: SVGSVGElement) {
    const at = clientX - target.getBoundingClientRect().left;
    let best = 0;
    shown.forEach((o, i) => {
      if (Math.abs(x(time(o.date)) - at) < Math.abs(x(time(shown[best].date)) - at)) best = i;
    });
    setActive(best);
  }

  function onKey(e: React.KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === "Escape") setActive(null);
    if (!move) return;
    e.preventDefault();
    setActive((i) => Math.min(Math.max((i ?? shown.length) + move, 0), shown.length - 1));
  }

  const tipX = current ? x(time(current.date)) : 0;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div role="group" aria-label="Time range" className="flex gap-1">
          {RANGES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={range === value}
              onClick={() => {
                setRange(value);
                setActive(null);
              }}
              className="cursor-pointer rounded-md border border-line px-3 py-1.5 aria-pressed:border-lake aria-pressed:bg-lake aria-pressed:text-white"
            >
              {label}
            </button>
          ))}
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[0.95rem] text-muted">
          <li className="flex items-center gap-2">
            <span className="size-2.5 rounded-full bg-lake" /> Trusted
          </li>
          <li className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-faint" /> Low confidence
          </li>
          <li className="flex items-center gap-2">
            <span className="h-3 w-4 bg-milk" /> August to mid-October
          </li>
        </ul>
      </div>
      <div ref={box} className="relative">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`Measured area of ${name} over time. Use the arrow keys to step through the images. All values are in the table below.`}
          onPointerMove={(e) => nearest(e.clientX, e.currentTarget)}
          onPointerDown={(e) => nearest(e.clientX, e.currentTarget)}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={onKey}
          className="block touch-pan-y"
        >
          {seasons.map(([a, b]) => (
            <rect
              key={a}
              x={x(a)}
              y={MARGIN.top}
              width={x(b) - x(a)}
              height={floor - MARGIN.top}
              className="fill-milk/50"
            />
          ))}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={MARGIN.left} x2={right} y1={y(t)} y2={y(t)} className="stroke-line" />
              <text x={MARGIN.left - 8} y={y(t) + 4} textAnchor="end" className="fill-muted text-[13px]">
                {t.toFixed(digits)}
              </text>
            </g>
          ))}
          {months(from, to, right - MARGIN.left).map((m, i) => (
            <text
              key={m.toISOString()}
              x={x(m.getTime())}
              y={floor + 40}
              textAnchor="middle"
              className="fill-muted text-[13px]"
            >
              {m.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}
              {(m.getUTCMonth() === 0 || i === 0) && (
                <tspan x={x(m.getTime())} dy={16} className="fill-ink">
                  {m.getUTCFullYear()}
                </tspan>
              )}
            </text>
          ))}
          {/* One tick for every image that gave no area. */}
          {shown.map((o, i) =>
            o.area === null ? (
              <line
                key={i}
                x1={x(time(o.date))}
                x2={x(time(o.date))}
                y1={floor + 10}
                y2={floor + 18}
                className="stroke-faint"
              />
            ) : null,
          )}
          {current && (
            <line x1={tipX} x2={tipX} y1={MARGIN.top} y2={floor + 18} className="stroke-ink/50" />
          )}
          {[...measured].sort((a, b) => Number(isTrusted(a)) - Number(isTrusted(b))).map((o, i) => {
            const [cx, area] = [x(time(o.date)), o.area ?? 0];
            if (area > top) {
              return (
                <path key={i} d={`M${cx - 4} ${MARGIN.top + 7}h8l-4 -7z`} className="fill-faint" />
              );
            }
            if (!isTrusted(o)) return <circle key={i} cx={cx} cy={y(area)} r={3} className="fill-faint" />;
            const error = o.uncertainty ?? 0;
            return (
              <g key={i}>
                <line
                  x1={cx}
                  x2={cx}
                  y1={y(area + error)}
                  y2={y(Math.max(area - error, 0))}
                  className="stroke-lake/35"
                  strokeWidth={1.5}
                />
                <circle cx={cx} cy={y(area)} r={4} className="fill-lake stroke-card" />
              </g>
            );
          })}
          {current && current.area !== null && (
            <circle cx={tipX} cy={y(current.area)} r={6.5} className="fill-none stroke-ink" strokeWidth={2} />
          )}
        </svg>
        {current && (
          <div
            role="status"
            className="pointer-events-none absolute top-2 w-52 rounded-md border border-line bg-card p-3 text-[0.95rem] leading-snug shadow-lg"
            style={tipX > width / 2 ? { right: width - tipX + 12 } : { left: tipX + 12 }}
          >
            {current.area !== null ? (
              <>
                <strong className="font-semibold">
                  {current.area > 0
                    ? `${formatArea(current.area)} ± ${formatArea(current.uncertainty ?? 0)} km²`
                    : "No lake seen"}
                </strong>
                <br />
                {CONFIDENCE[current.confidence ?? "low"]}
              </>
            ) : (
              <strong className="font-semibold">{STATUS[current.status]}</strong>
            )}
            <br />
            <span className="text-muted">{formatDate(current.date)}</span>
          </div>
        )}
      </div>
      <p className="mt-1 text-[0.95rem] text-muted">
        Area in km². Vertical lines show the uncertainty of trusted readings. The small ticks under
        the chart are images that gave no area, because of cloud, ice or mountain shadow.
      </p>
    </div>
  );
}
