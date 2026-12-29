// Draws one valley with WebGL 2: land, water, people and light. Knows nothing about the rules
// beyond the state it is given.
import type { Level, Light } from "./levels.ts";
import { apply, box, cross, lookAt, type Mat, perspective, place, sub, times, unit, type Vec } from "./math.ts";
import { type Game, LEAD, since } from "./rules.ts";
import { DEPTH_ONLY, DOT, LAND, SKY, THING, WATER } from "./shaders.ts";
import { COVER, DAM, makeTerrain, MID, mix, NX, NZ, random, smooth, type Terrain } from "./terrain.ts";
import { buildBridge, buildJeep, buildThings, groundAt, type Mesh, roadY, roadZ } from "./things.ts";
import { BREACH, STEP, Water } from "./water.ts";

type Look = { sun: Vec; sunColor: Vec; sky: Vec; ground: Vec; fog: Vec; top: Vec; night: number };
const LOOKS: Record<Light, Look> = {
  day: {
    sun: unit([-0.35, 0.72, 0.5]),
    sunColor: [1.12, 1.04, 0.88],
    sky: [0.42, 0.5, 0.56],
    ground: [0.24, 0.22, 0.2],
    fog: [0.72, 0.83, 0.83],
    top: [0.29, 0.53, 0.58],
    night: 0,
  },
  dusk: {
    sun: unit([0.72, 0.34, 0.42]),
    sunColor: [1.12, 0.74, 0.48],
    sky: [0.3, 0.4, 0.48],
    ground: [0.19, 0.18, 0.18],
    fog: [0.62, 0.52, 0.43],
    top: [0.09, 0.25, 0.31],
    night: 0.55,
  },
  night: {
    sun: unit([-0.5, 0.62, 0.42]),
    sunColor: [0.36, 0.52, 0.6],
    sky: [0.13, 0.2, 0.24],
    ground: [0.05, 0.065, 0.075],
    fog: [0.045, 0.105, 0.125],
    top: [0.02, 0.05, 0.065],
    night: 1,
  },
};

const PEOPLE = 16; // figures drawn for each village
const FOV = 0.5;
type Program = { id: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };
type Shape = { vao: WebGLVertexArrayObject; count: number };
export type Pin = { x: number; y: number; shown: boolean };

const ease = (t: number) => t * t * (3 - 2 * t);

