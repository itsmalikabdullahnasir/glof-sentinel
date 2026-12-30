import { apply, lookAt, type Mat, perspective, times, type Vec } from "@/game/math";
import { type Grid, heightAt, openSky } from "./grid";

const FLOOR = -0.16;
export const FOV = 0.62;

const vertex = (declare = "", move = "") => `#version 300 es
in vec3 at; in vec4 more; // normal, then open sky (or -1 for the cut sides)
uniform mat4 view; uniform vec3 eye;
${declare}
out vec3 p; out vec3 n; out float sky; out float far;
void main() { p = at; n = more.xyz; sky = more.w; ${move} far = distance(eye, p); gl_Position = view * vec4(p, 1.0); }`;

/** `declare` and `paint` let another scene paint over the land, see flood/scene.ts. */
const fragment = (declare = "", paint = "") => `#version 300 es
precision highp float;
in vec3 p; in vec3 n; in float sky; in float far;
uniform sampler2D photo, film; uniform vec4 frame; uniform vec3 eye; uniform float time, water; uniform vec3 air;
out vec4 color;
${declare}
float wave(vec2 q) { return 0.6 * sin(dot(q, vec2(171.0, 63.0)) + time * 1.1) + 0.5 * sin(dot(q, vec2(-97.0, 211.0)) - time * 0.9) + 0.4 * sin(dot(q, vec2(283.0, -149.0)) + time * 1.6); }
void main() {
  if (sky < -0.5) { // the cut side of the block
    float band = 0.5 + 0.5 * sin(p.y * 95.0 + sin(p.x * 7.0 + p.z * 6.0) * 1.5);
    vec3 earth = mix(vec3(0.20, 0.17, 0.15), vec3(0.31, 0.26, 0.22), band * 0.6);
    earth *= 0.55 + 0.45 * smoothstep(${FLOOR.toFixed(2)}, 0.25, p.y);
    earth *= abs(n.x) > 0.5 ? 0.78 : 1.0;
    color = vec4(earth, 1.0);
    return;
  }
  vec2 uv = p.xz * 0.5 + 0.5;
  vec3 photo_ = pow(texture(photo, uv).rgb, vec3(1.75));
  vec3 up = normalize(n);
  float sun = max(dot(up, normalize(vec3(0.42, 0.62, 0.5))), 0.0);
  vec3 lit = photo_ * (vec3(0.42, 0.48, 0.56) * (0.35 + 0.85 * sky) + vec3(0.98, 0.92, 0.82) * sun * (0.4 + 0.6 * sky));
  lit = lit * 1.22 / (1.0 + lit * 0.42); // keeps the relief in bright snow
  vec2 f = (uv - frame.xy) / frame.zw;
  if (water > 0.5 && f.x > 0.0 && f.x < 1.0 && f.y > 0.0 && f.y < 1.0) {
    vec4 m = texture(film, f); // red: lake, green: how sure, blue: shoreline
    vec3 look = normalize(eye - p);
    vec2 tilt = vec2(wave(p.xz), wave(p.zx + 3.1)) * 0.012;
    vec3 face = normalize(vec3(tilt.x, 1.0, tilt.y));
    float edge = pow(1.0 - max(dot(look, face), 0.0), 3.0);
    vec3 lake = mix(vec3(0.03, 0.36, 0.42), vec3(0.62, 0.84, 0.86), edge * 0.75);
    lake += pow(max(dot(reflect(-look, face), normalize(vec3(0.42, 0.62, 0.5))), 0.0), 90.0) * 0.9;
    vec3 ice = vec3(0.86, 0.91, 0.92) * (0.75 + 0.25 * sun);
    lit = mix(lit, mix(ice, lake, m.g), m.r * 0.94);
    lit = mix(lit, mix(vec3(1.0), vec3(1.0, 0.88, 0.3), m.g), m.b * 0.95);
  }
  ${paint}
  lit = mix(lit, air, clamp((far - 2.0) * 0.09, 0.0, 0.3));
  color = vec4(pow(lit, vec3(0.62)), 1.0);
}`;

export type Extra = { vertex: [string, string]; fragment: [string, string]; names: string[] };
export type Camera = { yaw: number; pitch: number; distance: number; at: Vec };

export class LandScene {
  protected gl: WebGL2RenderingContext;
  protected program: WebGLProgram;
  protected spots: Record<string, WebGLUniformLocation | null> = {};
  private count = 0;
  private photo: WebGLTexture | null = null;
  private film: WebGLTexture | null = null;
  private hasFilm = false;
  view: Mat = new Float32Array(16);
  eye: Vec = [0, 1, 2];

