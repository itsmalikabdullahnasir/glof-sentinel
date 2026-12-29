"use client";

import { useState } from "react";
import { CONFIDENCE, formatArea, formatDate } from "@/lib/format";
import { file } from "@/lib/site";
import type { View } from "@/lib/types";

const TALLEST = 600; // pixels, so that long narrow lakes still fit on a screen

function Outline({ view }: { view: View }) {
  return (
    <svg
      viewBox={`0 0 1000 ${1000 / view.aspect}`}
      className="absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <path d={view.path} fill="none" stroke="#ffe14d" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Caption({ view, side }: { view: View; side: string }) {
  return (
    <p className={side === "right" ? "text-right" : ""}>
      <strong className="font-semibold">{formatDate(view.date)}</strong>
      <br />
      {view.area_km2 > 0
        ? `${formatArea(view.area_km2)} ± ${formatArea(view.uncertainty_km2)} km²`
        : "No lake"}
      <br />
      <span className="text-muted">
        {view.by_hand ? "Outlined by hand" : CONFIDENCE[view.confidence]}
      </span>
    </p>
  );
}

/** Two satellite images on top of each other, with a divider that can be dragged. */
export function Compare({ name, before, after }: { name: string; before: View; after: View }) {
  const [split, setSplit] = useState(50);
  const [outlines, setOutlines] = useState(true);
  const layer = "absolute inset-0 h-full w-full select-none";
  return (
    <figure style={{ maxWidth: TALLEST * before.aspect }}>
      <div
        className="relative overflow-hidden rounded-lg bg-milk has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-lake"
        style={{ aspectRatio: before.aspect }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- static export, already sized */}
        <img
          src={file(`views/${after.image}`)}
          alt={`${name} from space on ${formatDate(after.date)}`}
          className={layer}
          draggable={false}
        />
        {outlines && <Outline view={after} />}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static export, already sized */}
          <img
            src={file(`views/${before.image}`)}
            alt={`${name} from space on ${formatDate(before.date)}`}
            className={layer}
            draggable={false}
          />
          {outlines && <Outline view={before} />}
        </div>
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_rgb(0_0_0/0.6)]"
          style={{ left: `${split}%` }}
        >
          <span className="absolute top-1/2 left-1/2 grid size-10 -translate-1/2 place-items-center rounded-full bg-white text-ink shadow-md">
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
              <path d="M7 5 2.5 10 7 15M13 5l4.5 5L13 15" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label={`Divider between ${formatDate(before.date)} and ${formatDate(after.date)}`}
          className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
        />
      </div>
      <figcaption className="mt-3 flex justify-between gap-6">
        <Caption view={before} side="left" />
        <Caption view={after} side="right" />
      </figcaption>
      <label className="mt-2 inline-flex cursor-pointer items-center gap-2 py-1">
        <input
          type="checkbox"
          checked={outlines}
          onChange={(e) => setOutlines(e.target.checked)}
          className="size-4 accent-lake"
        />
        Show measured outlines
      </label>
    </figure>
  );
}
