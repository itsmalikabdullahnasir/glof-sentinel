// All drawing happens on the graphics card. One shared block of light settings, then a pair of
// programs for land, things (houses, trees, bridge), water and soft dots (cloud, lanterns, people).

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;

const LIGHT = `
uniform mat4 uSunView;
uniform vec3 uSun, uSunColor, uSky, uGround, uFog, uEye;
uniform float uTime, uNight;
uniform sampler2DShadow uShadow;
uniform vec4 uLamps[14];
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float sunlit(vec3 p, vec3 n) {
  vec4 q = uSunView * vec4(p + n * .7, 1.);
  vec3 s = q.xyz * .5 + .5;
  if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1.) return 1.;
  float sum = 0.;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
    sum += texture(uShadow, vec3(s.xy + vec2(i, j) / 2048., s.z - .0012));
  return sum / 9.;
}
vec3 lamps(vec3 p) {
  vec3 sum = vec3(0);
  for (int i = 0; i < 14; i++) {
    vec3 d = p - uLamps[i].xyz;
    sum += uLamps[i].w * vec3(1., .62, .28) / (1. + dot(d, d) * .03);
  }
  return sum;
}
vec3 lit(vec3 albedo, vec3 p, vec3 n) {
  float s = sunlit(p, n);
  float up = n.y * .5 + .5;
  vec3 light = mix(uGround, uSky, up) + uSunColor * max(dot(n, uSun), 0.) * s;
  return albedo * (light + lamps(p));
}
vec3 haze(vec3 c, vec3 p) {
  float far = smoothstep(150., 620., distance(p, uEye)) * .32;
  return mix(c, uFog, far);
}
`;

export const LAND = [
  `${HEAD}
layout(location=0) in vec2 aCell;
layout(location=1) in vec4 aColor;
layout(location=2) in float aSkirt;
uniform sampler2D uLand;
uniform mat4 uView;
out vec3 vPos, vNormal; out vec4 vColor; out float vSkirt;
float h(ivec2 c) { return texelFetch(uLand, clamp(c, ivec2(0), ivec2(127, 319)), 0).r; }
void main() {
  ivec2 c = ivec2(int(aCell.y), int(aCell.x));
  float y = h(c);
  vNormal = normalize(vec3(h(c - ivec2(0, 1)) - h(c + ivec2(0, 1)), 2., h(c - ivec2(1, 0)) - h(c + ivec2(1, 0))));
  vPos = vec3(aCell.x, y - 34. * aSkirt, aCell.y);
  vColor = aColor; vSkirt = aSkirt;
  gl_Position = uView * vec4(vPos, 1.);
}`,
  `${HEAD}${LIGHT}
in vec3 vPos, vNormal; in vec4 vColor; in float vSkirt;
uniform sampler2D uWater;
uniform vec4 uRings[4];
uniform float uCut;
out vec4 o;
void main() {
  vec3 n = normalize(vNormal);
  vec3 c = vColor.rgb;
  if (uCut > .5) {
    // The cut side of the model: layers of earth.
    float y = vPos.y + 1.6 * noise(vPos.xz * .06) + .5 * noise(vPos.xy * .4);
    float band = floor(y / 2.6);
    c = mix(vec3(.16, .25, .27), vec3(.27, .37, .38), hash(vec2(band, 3.)));
    c *= .82 + .3 * smoothstep(.0, .25, fract(y / 2.6));
    o = vec4(haze(c * (uSky * .9 + uSunColor * .35 + lamps(vPos) * .4), vPos), 1.);
    return;
  }
  float rocky = vColor.a;
  float fine = noise(vPos.xz * 1.9 + vPos.y * .9);
  float strata = noise(vec2(vPos.y * 1.25 + noise(vPos.xz * .12) * 5., vPos.x * .035));
  c *= mix(1., .8 + .26 * fine + .2 * strata, rocky);
  c *= .93 + .14 * noise(vPos.xz * 3.7);
  n = normalize(n + rocky * .34 * vec3(noise(vPos.xz * 1.3 + 9.) - .5, 0., noise(vPos.zx * 1.3 + 4.) - .5));
  float wet = texture(uWater, vec2((vPos.z + .5) / 128., (vPos.x + .5) / 320.)).a;
  c = mix(c, vec3(.27, .23, .185), wet * .72 * smoothstep(74., 84., vPos.x));
  vec3 l = lit(c, vPos, n);
  for (int i = 0; i < 4; i++) {
    float r = distance(vPos.xz, uRings[i].xy);
    float ring = smoothstep(1.6, 0., abs(r - uRings[i].z)) + .35 * smoothstep(5., 0., uRings[i].z - r) * step(r, uRings[i].z);
    l += ring * uRings[i].w * vec3(1., .72, .3);
  }
  o = vec4(haze(l, vPos), 1.);
}`,
];