  constructor(protected canvas: HTMLCanvasElement, protected grid: Grid, picture: TexImageSource, private frame: number[], extra?: Extra) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error("no webgl");
    this.gl = gl;
    const program = (this.program = gl.createProgram()!);
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex(...(extra?.vertex ?? []))], [gl.FRAGMENT_SHADER, fragment(...(extra?.fragment ?? []))]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    for (const name of ["view", "eye", "photo", "film", "frame", "time", "water", "air", ...(extra?.names ?? [])]) this.spots[name] = gl.getUniformLocation(program, name);
    this.build();
    this.photo = this.texture(picture, true);
    this.film = this.texture(new ImageData(1, 1), false);
    gl.enable(gl.DEPTH_TEST);
  }

  protected texture(source: TexImageSource, small: boolean) {
    const { gl } = this;
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (small) {
      gl.generateMipmap(gl.TEXTURE_2D);
      const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    return made;
  }

  private build() {
    const { gl, grid } = this;
    const { n, up } = grid;
    const sky = openSky(grid);
    const data: number[] = [];
    const cell = 2 / (n - 1);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const [l, r] = [up[i ? k - 1 : k], up[i < n - 1 ? k + 1 : k]];
        const [b, f] = [up[j ? k - n : k], up[j < n - 1 ? k + n : k]];
        const v = [(l - r) / (2 * cell), 1, (b - f) / (2 * cell)];
        const size = Math.hypot(...v);
        data.push(-1 + i * cell, up[k], -1 + j * cell, v[0] / size, v[1] / size, v[2] / size, sky[k]);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const k = j * n + i;
      index.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    // Four cut sides, so it stands there like a model.
    let next = n * n;
    for (const [side, normal] of [[0, [0, 0, -1]], [1, [0, 0, 1]], [2, [-1, 0, 0]], [3, [1, 0, 0]]] as const) {
      for (let i = 0; i < n; i++) {
        const [a, b] = side === 0 ? [i, 0] : side === 1 ? [i, n - 1] : side === 2 ? [0, i] : [n - 1, i];
        const [x, z] = [-1 + a * cell, -1 + b * cell];
        data.push(x, up[b * n + a], z, ...normal, -1, x, FLOOR, z, ...normal, -1);
        if (i < n - 1) index.push(next, next + 1, next + 2, next + 2, next + 1, next + 3);
        next += 2;
      }
    }
    this.count = index.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
    for (const [name, size, from] of [["at", 3, 0], ["more", 4, 12]] as const) {
      const spot = gl.getAttribLocation(this.program, name);
      gl.enableVertexAttribArray(spot);
      gl.vertexAttribPointer(spot, size, gl.FLOAT, false, 28, from);
    }
  }

  /** The lake on the day shown: red is lake, green how sure, blue the shoreline. */
  setFilm(picture: HTMLCanvasElement) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.film);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    this.hasFilm = true;
  }

  draw(camera: Camera, time: number) {
    const { gl, canvas, spots } = this;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const [w, h] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    // On a tall phone screen the block has to stand further away to fit.
    const distance = camera.distance * Math.max(1, Math.min(1.75, 1.25 / (w / h)));
    const flat = Math.cos(camera.pitch) * distance;
    const eye: Vec = [camera.at[0] + Math.sin(camera.yaw) * flat, camera.at[1] + Math.sin(camera.pitch) * distance, camera.at[2] + Math.cos(camera.yaw) * flat];
    if (Math.abs(eye[0]) < 1.05 && Math.abs(eye[2]) < 1.05) eye[1] = Math.max(eye[1], heightAt(this.grid, eye[0], eye[2]) + 0.03);
    this.eye = eye;
    this.view = times(perspective(FOV, w / h, 0.02, 30), lookAt(eye, camera.at));
    gl.useProgram(this.program);
    gl.bindVertexArray(null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(spots.view, false, this.view);
    gl.uniform3fv(spots.eye, eye);
    gl.uniform4fv(spots.frame, this.frame);
    gl.uniform1f(spots.time, time);
    gl.uniform1f(spots.water, this.hasFilm ? 1 : 0);
    gl.uniform3f(spots.air, 0.32, 0.47, 0.52);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.photo);
    gl.uniform1i(spots.photo, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.film);
    gl.uniform1i(spots.film, 1);
    this.before();
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
  }

  /** For scenes that add to this one: set your own uniforms here. */
  protected before() {}

  /** Where a point is on the canvas, in CSS pixels, or null when it is behind us. */
  project(p: Vec): [number, number] | null {
    const [x, y, , w] = apply(this.view, p);
    if (w <= 0) return null;
    return [((x / w + 1) / 2) * this.canvas.clientWidth, ((1 - y / w) / 2) * this.canvas.clientHeight];
  }

  destroy() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