export class Scene {
  readonly level: Level;
  readonly land: Terrain;
  readonly water: Water;
  /** 0 while cloud hides the lake, 1 when it is gone. */
  reveal = 1;
  private gl: WebGL2RenderingContext;
  private calm: boolean;
  private look: Look;
  private programs: Record<"land" | "thing" | "water" | "dot" | "sky" | "landDepth" | "thingDepth", Program>;
  private grid!: Shape;
  private skirt!: Shape;
  private sheet!: Shape;
  private things: Shape;
  private bridge: Shape;
  private jeep: Shape;
  private dots!: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; data: Float32Array };
  private landTexture: WebGLTexture;
  private waterTexture: WebGLTexture;
  private landData = new Float32Array(NX * NZ * 2);
  private waterData = new Float32Array(NX * NZ * 4);
  private shadow!: { texture: WebGLTexture; frame: WebGLFramebuffer; view: Mat };
  private clouds: { x: number; y: number; z: number; r: number; n: number }[] = [];
  private spray: { x: number; y: number; z: number; r: number; age: number; n: number }[] = [];
  private walkers: { lag: number; side: number; colour: Vec; n: number }[][] = [];
  private jeeps = [0.1, 0.42, 0.78];
  private view: Mat = new Float32Array(16);
  private eye: Vec = [0, 0, 0];
  private clock = 0;
  private owed = 0;
  private fallen = 0;
  private rings: [number, number, number, number][] = [];
  private raised: number[];
  private distance = 400;
  private centre: Vec = [180, 24, MID];
  /** Turned by the player's finger, in radians. */
  turn = 0;
  private width = 1;
  private height = 1;
  /** Room kept free at the edges for text, in pixels: top, right, bottom, left. */
  private margin: [number, number, number, number] = [0, 0, 0, 0];

  constructor(canvas: HTMLCanvasElement, level: Level, calm: boolean) {
    const gl = canvas.getContext("webgl2", { antialias: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2");
    this.gl = gl;
    this.level = level;
    this.calm = calm;
    this.look = LOOKS[level.light];
    this.land = makeTerrain(level);
    this.water = new Water(this.land);
    this.raised = level.villages.map(() => 0);
    this.programs = {
      land: this.program(LAND[0], LAND[1]),
      thing: this.program(THING[0], THING[1]),
      water: this.program(WATER[0], WATER[1]),
      dot: this.program(DOT[0], DOT[1]),
      sky: this.program(SKY[0], SKY[1]),
      landDepth: this.program(LAND[0], DEPTH_ONLY),
      thingDepth: this.program(THING[0], DEPTH_ONLY),
    };
    this.buildLand();
    this.things = this.upload(buildThings(level, this.land));
    this.bridge = this.upload(buildBridge(level));
    this.jeep = this.upload(buildJeep());
    this.buildDots();
    this.landTexture = this.texture(gl.RG32F, gl.RG);
    this.waterTexture = this.texture(gl.RGBA32F, gl.RGBA);
    for (let k = 0; k < NX * NZ; k++) {
      const x = Math.floor(k / NZ);
      const inRiver = 1.25 * smooth(3.4, 1.4, this.land.river[k]) * smooth(DAM + 5, DAM + 13, x);
      this.landData[k * 2 + 1] = inRiver;
    }
    this.sendLand();
    this.sendWater();
    this.castShadows();

    const next = random(level.seed * 7);
    for (let i = 0; i < 74; i++) {
      this.clouds.push({ x: 18 + next() * 80, y: 63 + next() * 15, z: MID - 36 + next() * 72, r: 9 + next() * 11, n: next() });
    }
    const wool: Vec[] = [[0.86, 0.3, 0.22], [0.95, 0.87, 0.7], [0.2, 0.42, 0.5], [0.85, 0.62, 0.2], [0.55, 0.3, 0.4], [0.36, 0.5, 0.3]];
    this.walkers = level.villages.map(() =>
      Array.from({ length: PEOPLE }, () => ({
        lag: 0.2 + next() * 0.18,
        side: next() * 2 - 1,
        colour: wool[Math.floor(next() * wool.length)],
        n: next(),
      })),
    );
  }

  // Set up

  private program(vertex: string, fragment: string): Program {
    const { gl } = this;
    const id = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
      }
      gl.attachShader(id, shader);
    }
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(id) ?? "program");
    }
    const at: Program["at"] = {};
    const count = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(id, i)!.name;
      at[name.replace("[0]", "")] = gl.getUniformLocation(id, name);
    }
    return { id, at };
  }

  private buffer(data: AllowSharedBufferSource, target: number = this.gl.ARRAY_BUFFER) {
    const { gl } = this;
    const b = gl.createBuffer()!;
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }

  private texture(inside: number, format: number) {
    const { gl } = this;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, NZ, NX, 0, format, gl.FLOAT, null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  private colours(): Uint8Array {
    const { height, cover, river, floor } = this.land;
    const out = new Uint8Array(NX * NZ * 4);
    const next = random(5);
    const golden = this.level.light === "dusk";
    for (let k = 0; k < NX * NZ; k++) {
      const x = Math.floor(k / NZ);
      const z = k % NZ;
      const left = height[Math.max(k - 1, 0)];
      const slope = Math.max(Math.abs(height[k] - left), Math.abs(height[k] - height[Math.max(k - NZ, 0)]));
      const rise = height[k] - floor(x);
      let c: Vec = [0.5, 0.43, 0.36];
      let rocky = 1;
      const scree = smooth(1.5, 0.5, slope);
      c = [mix(c[0], 0.62, scree), mix(c[1], 0.55, scree), mix(c[2], 0.46, scree)];
      if (rise < 12) {
        const grass = smooth(11, 3, rise) * smooth(1.1, 0.4, slope) * 0.6;
        c = [mix(c[0], golden ? 0.55 : 0.42, grass), mix(c[1], 0.46, grass), mix(c[2], 0.25, grass)];
      }
      if (river[k] < 4.4) c = [0.6, 0.57, 0.52];
      if (cover[k] === COVER.field) {
        // Small terraced plots in different crops.
        const plot = Math.floor(river[k] / 2.4) * 7 + Math.floor(x / 4.5) * 13;
        const crops: Vec[] = golden
          ? [[0.72, 0.56, 0.25], [0.62, 0.52, 0.27], [0.5, 0.5, 0.26], [0.78, 0.62, 0.32]]
          : [[0.4, 0.56, 0.24], [0.5, 0.62, 0.28], [0.35, 0.48, 0.23], [0.66, 0.62, 0.32]];
        c = crops[Math.abs(plot) % 4];
        rocky = 0.1;
        if (slope > 0.2) c = [0.5, 0.45, 0.38];
      }
      if (cover[k] === COVER.moraine) c = [0.47, 0.44, 0.41];
      const snow = smooth(66, 78, height[k] + 7 * (next() - 0.5)) * smooth(3.4, 1.4, slope);
      if (snow > 0) {
        c = [mix(c[0], 0.93, snow), mix(c[1], 0.96, snow), mix(c[2], 0.98, snow)];
        rocky *= 1 - snow * 0.85;
      }
      if (cover[k] === COVER.ice) {
        const crack = smooth(0.5, 1.6, slope);
        c = [mix(0.86, 0.4, crack), mix(0.94, 0.68, crack), mix(0.96, 0.76, crack)];
        // Rubble lies on the ice in stripes.
        const dirt = x > 60 ? 0.45 * next() : 0.55 * smooth(0.55, 0.9, Math.sin((z - MID) * 0.62 + Math.sin(x / 9)));
        c = [mix(c[0], 0.42, dirt), mix(c[1], 0.4, dirt), mix(c[2], 0.38, dirt)];
        rocky = 0.12;
      }
      const tone = 0.95 + next() * 0.1;
      out[k * 4] = Math.min(c[0] * tone * 255, 255);
      out[k * 4 + 1] = Math.min(c[1] * tone * 255, 255);
      out[k * 4 + 2] = Math.min(c[2] * tone * 255, 255);
      out[k * 4 + 3] = rocky * 255;
    }
    return out;
  }

  private buildLand() {
    const { gl } = this;
    const cells = new Float32Array(NX * NZ * 2);
    for (let k = 0; k < NX * NZ; k++) {
      cells[k * 2] = Math.floor(k / NZ);
      cells[k * 2 + 1] = k % NZ;
    }
    const cellBuffer = this.buffer(cells);
    const colour = this.buffer(this.colours() as Uint8Array<ArrayBuffer>);
    const index = new Uint16Array((NX - 1) * (NZ - 1) * 6);
    let n = 0;
    for (let x = 0; x < NX - 1; x++) {
      for (let z = 0; z < NZ - 1; z++) {
        const k = x * NZ + z;
        index.set([k, k + 1, k + NZ, k + 1, k + NZ + 1, k + NZ], n);
        n += 6;
      }
    }
    const indexBuffer = this.buffer(index, gl.ELEMENT_ARRAY_BUFFER);
    const grid = (withColour: boolean) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, cellBuffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      if (withColour) {
        gl.bindBuffer(gl.ARRAY_BUFFER, colour);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.bindVertexArray(null);
      return { vao, count: n };
    };
    this.grid = grid(true);
    this.sheet = grid(false);

    // The cut sides: near edge, then both ends.
    const side: number[] = [];
    const strip = (cells: [number, number][]) => {
      for (let i = 0; i < cells.length - 1; i++) {
        const [a, b] = [cells[i], cells[i + 1]];
        for (const [c, s] of [[a, 0], [a, 1], [b, 0], [b, 0], [a, 1], [b, 1]] as const) side.push(c[0], c[1], s);
      }
    };
    strip(Array.from({ length: NX }, (_, x) => [x, NZ - 1]));
    strip(Array.from({ length: NZ }, (_, z) => [NX - 1, NZ - 1 - z]));
    strip(Array.from({ length: NZ }, (_, z) => [0, z]));
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    this.buffer(new Float32Array(side));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 12, 8);
    gl.bindVertexArray(null);
    this.skirt = { vao, count: side.length / 3 };
  }

  private upload(mesh: Mesh): Shape {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    this.buffer(new Float32Array(mesh.data));
    for (const [slot, size, at] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]]) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 40, at);
    }
    gl.bindVertexArray(null);
    return { vao, count: mesh.data.length / 10 };
  }

  private buildDots() {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    this.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const data = new Float32Array(700 * 10);
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (const [slot, size, at] of [[1, 4, 0], [2, 4, 16], [3, 2, 32]]) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 40, at);
      gl.vertexAttribDivisor(slot, 1);
    }
    gl.bindVertexArray(null);
    this.dots = { vao, buffer, data };
  }

  private sendLand() {
    const { gl, landData } = this;
    const { ground } = this.water;
    for (let k = 0; k < ground.length; k++) landData[k * 2] = ground[k];
    gl.bindTexture(gl.TEXTURE_2D, this.landTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NZ, NX, gl.RG, gl.FLOAT, landData);
  }

  private sendWater() {
    const { gl, waterData } = this;
    const { depth, speedX, speedZ, wet } = this.water;
    for (let k = 0, i = 0; k < depth.length; k++) {
      waterData[i++] = depth[k];
      waterData[i++] = speedX[k];
      waterData[i++] = speedZ[k];
      waterData[i++] = wet[k];
    }
    gl.bindTexture(gl.TEXTURE_2D, this.waterTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NZ, NX, gl.RGBA, gl.FLOAT, waterData);
  }

  /** The light does not move during a round, so the shadows are worked out once. */
  private castShadows() {
    const { gl } = this;
    const size = 2048;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const frame = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    const middle: Vec = [NX / 2, 30, NZ / 2];
    const { sun } = this.look;
    const from = lookAt([middle[0] + sun[0] * 300, middle[1] + sun[1] * 300, middle[2] + sun[2] * 300], middle);
    let [l, r, b, t] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const x of [0, NX]) for (const y of [-2, 100]) for (const z of [0, NZ]) {
      const p = apply(from, [x, y, z]);
      [l, r, b, t] = [Math.min(l, p[0]), Math.max(r, p[0]), Math.min(b, p[1]), Math.max(t, p[1])];
    }
    const view = times(box(l, r, b, t, 20, 620), from);
    this.shadow = { texture, frame, view };
    gl.viewport(0, 0, size, size);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    let p = this.programs.landDepth;
    gl.useProgram(p.id);
    gl.uniformMatrix4fv(p.at.uView, false, view);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.landTexture);
    gl.uniform1i(p.at.uLand, 0);
    gl.bindVertexArray(this.grid.vao);
    gl.drawElements(gl.TRIANGLES, this.grid.count, gl.UNSIGNED_SHORT, 0);
    p = this.programs.thingDepth;
    gl.useProgram(p.id);
    gl.uniformMatrix4fv(p.at.uView, false, view);
    gl.uniformMatrix4fv(p.at.uModel, false, place(0, 0, 0));
    gl.bindVertexArray(this.things.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.things.count);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // Camera

  resize(width: number, height: number, ratio: number, margin: [number, number, number, number]) {
    const canvas = this.gl.canvas as HTMLCanvasElement;
    canvas.width = Math.max(Math.round(width * ratio), 1);
    canvas.height = Math.max(Math.round(height * ratio), 1);
    this.width = width;
    this.height = height;
    this.margin = margin;
    this.fit();
  }

  private aim(extra = 0): { eye: Vec; direction: Vec } {
    const tall = this.width / this.height < 0.95;
    const round = (tall ? 1.28 : 0.04) + this.turn + extra;
    const up = tall ? 0.68 : 0.74;
    const direction: Vec = [Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up)];
    const { centre, distance } = this;
    return {
      direction,
      eye: [centre[0] + direction[0] * distance, centre[1] + direction[1] * distance, centre[2] + direction[2] * distance],
    };
  }

  private setView(extra = 0) {
    const { eye } = this.aim(extra);
    this.eye = eye;
    // The free part of the screen is not in its middle, so shift the picture.
    const [top, right, bottom, left] = this.margin;
    const shift = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (left - right) / this.width, (bottom - top) / this.height, 0, 1]);
    this.view = times(times(shift, perspective(FOV, this.width / this.height, 20, 1600)), lookAt(eye, this.centre));
  }

  /** Stands as close as it can while every village, its high ground and the lake stay in view. */
  private fit() {
    const { land } = this;
    const must: Vec[] = [[40, 72, MID], [NX - 14, 2, MID], [DAM, 66, MID - 22]];
    for (const p of [...land.homes, ...land.safe]) must.push([p.x, p.y + 9, p.z], [p.x, p.y, p.z]);
    const [top, right, bottom, left] = this.margin;
    const wide = this.width - left - right;
    const high = this.height - top - bottom;
    this.centre = [180, 24, MID];
    this.distance = 420;
    for (let i = 0; i < 24; i++) {
      this.setView();
      let [l, r, t, b] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of must) {
        const s = this.project(p);
        [l, r, t, b] = [Math.min(l, s.x), Math.max(r, s.x), Math.min(t, s.y), Math.max(b, s.y)];
      }
      // Slide so that the picture is centred, then step in or out.
      const perPixel = (2 * Math.tan(FOV / 2) * this.distance) / this.height;
      const { direction } = this.aim();
      const side = unit(cross([0, 1, 0], direction));
      const flat = unit([direction[0], 0, direction[2]]);
      const dx = ((l + r) / 2 - (left + wide / 2)) * perPixel;
      const dy = (((t + b) / 2 - (top + high / 2)) * perPixel) / Math.max(direction[1], 0.3);
      this.centre = [this.centre[0] + side[0] * dx + flat[0] * dy, 24, this.centre[2] + side[2] * dx + flat[2] * dy];
      const fill = Math.max((r - l) / wide, (b - t) / high);
      this.distance *= mix(1, fill, 0.8);
    }
    this.setView();
  }

  project(p: Vec): Pin {
    const c = apply(this.view, p);
    return { x: (c[0] / c[3] + 1) * 0.5 * this.width, y: (1 - c[1] / c[3]) * 0.5 * this.height, shown: c[3] > 0 };
  }

  /** Where the name of a village goes. */
  pin(i: number): Pin {
    const h = this.land.homes[i];
    return this.project([h.x, h.y + 6, h.z]);
  }
  pinBridge(): Pin | null {
    const b = this.level.bridge;
    return b ? this.project([b.x, this.land.floor(b.x) + 8, this.land.riverZ(b.x)]) : null;
  }
  pinLake(): Pin {
    return this.project([50, 68, MID]);
  }

  get size() {
    return { width: this.width, height: this.height };
  }

  // Moving things

  /** Lets the water run. `game` is null on the start screen, where nothing happens. */
  private flow(dt: number, game: Game | null) {
    const real = game && game.alarm >= 0 && game.alarms[game.alarm].real;
    if (!real && this.water.open === 0) return;
    this.owed = Math.min(this.owed + dt, 0.25);
    let moved = false;
    while (this.owed >= STEP) {
      this.owed -= STEP;
      if (this.water.open < 1 && game) {
        const gap = Math.min(Math.max(((since(game) - this.owed - LEAD) * this.level.pace) / BREACH, 0), 1);
        if (gap > 0) this.water.breach(gap);
      }
      this.water.step(STEP * this.level.pace);
      moved = true;
    }
    if (moved) {
      if (this.water.open > 0) this.sendLand();
      this.sendWater();
    }
  }

  private path(i: number, t: number, side: number): Vec {
    const { level, land } = this;
    const [home, safe] = [land.homes[i], land.safe[i]];
    const v = level.villages[i];
    let x: number;
    let z: number;
    if (v.overBridge && level.bridge) {
      const b = level.bridge.x;
      const near = land.riverZ(b) + v.side * 7;
      const far = land.riverZ(b) - v.side * 7;
      const stops: [number, number][] = [[home.x, home.z], [b, near], [b, far], [safe.x, safe.z]];
      const at = Math.min(t * 3, 2.999);
      const [p, q] = [stops[Math.floor(at)], stops[Math.floor(at) + 1]];
      x = mix(p[0], q[0], at % 1);
      z = mix(p[1], q[1], at % 1);
      if (Math.floor(at) === 1) return [x + side * 0.6, land.floor(b) + 3.2, z];
    } else {
      x = mix(home.x, safe.x, t) + Math.sin(t * Math.PI * 3) * 2.4;
      z = mix(home.z, safe.z, t);
    }
    const loose = t < 0.06 || t > 0.94 ? 3.4 : 0.7;
    x += side * loose;
    z += Math.sin(side * 40) * loose * 0.6;
    return [x, groundAt(land, x, z), z];
  }

  ring(i: number) {
    if (this.calm) return;
    const h = this.land.homes[i];
    this.rings = [[h.x, h.z, 0, 1] as [number, number, number, number], ...this.rings].slice(0, 4);
  }

  render(dt: number, game: Game | null) {
    const { gl, look, land, level, programs } = this;
    if (gl.isContextLost()) return;
    this.clock += dt;
    this.flow(dt, game);
    const time = this.calm ? this.clock * 0.4 : this.clock;
    const sway = this.calm ? 0 : Math.sin(this.clock * 0.11) * 0.035;
    this.setView(sway);
    for (const r of this.rings) {
      r[2] += dt * 9;
      r[3] = Math.max(1 - r[2] / 26, 0);
    }

    const dots = this.dots.data;
    let n = 0;
    const dot = (p: Vec, size: number, c: Vec, a: number, kind: number, seed = 0) => {
      if (n >= 700) return;
      dots.set([p[0], p[1], p[2], size, c[0], c[1], c[2], a, kind, seed], n * 10);
      n++;
    };
    const right = unit(cross(sub(this.centre, this.eye), [0, 1, 0]));
    const up = unit(cross(right, sub(this.centre, this.eye)));
    const dark = look.night;

    // People, and lanterns after dark.
    level.villages.forEach((v, i) => {
      const s = game?.villages[i];
      const share = s?.up ?? 0;
      this.raised[i] += (share - this.raised[i]) * Math.min(dt * 6, 1);
      this.walkers[i].forEach((w, j) => {
        const done = (j + 1) / PEOPLE;
        const t = Math.min(Math.max((share - done + w.lag) / w.lag, 0), 1);
        const stuck = s?.cut && t < 0.999;
        const p = this.path(i, ease(t), w.side);
        // Those still low when the water comes wait on roofs and slopes for the rescue teams.
        if (stuck) p[1] = Math.max(p[1], land.homes[i].y + 5.5);
        const moving = t > 0 && t < 1 && !s?.cut;
        const bob = moving && !this.calm ? Math.abs(Math.sin(this.clock * 7 + w.n * 9)) * 0.25 : 0;
        dot([p[0], p[1] + 1 + bob, p[2]], 0.95, w.colour, 1, 2, w.n);
        if (dark > 0.4 && (t > 0 || stuck)) dot([p[0], p[1] + 1.4, p[2]], 2.8, [1, 0.66, 0.28], (t < 1 ? 0.8 : 0.22) * dark, 1);
      });
    });
    // The runner, brighter than the rest.
    if (game) {
      const x = game.runner.x;
      const z = roadZ(level, land, x);
      const p: Vec = [x, roadY(level, land, x), z];
      const running = game.runner.to !== null;
      dot([p[0], p[1] + 1.5 + (running && !this.calm ? Math.abs(Math.sin(this.clock * 10)) * 0.4 : 0), p[2]], 1.4, [1, 0.72, 0.16], 1, 2);
      dot([p[0], p[1] + 1.6, p[2]], running ? 5.5 : 3.2, [1, 0.72, 0.25], 0.35 + 0.4 * dark, 1);
    }
    // Fires where people gather, and the first lamps.
    const lamps = new Float32Array(14 * 4);
    level.villages.forEach((_, i) => {
      const [h, s] = [land.homes[i], land.safe[i]];
      const flicker = this.calm ? 1 : 0.9 + 0.1 * Math.sin(this.clock * 9 + i * 3) * Math.sin(this.clock * 5.3);
      const fire = Math.min(this.raised[i] * 3, 1) * flicker;
      const low = game?.villages[i].cut ? 0.12 : 1;
      lamps.set([h.x, h.y + 4, h.z, dark * 0.62 * low], i * 8);
      lamps.set([s.x, s.y + 2.5, s.z, fire * (0.25 + dark * 1.1)], i * 8 + 4);
      if (fire > 0.02) {
        dot([s.x, s.y + 1, s.z], 4.5 + dark * 3, [1, 0.56, 0.2], 0.55 * fire, 1);
        dot([s.x, s.y + 0.8, s.z], 1.5, [1, 0.88, 0.5], fire, 1);
      }
    });

    // Spray at the head of the flood.
    if (this.water.open > 0.1 && !this.calm) {
      const { depth, speedX, speedZ, ground, front } = this.water;
      for (let i = 0; i < 26; i++) {
        const x = Math.round(front - Math.random() ** 2 * 26);
        const z = Math.round(land.riverZ(x) + (Math.random() - 0.5) * 16);
        const k = x * NZ + z;
        if (x < DAM || !(depth[k] > 0.2) || Math.hypot(speedX[k], speedZ[k]) < 1.6) continue;
        this.spray.push({ x, y: ground[k] + depth[k], z, r: 0.8 + Math.random() * 1.4, age: 0, n: Math.random() });
        if (this.spray.length > 130) this.spray.shift();
      }
    }
    for (const s of this.spray) {
      s.age += dt;
      s.x += dt * 1.8;
      s.y += dt * 1.3;
      if (s.age < 1.6) dot([s.x, s.y, s.z], s.r * (1 + s.age * 1.5), [0.86, 0.84, 0.8], 0.3 * (1 - s.age / 1.6), 3, s.n);
    }
    // Cloud over the lake, blown apart when the player gets a clear answer.
    for (const c of this.clouds) {
      const gone = smooth(c.n * 0.5, c.n * 0.5 + 0.5, this.reveal);
      if (gone > 0.99) continue;
      const drift = this.calm ? 0 : Math.sin(this.clock * 0.13 + c.n * 30) * 3;
      dot([c.x + drift, c.y + gone * 16, c.z - gone * 14], c.r * (1 + gone * 0.5), [1, 1, 1], 0.8 * (1 - gone), 0, c.n);
    }

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(this.grid.vao);
    gl.useProgram(programs.sky.id);
    gl.uniform3fv(programs.sky.at.uTop, look.top);
    gl.uniform3fv(programs.sky.at.uFog, look.fog);
    gl.uniform1f(programs.sky.at.uNight, dark);
    gl.uniform1f(programs.sky.at.uTime, time);
    gl.uniform1f(programs.sky.at.uAspect, this.width / this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.landTexture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.waterTexture);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow.texture);
    const start = (p: Program) => {
      gl.useProgram(p.id);
      gl.uniformMatrix4fv(p.at.uView, false, this.view);
      gl.uniformMatrix4fv(p.at.uSunView, false, this.shadow.view);
      gl.uniform3fv(p.at.uSun, look.sun);
      gl.uniform3fv(p.at.uSunColor, look.sunColor);
      gl.uniform3fv(p.at.uSky, look.sky);
      gl.uniform3fv(p.at.uGround, look.ground);
      gl.uniform3fv(p.at.uFog, look.fog);
      gl.uniform3fv(p.at.uEye, this.eye);
      gl.uniform1f(p.at.uTime, time);
      gl.uniform1f(p.at.uNight, dark);
      gl.uniform4fv(p.at.uLamps, lamps);
      gl.uniform1i(p.at.uLand, 0);
      gl.uniform1i(p.at.uWater, 1);
      gl.uniform1i(p.at.uShadow, 2);
      return p.at;
    };
    let at = start(programs.land);
    const rings = new Float32Array(16);
    this.rings.forEach((r, i) => rings.set(r, i * 4));
    gl.uniform4fv(at.uRings, rings);
    gl.uniform1f(at.uCut, 0);
    gl.bindVertexArray(this.grid.vao);
    gl.drawElements(gl.TRIANGLES, this.grid.count, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(at.uCut, 1);
    gl.bindVertexArray(this.skirt.vao);
    gl.vertexAttrib4f(1, 0, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, this.skirt.count);

    at = start(programs.thing);
    const draw = (shape: Shape, model: Mat) => {
      gl.uniformMatrix4fv(at.uModel, false, model);
      gl.bindVertexArray(shape.vao);
      gl.drawArrays(gl.TRIANGLES, 0, shape.count);
    };
    draw(this.things, place(0, 0, 0));
    const b = level.bridge;
    if (b) {
      this.fallen = game?.bridge.cut ? Math.min(this.fallen + dt * 0.5, 1) : 0;
      const f = this.fallen;
      if (f < 1) {
        draw(this.bridge, place(b.x + f * f * 14, land.floor(b.x) + 3 - f * f * 9, land.riverZ(b.x), f * 0.5, f * 1.1));
      }
      this.jeeps.forEach((j, i) => {
        // Traffic goes back and forth over the bridge until it is closed.
        const shut = game?.bridge.closed || game?.bridge.cut;
        const way = i % 2 ? -1 : 1;
        let x = b.x + (j - 0.5) * 84;
        const step = (dt / 84) * 6.5 * way;
        const next = x + step * 84;
        const stop = way > 0 ? next > b.x - 9 - i * 2 && next < b.x + 4 : next < b.x + 9 + i * 2 && next > b.x - 4;
        if (!(shut && stop)) {
          this.jeeps[i] = (j + step + 1) % 1;
          x = b.x + (this.jeeps[i] - 0.5) * 84;
        }
        const z = roadZ(level, land, x);
        const turn = Math.atan2(-(roadZ(level, land, x + 0.6) - roadZ(level, land, x - 0.6)), 1.2) + (way < 0 ? Math.PI : 0);
        const y = roadY(level, land, x);
        if (this.water.near(x, z, 1) < 0.4) {
          draw(this.jeep, place(x, y, z, turn));
        }
      });
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    start(programs.water);
    gl.bindVertexArray(this.sheet.vao);
    gl.drawElements(gl.TRIANGLES, this.sheet.count, gl.UNSIGNED_SHORT, 0);

    gl.depthMask(false);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    at = start(programs.dot);
    gl.uniform3fv(at.uRight, right);
    gl.uniform3fv(at.uUp, up);
    gl.bindVertexArray(this.dots.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dots.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dots, 0, n * 10);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  /** How loud the water is, from 0 to 1. */
  get roar() {
    return Math.min(this.water.open * 1.2, 1);
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