export const THING = [
  `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
uniform mat4 uView, uModel;
out vec3 vPos, vNormal; out vec4 vColor;
void main() {
  vec4 p = uModel * vec4(aPos, 1.);
  vPos = p.xyz; vNormal = mat3(uModel) * aNormal; vColor = aColor;
  gl_Position = uView * p;
}`,
  `${HEAD}${LIGHT}
in vec3 vPos, vNormal; in vec4 vColor;
out vec4 o;
void main() {
  vec3 l = lit(vColor.rgb, vPos, normalize(vNormal));
  l += vColor.a * uNight * vec3(1.25, .82, .4);
  o = vec4(haze(l, vPos), 1.);
}`,
];

export const DEPTH_ONLY = `${HEAD} void main() {}`;

export const WATER = [
  `${HEAD}
layout(location=0) in vec2 aCell;
uniform sampler2D uLand, uWater;
uniform mat4 uView;
out vec3 vPos, vNormal; out vec4 vFlow; out float vBase;
float top(ivec2 c) {
  c = clamp(c, ivec2(0), ivec2(127, 319));
  vec4 l = texelFetch(uLand, c, 0);
  float d = max(texelFetch(uWater, c, 0).r, l.g);
  return d > .02 ? l.r + d : -99.;
}
void main() {
  ivec2 c = ivec2(int(aCell.y), int(aCell.x));
  vec4 l = texelFetch(uLand, c, 0);
  vec4 w = texelFetch(uWater, c, 0);
  float y = top(c), wide = -1.;
  float a = top(c - ivec2(0, 1)), b = top(c + ivec2(0, 1)), d = top(c - ivec2(1, 0)), e = top(c + ivec2(1, 0));
  if (y < -50.) {
    // Dry: sit just under the ground, at the height of any water next to it.
    float m = max(max(a, b), max(d, e));
    // Water next to it goes on under the ground at its own height, which gives a clean shore.
    wide = m > -50. ? min(m - l.r, -.001) : -1.;
    y = m > -50. ? m : l.r - .6;
    vNormal = vec3(0, 1, 0);
  } else {
    a = a < -50. ? y : a; b = b < -50. ? y : b; d = d < -50. ? y : d; e = e < -50. ? y : e;
    vNormal = normalize(vec3(a - b, 2., d - e));
  }
  vPos = vec3(aCell.x, y, aCell.y);
  vFlow = vec4(y < l.r ? wide : max(w.r, l.g), w.g, w.b, w.r);
  vBase = l.g;
  gl_Position = uView * vec4(vPos, 1.);
}`,
  `${HEAD}${LIGHT}
in vec3 vPos, vNormal; in vec4 vFlow; in float vBase;
out vec4 o;
float ripple(vec2 p, vec2 v) {
  float a = fract(uTime * .45), b = fract(uTime * .45 + .5);
  // Long down the valley, narrow across it, and carried along by the current.
  vec2 far = vec2(.5, 1.25);
  vec2 q = p * far, go = clamp(v, -4., 4.) * far * 2.2;
  float x = mix(noise(q - go * a), noise(q + 17. - go * b), abs(a * 2. - 1.));
  float y = mix(noise(q * 2.3 - go * a * 2.3), noise(q * 2.3 + 31. - go * b * 2.3), abs(a * 2. - 1.));
  return x * .62 + y * .38;
}
void main() {
  float depth = vFlow.x;
  if (depth < .005) discard;
  float down = smoothstep(70., 80., vPos.x);
  float flood = down * smoothstep(.05, .5, vFlow.w - vBase * .4);
  vec2 v = mix(vec2(1.7 * down, 0.), vFlow.yz, max(flood, 1. - down)) ;
  float speed = length(v);
  float r = ripple(vPos.xz, v), r2 = ripple(vPos.xz * 1.7 + 5., v);
  vec3 n = normalize(vNormal + (.10 + .16 * min(speed * .3, 1.)) * vec3(r - .5, 0., r2 - .5) * 2.);
  vec3 clear = mix(vec3(.10, .50, .53), vec3(.03, .36, .41), smoothstep(.3, 9., depth));
  vec3 silt = mix(vec3(.50, .42, .33), vec3(.30, .245, .19), smoothstep(.2, 3., depth));
  vec3 c = mix(mix(clear, vec3(.42, .60, .60), down), silt, flood);
  c *= .86 + .3 * r;
  float foam = smoothstep(.60, .86, r * .55 + r2 * .45 + .035 * min(speed, 4.) * flood) * mix(.25, .5, flood) * smoothstep(.6, 2.6, speed);
  foam += flood * smoothstep(.55, .1, depth) * .35;
  c = mix(c, vec3(.88, .92, .9), clamp(foam, 0., .9));
  vec3 eye = normalize(uEye - vPos);
  float edge = pow(1. - max(dot(n, eye), 0.), 4.);
  vec3 l = lit(c, vPos, n);
  l = mix(l, uFog * 1.15 + uSky * .25, edge * .5 * (1. - foam));
  vec3 half_ = normalize(uSun + eye);
  l += uSunColor * pow(max(dot(n, half_), 0.), 90.) * (1.1 - .7 * flood) * sunlit(vPos, vec3(0, 1, 0));
  o = vec4(haze(l, vPos), smoothstep(.0, .22, depth) * mix(.9, .97, flood));
}`,
];

