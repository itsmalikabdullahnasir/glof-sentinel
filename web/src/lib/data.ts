import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Land } from "@/land/grid";
import { dayOf, makeFilm } from "./film";
import type { Lake, Observation, Settlement, Status, View } from "./types";

const DATA = join(process.cwd(), "../data");
const text = (file: string) => readFileSync(join(DATA, file), "utf-8");
const json = <T>(file: string): T => JSON.parse(text(file));

export const lakes = json<Lake[]>("summary.json");
export const lastRun = json<{ finished_at: string; newest_image: string }>(
  "observations/last_run.json",
);
export const years = Object.keys(lakes[0].seasons).sort() as [string, string];

const notes = json<Record<string, string>>("lake_notes.json");
const settlements = json<Record<string, Settlement[]>>("settlements.json");

export const getNote = (slug: string) => notes[slug];
export const getSettlements = (slug: string) => settlements[slug] ?? [];
const land = json<Record<string, Land>>("land/land.json");
export const getLand = (slug: string) => land[slug];
export const getViews = (slug: string) => json<Record<string, View>>(`views/${slug}.json`);

export function getObservations(slug: string): Observation[] {
  const [header, ...lines] = text(`observations/${slug}.csv`).trim().split("\n");
  const column = Object.fromEntries(header.split(",").map((name, i) => [name, i]));
  const number = (value: string) => (value === "" ? null : Number(value));
  return lines.map((line) => {
    const cells = line.split(",");
    return {
      date: cells[column.date],
      status: cells[column.status] as Status,
      area: number(cells[column.area_km2]),
      uncertainty: number(cells[column.uncertainty_km2]),
      confidence: (cells[column.confidence] || null) as Observation["confidence"],
      scene: cells[column.scene_id],
    };
  });
}

export function getFilm(lake: Lake) {
  const views = getViews(lake.slug);
  return makeFilm(lake, getObservations(lake.slug), years.map((y) => views[y]).filter(Boolean));
}

/** First and last day in the records, as day numbers. */
export const filmDays = lakes.reduce(
  ([from, to], { slug }) => {
    const all = getObservations(slug);
    return [Math.min(from, dayOf(all[0].date)), Math.max(to, dayOf(all[all.length - 1].date))];
  },
  [Infinity, -Infinity],
) as [number, number];
