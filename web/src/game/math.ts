export type Vec = [number, number, number];
export type Mat = Float32Array; // 4 by 4, column by column

export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec): Vec => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

export function times(a: Mat, b: Mat): Mat {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

export function lookAt(eye: Vec, at: Vec): Mat {
  const f = unit(sub(at, eye));
  const s = unit(cross(f, [0, 1, 0]));
  const u = cross(s, f);
  // prettier-ignore
  return new Float32Array([
    s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0,
    -dot(s, eye), -dot(u, eye), dot(f, eye), 1,
  ]);
}

export function perspective(fov: number, aspect: number, near: number, far: number): Mat {
  const f = 1 / Math.tan(fov / 2);
  // prettier-ignore
  return new Float32Array([
    f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0,
  ]);
}

export function box(l: number, r: number, b: number, t: number, n: number, f: number): Mat {
  // prettier-ignore
  return new Float32Array([
    2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1,
  ]);
}

export function apply(m: Mat, p: Vec): [number, number, number, number] {
  const o = [0, 0, 0, 0] as [number, number, number, number];
  for (let r = 0; r < 4; r++) o[r] = m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
  return o;
}

/** Turns around the upright axis, then moves. */
export function place(x: number, y: number, z: number, turn = 0, roll = 0): Mat {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [k, w] = [Math.cos(roll), Math.sin(roll)];
  // prettier-ignore
  return new Float32Array([c * k, w, -s * k, 0, -c * w, k, s * w, 0, s, 0, c, 0, x, y, z, 1]);
}
