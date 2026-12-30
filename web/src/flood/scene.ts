import { cross, sub, unit, type Vec } from "@/game/math";
import { type Grid, heightAt } from "@/land/grid";
import { type Camera, type Extra, FOV, LandScene } from "@/land/scene";
import { FLOODED, type Hamlet } from "./rules";
import { DIG, type Sim, WALL } from "./sim";

// Water and walls are drawn higher than they are. True to scale, nobody could see them from here.
const TALLER = 5;
const DEEPEST = 40; // metres, the top of the scale in the picture that carries the water
const FAST = 12; // metres per second

const EXTRA: Extra = {
  names: ["flow", "made", "cells", "metre", "cursor"],
  vertex: [
    `uniform highp sampler2D flow, made; uniform float cells, metre;`,
    `ivec2 c = ivec2(round((at.xz * 0.5 + 0.5) * (cells - 1.0)));
     float d = texelFetch(flow, c, 0).r; vec4 m = texelFetch(made, c, 0);
     float up = m.r * ${WALL.toFixed(1)} * 6.0 - m.g * ${DIG.toFixed(1)} * 3.0 + d * d * ${DEEPEST.toFixed(1)} * ${TALLER.toFixed(1)};
     if (at.y > -0.15) p.y += up * metre;`,
  ],
  fragment: [
    `uniform sampler2D flow, made; uniform float cells; uniform vec3 cursor;
     float speck(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
     float cloud(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
       return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + vec2(1, 1)), f.x), f.y); }
     float drift(vec2 q, vec2 v, float t) { // a pattern that travels with the water
       float a = fract(t), b = fract(t + 0.5);
       return mix(cloud(q - v * a), cloud(q + 17.0 - v * b), abs(2.0 * a - 1.0)); }`,
    `vec2 g = (uv * (cells - 1.0) + 0.5) / cells;
     vec4 w = texture(flow, g), m = texture(made, g);
     float deep = w.r * w.r * ${DEEPEST.toFixed(1)}; vec2 v = (w.gb - 0.5) * 2.0; float speed = length(v);
     float wet = smoothstep(0.04, 0.3, deep);
     lit = mix(lit, vec3(0.20, 0.145, 0.10) * (0.5 + 0.8 * sun), w.a * 0.72 * (1.0 - wet));
     lit = mix(lit, vec3(0.13, 0.09, 0.06), m.g * 0.85);
     lit = mix(lit, vec3(1.0, 0.66, 0.13) * (0.45 + 0.75 * max(dot(normalize(cross(dFdy(p), dFdx(p))) * -1.0, normalize(vec3(0.42, 0.62, 0.5))), 0.25)), smoothstep(0.25, 0.6, m.r));
     if (wet > 0.0) {
       float t = time * 0.8;
       float lines = drift(uv * 230.0, v * 5.0, t) * 0.55 + drift(uv * 520.0, v * 10.0, t * 1.3) * 0.45;
       vec3 body = mix(vec3(0.17, 0.42, 0.44), vec3(0.03, 0.17, 0.23), smoothstep(0.4, 7.0, deep));
       body += smoothstep(0.5, 1.05, lines + speed * 0.3) * vec3(0.55, 0.66, 0.65) * smoothstep(0.03, 0.4, speed);
       body *= 0.7 + 0.45 * sun;
       lit = mix(lit, body, wet * 0.95);
     }
     float ring = abs(distance(uv, cursor.xy) - 3.2 / cells) * cells;
     lit = mix(lit, vec3(1.0), cursor.z * (1.0 - smoothstep(0.35, 0.75, ring)));`,
  ],
};

const HOUSE_VERTEX = `#version 300 es
in vec3 at; in vec3 paint; uniform mat4 view; out vec3 c;
void main() { c = paint; gl_Position = view * vec4(at, 1.0); }`;
const HOUSE_FRAGMENT = `#version 300 es
precision mediump float; in vec3 c; out vec4 color; void main() { color = vec4(c, 1.0); }`;

export class FloodScene extends LandScene {
  private flow: WebGLTexture;
  private made: WebGLTexture;
  private waterData: Uint8Array;
  private madeData: Uint8Array;
  private cursor: [number, number, number] = [0, 0, 0];
  private houses: { program: WebGLProgram; array: WebGLVertexArrayObject; buffer: WebGLBuffer; view: WebGLUniformLocation; count: number };

