// Turns a measured outline into a shoreline for any area. Pure, so it can be tested with node.
//
// Every point of a small grid stores its distance to the measured shore. Moving the waterline in or
// out along those distances, until the water covers the wanted area, gives a shore that follows the
// real one. Only the outline and the areas are measured. The shore between them is an estimate.

export type Shore = {
  /** Grid size, and the size of one cell in outline units (the image is 1000 units wide). */
  w: number;
  h: number;
  cell: number;
  /** Outline position of the grid's first point. */
  x0: number;
  y0: number;
  /** Distance to each year's shore, negative inside the lake. */
  fields: Float32Array[];
  /** Area each year's outline covers, in square outline units. */
  areas: number[];
};

type Ring = number[]; // x, y, x, y ...

export function parsePath(path: string): Ring[] {
  return path
    .split(/[Zz]/)
    .map((part) => (part.match(/-?\d+(\.\d+)?/g) ?? []).map(Number))
    .filter((ring) => ring.length >= 6);
}

const each = (rings: Ring[], visit: (ax: number, ay: number, bx: number, by: number) => void) => {
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) visit(r[j], r[j + 1], r[i], r[i + 1]);
  }
};

function distances(rings: Ring[], s: Omit<Shore, "fields" | "areas">): Float32Array {
  const field = new Float32Array(s.w * s.h);
  const best = new Float32Array(field.length).fill(Infinity);
  const inside = new Uint8Array(field.length);
  each(rings, (ax, ay, bx, by) => {
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy || 1;
    for (let r = 0, k = 0; r < s.h; r++) {
      const y = s.y0 + r * s.cell;
      const crosses = ay > y !== by > y;
      const at = crosses ? ax + ((y - ay) / dy) * dx : 0;
      for (let c = 0; c < s.w; c++, k++) {
        const x = s.x0 + c * s.cell;
        if (crosses && x < at) inside[k] ^= 1;
        const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / length, 0), 1);
        const ex = x - ax - t * dx;
        const ey = y - ay - t * dy;
        const d = ex * ex + ey * ey;
        if (d < best[k]) best[k] = d;
      }
    }
  });
  for (let k = 0; k < field.length; k++) field[k] = Math.sqrt(best[k]) * (inside[k] ? -1 : 1);
  return field;
}

/** One grid that holds the outlines of both years. Null when neither year shows a lake. */
export function makeShore(paths: string[], size = 56): Shore | null {
  const outlines = paths.map(parsePath).filter((rings) => rings.length > 0);
  if (outlines.length === 0) return null;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rings of outlines) {
    each(rings, (x, y) => {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    });
  }
  const long = Math.max(right - left, bottom - top);
  const pad = long * 0.12; // room to grow
  const cell = (long + 2 * pad) / (size - 1);
  const grid = {
    cell,
    x0: left - pad,
    y0: top - pad,
    w: Math.ceil((right - left + 2 * pad) / cell) + 1,
    h: Math.ceil((bottom - top + 2 * pad) / cell) + 1,
  };
  const areas = outlines.map((rings) => {
    // The biggest ring runs one way and its islands count against it.
    const sizes = rings.map((r) => {
      let sum = 0;
      each([r], (ax, ay, bx, by) => (sum += ax * by - bx * ay));
      return sum / 2;
    });
    return Math.abs(sizes.reduce((a, b) => a + b, 0));
  });
  return { ...grid, fields: outlines.map((rings) => distances(rings, grid)), areas };
}

/** The distances part of the way (0 to 1) from the first outline to the last one. */
export function blend(shore: Shore, mix: number, out: Float32Array): Float32Array {
  const a = shore.fields[0];
  const b = shore.fields[shore.fields.length - 1];
  for (let k = 0; k < out.length; k++) out[k] = a[k] + (b[k] - a[k]) * mix;
  return out;
}

