// Shallow water on the valley: every cell passes water to its lower neighbours (the "virtual
// pipes" method). It is what the player sees, and it sets how long the flood takes. Pure.
import { DAM, LAKE_LEVEL, MID, NX, NZ, smooth, type Terrain } from "./terrain.ts";

export const STEP = 1 / 30; // seconds
const GRAVITY = 10;
const DRAG = 0.93; // per second
const FILM = 0.03; // thinner water than this stays where it is
export const BREACH = 9; // seconds until the gap in the dam is fully open

export class Water {
  ground: Float32Array;
  depth = new Float32Array(NX * NZ);
  /** Flow along the valley and across it, for foam and streaks. */
  speedX = new Float32Array(NX * NZ);
  speedZ = new Float32Array(NX * NZ);
  /** Where flood water has been. */
  wet = new Float32Array(NX * NZ);
  private flowX = new Float32Array(NX * NZ); // from (x, z) to (x + 1, z)
  private flowZ = new Float32Array(NX * NZ); // from (x, z) to (x, z + 1)
  private last = DAM + 8; // no need to work past the front
  private terrain: Terrain;
  private whole: Float32Array;
  open = 0;

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.whole = terrain.height;
    this.ground = terrain.height.slice();
    for (let x = 20; x < DAM + 3; x++) {
      for (let z = 1; z < NZ - 1; z++) {
        const k = x * NZ + z;
        if (Math.hypot((x - 50) / 21, (z - MID) / 19) < 1.3 && x < DAM) {
          this.depth[k] = Math.max(LAKE_LEVEL - this.ground[k], 0);
        }
      }
    }
  }

  /** Lowers the dam. `gap` goes from 0 (whole) to 1 (open). */
  breach(gap: number) {
    this.open = gap;
    for (let x = DAM - 14; x < DAM + 27; x++) {
      const middle = this.terrain.riverZ(x);
      for (let z = Math.floor(middle - 12); z < middle + 12; z++) {
        const k = x * NZ + z;
        const bottom = 47 - Math.max(x - DAM, 0) * 0.3 + 9 * smooth(3.2, 9, Math.abs(z - middle));
        const from = this.whole[k];
        if (from > bottom) this.ground[k] = from + (bottom - from) * gap;
      }
    }
  }

  step(dt = STEP) {
    const { ground, depth, flowX, flowZ, speedX, speedZ, wet } = this;
    const end = Math.min(this.last + 3, NX - 1);
    const slow = Math.exp(-DRAG * dt);
    const push = GRAVITY * dt;
    // Keeps a surge going for the whole valley, as water behind the drawn lake would.
    if (this.open > 0.5) {
      for (let z = MID - 6; z < MID + 7; z++) for (let x = 44; x < 56; x++) depth[x * NZ + z] += 0.32 * dt * this.feed;
    }
    for (let x = 22; x < end; x++) {
      for (let z = 1, k = x * NZ + 1; z < NZ - 1; z++, k++) {
        const here = ground[k] + depth[k];
        const e = k + NZ;
        const dx = here - ground[e] - depth[e];
        const upX = depth[dx > 0 ? k : e];
        flowX[k] = upX > FILM ? flowX[k] * slow + push * dx * Math.min(upX, 6) : 0;
        const s = k + 1;
        const dz = here - ground[s] - depth[s];
        const upZ = depth[dz > 0 ? k : s];
        flowZ[k] = upZ > FILM ? flowZ[k] * slow + push * dz * Math.min(upZ, 6) : 0;
      }
    }
    // No cell may give away more water than it has.
    for (let x = 22; x < end; x++) {
      for (let z = 1, k = x * NZ + 1; z < NZ - 1; z++, k++) {
        const out =
          Math.max(flowX[k], 0) + Math.max(-flowX[k - NZ], 0) + Math.max(flowZ[k], 0) + Math.max(-flowZ[k - 1], 0);
        if (out * dt > depth[k] && out > 0) {
          const share = depth[k] / (out * dt);
          if (flowX[k] > 0) flowX[k] *= share;
          if (flowX[k - NZ] < 0) flowX[k - NZ] *= share;
          if (flowZ[k] > 0) flowZ[k] *= share;
          if (flowZ[k - 1] < 0) flowZ[k - 1] *= share;
        }
      }
    }
    let front = this.last;
    for (let x = 22; x < end; x++) {
      for (let z = 1, k = x * NZ + 1; z < NZ - 1; z++, k++) {
        const change = flowX[k - NZ] - flowX[k] + flowZ[k - 1] - flowZ[k];
        const d = (depth[k] = Math.max(depth[k] + change * dt, 0));
        if (d > FILM) {
          speedX[k] = (flowX[k - NZ] + flowX[k]) / (2 * Math.max(d, 0.25));
          speedZ[k] = (flowZ[k - 1] + flowZ[k]) / (2 * Math.max(d, 0.25));
          if (x > DAM) {
            wet[k] = Math.min(wet[k] + dt * 2, 1);
            if (d > 0.12 && x > front) front = x;
          }
        } else speedX[k] = speedZ[k] = 0;
      }
    }
    // The valley goes on past the edge, so let the water out there.
    if (end >= NX - 2) for (let z = 0; z < NZ; z++) depth[(NX - 2) * NZ + z] *= 0.9;
    this.last = front;
  }

  feed = 1;
  get front() {
    return this.last;
  }

  /** Deepest water close to a place. */
  near(x: number, z: number, r: number): number {
    let most = 0;
    for (let i = Math.round(x - r); i <= x + r; i++) {
      for (let j = Math.round(z - r); j <= z + r; j++) most = Math.max(most, this.depth[i * NZ + j]);
    }
    return most;
  }
}
