// The two year film of one lake: which area to show on which day, and how sure we are of it.
import type { Lake, Observation, Status, View } from "./types";

const DAY = 86_400_000;
export const dayOf = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY);
export const dateOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

/** Longest wait between two trusted readings that the film still fills in as if it were known. */
export const GAP = 40;

export type Film = {
  slug: string;
  name: string;
  /** Width of the satellite image in kilometres, worked out from the outline and its area. */
  kmWide: number;
  aspect: number;
  paths: string[];
  pathDays: number[];
  /** Trusted readings: day and area in km². */
  stops: [number, number][];
  /** Why nothing was measured, for each day a satellite looked and gave no trusted area. */
  blind: [number, Exclude<Status, "ok"> | "unsure"][];
};

const trusted = (o: Observation) => o.confidence === "high" || o.confidence === "medium";

export function ringArea(path: string): number {
  let total = 0;
  for (const part of path.split("Z")) {
    const n = (part.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    for (let i = 0, j = n.length - 2; i < n.length; j = i, i += 2) {
      total += n[j] * n[i + 1] - n[i] * n[j + 1];
    }
  }
  return Math.abs(total / 2);
}

export function makeFilm(lake: Lake, observations: Observation[], views: View[]): Film | null {
  const shown = views.filter((v) => v.path !== "");
  if (shown.length === 0) return null;
  const byDay = new Map<number, number>();
  for (const o of observations) {
    // A year outlined by hand is one where the automatic areas are known to be wrong.
    if (!trusted(o) || o.area === null || lake.seasons[o.date.slice(0, 4)]?.by_hand) continue;
    byDay.set(dayOf(o.date), o.area);
  }
  const raw = [...byDay].sort((a, b) => a[0] - b[0]);
  // The middle of three readings in a row, so that one cloud shadow cannot make a lake jump.
  const stops = raw.map(([day, area], i): [number, number] => {
    if (i === 0 || i === raw.length - 1) return [day, area];
    return [day, [raw[i - 1][1], area, raw[i + 1][1]].sort((a, b) => a - b)[1]];
  });
  for (const v of shown) if (v.by_hand) stops.push([dayOf(v.date), v.area_km2]);
  stops.sort((a, b) => a[0] - b[0]);
  if (!stops.some(([, area]) => area > 0)) return null;
  const last = shown[shown.length - 1];
  const seen = new Map<number, Film["blind"][0][1]>();
  for (const o of observations) {
    if (!trusted(o)) seen.set(dayOf(o.date), o.status === "ok" ? "unsure" : o.status);
  }
  return {
    slug: lake.slug,
    name: lake.name,
    kmWide: Math.sqrt((last.area_km2 / ringArea(last.path)) * 1e6),
    aspect: last.aspect,
    paths: shown.map((v) => v.path),
    pathDays: shown.map((v) => dayOf(v.date)),
    stops,
    blind: [...seen].sort((a, b) => a[0] - b[0]),
  };
}

export type Moment = {
  /** Area in km² to draw. Between two readings it is filled in evenly. */
  area: number;
  /** 1 on or close to a trusted reading, falling to 0 in the middle of a long gap. */
  sure: number;
  /** The trusted readings before and after this day. */
  before: number | null;
  after: number | null;
};

export function momentAt(film: Film, day: number): Moment {
  const { stops } = film;
  let i = 0;
  while (i < stops.length && stops[i][0] <= day) i++;
  const a = stops[i - 1];
  const b = stops[i];
  const area = !a ? b[1] : !b ? a[1] : a[1] + ((b[1] - a[1]) * (day - a[0])) / (b[0] - a[0]);
  const near = Math.min(a ? day - a[0] : Infinity, b ? b[0] - day : Infinity);
  const gap = a && b ? b[0] - a[0] : Infinity;
  const sure = gap <= GAP ? 1 : Math.min(Math.max(1 - (near - 8) / 16, 0), 1);
  return { area, sure, before: a ? a[0] : null, after: b ? b[0] : null };
}

/** The most common reason for having no reading, looking 20 days either way. */
export function whyBlind(film: Film, day: number): Film["blind"][0][1] | null {
  const count: Record<string, number> = {};
  for (const [d, why] of film.blind) {
    if (Math.abs(d - day) <= 20) count[why] = (count[why] ?? 0) + 1;
  }
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return best ? (best[0] as Film["blind"][0][1]) : null;
}

/** How far between the two outlines a day is, from 0 to 1. */
export function mixAt(film: Film, day: number): number {
  const [a, b] = [film.pathDays[0], film.pathDays[film.pathDays.length - 1]];
  return b > a ? Math.min(Math.max((day - a) / (b - a), 0), 1) : 1;
}