/** Water area, in square outline units, when the waterline is moved out by `level`. */
export function areaAt(field: Float32Array, cell: number, level: number): number {
  let sum = 0;
  for (let k = 0; k < field.length; k++) {
    const share = 0.5 + (level - field[k]) / cell;
    if (share > 0) sum += share < 1 ? share : 1;
  }
  return sum * cell * cell;
}

/** How far to move the waterline so that the water covers `area`. */
export function levelFor(field: Float32Array, cell: number, area: number): number {
  let low = -60 * cell;
  let high = 60 * cell;
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    if (areaAt(field, cell, middle) < area) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Closed shorelines at one level, in outline units (marching squares). */
export function contour(field: Float32Array, shore: Shore, level: number): Ring[] {
  const { w, h, cell, x0, y0 } = shore;
  // Outside the grid is always dry, so every line closes.
  const at = (c: number, r: number) =>
    c < 0 || r < 0 || c >= w || r >= h ? cell * 0.5 : field[r * w + c] - level;
  const next = new Map<number, number>();
  const wide = w + 2;
  // An edge is named by the grid point it starts from: even for one going right, odd for down.
  const across = (c: number, r: number) => ((r + 1) * wide + c + 1) * 2;
  const down = (c: number, r: number) => across(c, r) + 1;
  for (let r = -1; r < h; r++) {
    for (let c = -1; c < w; c++) {
      const a = at(c, r) < 0;
      const b = at(c + 1, r) < 0;
      const d = at(c, r + 1) < 0;
      const e = at(c + 1, r + 1) < 0;
      if (a === b && a === d && a === e) continue;
      const north = across(c, r);
      const south = across(c, r + 1);
      const west = down(c, r);
      const east = down(c + 1, r);
      // Lines run with the water on their left.
      const code = (a ? 8 : 0) + (b ? 4 : 0) + (e ? 2 : 0) + (d ? 1 : 0);
      const link = (from: number, to: number) => next.set(from, to);
      if (code === 1) link(west, south);
      else if (code === 2) link(south, east);
      else if (code === 3) link(west, east);
      else if (code === 4) link(east, north);
      else if (code === 6) link(south, north);
      else if (code === 7) link(west, north);
      else if (code === 8) link(north, west);
      else if (code === 9) link(north, south);
      else if (code === 11) link(north, east);
      else if (code === 12) link(east, west);
      else if (code === 13) link(east, south);
      else if (code === 14) link(south, west);
      else if (code === 5) {
        link(west, south);
        link(east, north);
      } else if (code === 10) {
        link(north, west);
        link(south, east);
      }
    }
  }
  const rings: Ring[] = [];
  while (next.size > 0) {
    const start = next.keys().next().value as number;
    const ring: Ring = [];
    let edge: number | undefined = start;
    while (edge !== undefined && next.has(edge)) {
      const point = edge >> 1;
      const c = (point % wide) - 1;
      const r = Math.floor(point / wide) - 1;
      const vertical = edge & 1;
      const v0 = at(c, r);
      const v1 = vertical ? at(c, r + 1) : at(c + 1, r);
      const t = v0 / (v0 - v1);
      ring.push(x0 + (c + (vertical ? 0 : t)) * cell, y0 + (r + (vertical ? t : 0)) * cell);
      const to: number = next.get(edge)!;
      next.delete(edge);
      edge = to;
    }
    if (ring.length >= 6) rings.push(ring);
  }
  return rings;
}

/** Adds the rings to a canvas path with their corners rounded off. */
export function trace(
  path: Pick<CanvasPath, "moveTo" | "quadraticCurveTo" | "closePath">,
  rings: Ring[],
  scale: number,
  dx: number,
  dy: number,
) {
  for (const r of rings) {
    const n = r.length;
    const x = (i: number) => r[i % n] * scale + dx;
    const y = (i: number) => r[(i + 1) % n] * scale + dy;
    path.moveTo((x(0) + x(n - 2)) / 2, (y(0) + y(n - 2)) / 2);
    for (let i = 0; i < n; i += 2) {
      path.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 2)) / 2, (y(i) + y(i + 2)) / 2);
    }
    path.closePath();
  }
}