  constructor(canvas: HTMLCanvasElement, grid: Grid, picture: TexImageSource) {
    super(canvas, grid, picture, [0, 0, 1, 1], EXTRA);
    const { gl } = this;
    this.waterData = new Uint8Array(grid.n * grid.n * 4);
    this.madeData = new Uint8Array(grid.n * grid.n * 4);
    this.flow = this.texture(new ImageData(1, 1), false)!;
    this.made = this.texture(new ImageData(1, 1), false)!;
    const program = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, HOUSE_VERTEX], [gl.FRAGMENT_SHADER, HOUSE_FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    const array = gl.createVertexArray()!, buffer = gl.createBuffer()!;
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [name, from] of [["at", 0], ["paint", 12]] as const) {
      const spot = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(spot);
      gl.vertexAttribPointer(spot, 3, gl.FLOAT, false, 24, from);
    }
    gl.bindVertexArray(null);
    this.houses = { program, array, buffer, view: gl.getUniformLocation(program, "view")!, count: 0 };
  }

  private send(texture: WebGLTexture, data: Uint8Array, unit_: number) {
    const { gl, grid } = this;
    gl.activeTexture(gl.TEXTURE0 + unit_);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, grid.n, grid.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  /** Hands the water to the graphics card: depth, speed and what is still muddy. */
  setWater(s: Sim, mud: Float32Array | null) {
    const out = this.waterData;
    for (let k = 0; k < s.depth.length; k++) {
      const d = s.depth[k], o = k * 4;
      if (d < 0.02) {
        out[o] = 0;
        out[o + 1] = out[o + 2] = 128;
      } else {
        const x = (s.east[k] + s.east[k ? k - 1 : 0]) / 2 / d, y = (s.south[k] + s.south[k >= s.n ? k - s.n : k]) / 2 / d;
        out[o] = Math.min(255, Math.sqrt(d / DEEPEST) * 255);
        out[o + 1] = 128 + Math.max(-1, Math.min(1, x / FAST)) * 127;
        out[o + 2] = 128 + Math.max(-1, Math.min(1, y / FAST)) * 127;
      }
      out[o + 3] = Math.max(s.most[k], mud ? mud[k] : 0) > 0.15 ? 255 : 0;
    }
    this.send(this.flow, out, 2);
  }
  setMade(s: Sim) {
    const out = this.madeData;
    for (let k = 0; k < s.made.length; k++) {
      out[k * 4] = s.made[k] > 0 ? 255 : 0;
      out[k * 4 + 1] = s.made[k] < 0 ? 255 : 0;
    }
    this.send(this.made, out, 3);
  }
  setCursor(x: number, z: number, on: boolean) {
    this.cursor = [x * 0.5 + 0.5, z * 0.5 + 0.5, on ? 1 : 0];
  }

  /** Small houses in a cluster. They are drawn about three times as big as real ones. */
  setHouses(hamlets: Hamlet[], s: Sim) {
    const { gl, grid } = this;
    const data: number[] = [];
    const light = unit([0.42, 0.62, 0.5]);
    const face = (points: Vec[], colour: Vec) => {
      const normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
      const shade = 0.55 + 0.5 * Math.abs(normal[0] * light[0] + normal[1] * light[1] + normal[2] * light[2]);
      for (let i = 1; i < points.length - 1; i++) for (const p of [points[0], points[i], points[i + 1]]) data.push(...p, ...colour.map((c) => c * shade));
    };
    for (const h of hamlets) {
      const lost = s.most[h.at] > FLOODED;
      const [cx, cz] = [((h.at % grid.n) / (grid.n - 1)) * 2 - 1, (Math.floor(h.at / grid.n) / (grid.n - 1)) * 2 - 1];
      const wall: Vec = lost ? [0.36, 0.31, 0.27] : [0.98, 0.95, 0.88], roof: Vec = lost ? [0.24, 0.2, 0.18] : [0.82, 0.24, 0.16];
      for (let i = 0; i < h.homes; i++) {
        const turn = i * 2.4 + h.at, away = 0.0066 * Math.sqrt(i + 0.3);
        const x = cx + Math.cos(turn) * away, z = cz + Math.sin(turn) * away, y = heightAt(grid, x, z) - 0.0006;
        const [a, b, t] = [0.0044, 0.0033, 0.0052];
        const [c, q] = [Math.cos(turn * 1.7), Math.sin(turn * 1.7)];
        const at = (u: number, up: number, v: number): Vec => [x + u * c - v * q, y + up, z + u * q + v * c];
        const [e, f, g, k] = [at(-a, 0, -b), at(a, 0, -b), at(a, 0, b), at(-a, 0, b)];
        const [E, F, H, K] = [at(-a, t, -b), at(a, t, -b), at(a, t, b), at(-a, t, b)];
        const [r, u] = [at(-a, t * 1.7, 0), at(a, t * 1.7, 0)];
        face([e, f, F, E], wall); face([g, k, K, H], wall); face([f, g, H, u, F], wall); face([k, e, E, r, K], wall);
        face([E, F, u, r], roof); face([H, K, r, u], roof);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.houses.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    this.houses.count = data.length / 6;
  }

  protected before() {
    const { gl, spots, grid } = this;
    gl.uniform1i(spots.flow, 2);
    gl.uniform1i(spots.made, 3);
    gl.uniform1f(spots.cells, grid.n);
    gl.uniform1f(spots.metre, grid.unit);
    gl.uniform3fv(spots.cursor, this.cursor);
  }
  draw(camera: Camera, time: number) {
    super.draw(camera, time);
    const { gl, houses } = this;
    gl.useProgram(houses.program);
    gl.bindVertexArray(houses.array);
    gl.uniformMatrix4fv(houses.view, false, this.view);
    gl.drawArrays(gl.TRIANGLES, 0, houses.count);
    gl.bindVertexArray(null);
  }

  /** The direction from the eye through a point of the canvas, in CSS pixels. */
  through(x: number, y: number, at: Vec): Vec {
    const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
    const f = unit(sub(at, this.eye)), s = unit(cross(f, [0, 1, 0])), u = cross(s, f), tan = Math.tan(FOV / 2);
    const [a, b] = [((x / w) * 2 - 1) * tan * (w / h), (1 - (y / h) * 2) * tan];
    return unit([f[0] + s[0] * a + u[0] * b, f[1] + s[1] * a + u[1] * b, f[2] + s[2] * a + u[2] * b]);
  }
}