export const DOT = [
  `${HEAD}
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aSpot;   // place, size
layout(location=2) in vec4 aTint;   // colour, strength
layout(location=3) in vec2 aKind;   // 0 cloud, 1 glow, 2 person, 3 spray; and a random number
uniform mat4 uView;
uniform vec3 uRight, uUp;
out vec2 vUv, vKind; out vec4 vTint; out vec3 vPos;
void main() {
  vec2 s = aKind.x == 2. ? vec2(.5, 1.) : vec2(1.);
  vec3 up = aKind.x == 2. ? normalize(uUp + vec3(0., 1., 0.)) : uUp;
  vPos = aSpot.xyz + (uRight * aCorner.x * s.x + up * aCorner.y * s.y) * aSpot.w;
  vUv = aCorner; vTint = aTint; vKind = aKind;
  gl_Position = uView * vec4(vPos, 1.);
}`,
  `${HEAD}${LIGHT}
in vec2 vUv, vKind; in vec4 vTint; in vec3 vPos;
out vec4 o;
void main() {
  float r = length(vUv);
  vec3 c = vTint.rgb; float a;
  if (vKind.x < .5) {
    float puff = noise(vUv * 1.7 + vKind.y * 40. + uTime * .03) * .65 + noise(vUv * 4. + vKind.y * 70. - uTime * .04) * .35;
    a = smoothstep(1., .15, r + (puff - .5) * .9) * smoothstep(1., .65, r) * vTint.a;
    c *= (uSky * 1.05 + uSunColor * (.42 + .3 * vUv.y)) ;
  } else if (vKind.x < 1.5) {
    a = pow(max(1. - r, 0.), 2.2) * vTint.a;
    o = vec4(c * a, 0.); // adds light, covers nothing
    return;
  } else if (vKind.x < 2.5) {
    vec2 p = vUv * vec2(1., 1.);
    float head = length((p - vec2(0., .62)) * vec2(.5, 1.)) - .3;
    float body = max(abs(p.x) - .62 + .3 * max(p.y, 0.), max(p.y - .34, -p.y - 1.));
    float d = min(head, body);
    a = smoothstep(.06, -.02, d) * vTint.a;
    c = mix(c, vec3(.93, .8, .66), step(.34, p.y));
    c *= uSky * 1.2 + uSunColor * .7 + uNight * vec3(.42, .28, .16);
  } else {
    a = smoothstep(1., 0., r) * vTint.a;
    c *= uSky + uSunColor * .7;
  }
  if (a < .004) discard;
  o = vec4(c * a, a);
}`,
];

export const SKY = [
  `${HEAD} out vec2 vUv; void main() { vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vUv * 2. - 1., 1., 1.); }`,
  `${HEAD}
in vec2 vUv; uniform vec3 uTop, uFog; uniform float uNight, uTime, uAspect; out vec4 o;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec3 c = mix(uFog, uTop, smoothstep(.45, 1.05, vUv.y));
  c = mix(c, vec3(.063, .149, .173), smoothstep(.55, .12, vUv.y) * .92);
  vec2 g = vUv * vec2(90. * uAspect, 90.), i = floor(g);
  float s = hash(i), d = length(fract(g) - .5 - .3 * vec2(hash(i + 7.) - .5, hash(i + 3.) - .5));
  c += uNight * step(.965, s) * smoothstep(.13, .0, d) * (.55 + .45 * sin(uTime * 1.4 + s * 900.)) * smoothstep(.45, .8, vUv.y);
  o = vec4(c, 1.);
}`,
];
