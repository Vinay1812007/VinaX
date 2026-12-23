/** GLSL (WebGL2) for the greeting scenes. Lit colours are added up in linear light, then toned for the screen. */

/** The backdrop: shared, so a floor can melt into exactly what is behind it. */
const BACKDROP = `
uniform vec3 uBgTop, uBgLow, uBgGlow;
uniform vec4 uBgAt; // centre x, y (0..1), reach, height / width
vec3 backdrop(vec2 uv) {
  vec3 c = mix(uBgLow, uBgTop, smoothstep(0.0, 1.0, uv.y));
  vec2 d = (uv - uBgAt.xy) * vec2(1.0, uBgAt.w);
  c += uBgGlow * exp(-dot(d, d) / (uBgAt.z * uBgAt.z));
  // A grain under one step of 8-bit colour: no bands in the dark.
  return c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
}`;

export const BACK_VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 1.0, 1.0); }`;

export const BACK_FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
out vec4 o;
${BACKDROP}
void main() { o = vec4(backdrop(gl_FragCoord.xy / uSize), 1.0); }`;

const SOLID_IN = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNor;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMat;
uniform mat4 uModel, uView;
uniform float uTime;
vec3 world() {
  vec3 p = aPos;
  // Flames lean and stretch; each by its own place, so no two move together.
  float ph = floor(aPos.x * 9.0) * 1.7 + floor(aPos.z * 9.0) * 2.3;
  p.x += aMat.w * (sin(uTime * 7.0 + ph) + 0.5 * sin(uTime * 13.0 + ph * 2.0));
  p.z += aMat.w * 0.7 * cos(uTime * 8.5 + ph);
  return (uModel * vec4(p, 1.0)).xyz;
}`;

export const SHADOW_VS = `#version 300 es
${SOLID_IN}
void main() { gl_Position = uView * vec4(world(), 1.0); }`;

export const SHADOW_FS = `#version 300 es
precision mediump float;
void main() {}`;

export const SOLID_VS = `#version 300 es
${SOLID_IN}
uniform mat4 uSun;
uniform float uMirror;
out vec3 vPos, vNor, vCol, vSun, vOwn;
out vec4 vMat;
void main() {
  vec3 p = world();
  vPos = p;
  vOwn = aPos;
  mat3 m = mat3(uModel);
  // Right-angled axes, any scale: divide by each axis' length squared.
  vNor = m * (aNor / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])));
  vCol = aCol;
  vMat = aMat;
  vec4 s = uSun * vec4(p + normalize(vNor) * 0.025, 1.0);
  vSun = s.xyz * 0.5 + 0.5;
  // A mirrored copy under the floor: lit as the real one, drawn upside down.
  if (uMirror > 0.0) p.y = -p.y;
  gl_Position = uView * vec4(p, 1.0);
}`;

export const SOLID_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos, vNor, vCol, vSun, vOwn;
in vec4 vMat;
uniform vec3 uFlash, uFlashAt, uEye, uSunDir, uSunCol, uLampAt, uLampCol, uSky, uHorizon, uGround;
uniform vec2 uSize, uMelt;
uniform float uFoil, uMirror, uShown, uGlass;
uniform sampler2DShadow uShadow;
out vec4 o;
${BACKDROP}

float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

float lit() {
  vec3 s = vSun;
  if (s.z >= 1.0 || any(lessThan(s.xy, vec2(0.0))) || any(greaterThan(s.xy, vec2(1.0)))) return 1.0;
  float sum = 0.0;
  vec2 px = 1.6 / vec2(textureSize(uShadow, 0));
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += texture(uShadow, vec3(s.xy + vec2(x, y) * px, s.z - 0.0015));
  return sum / 9.0;
}

/** The room a shiny thing sees: floor, horizon, sky and two soft lamps. */
vec3 room(vec3 r, float rough) {
  vec3 c = mix(uGround, uHorizon, smoothstep(-0.55 - rough, 0.08 + rough, r.y));
  c = mix(c, uSky, smoothstep(0.0 - rough, 0.75 + rough, r.y));
  float w = 0.05 + rough * 0.35;
  float key = smoothstep(0.86 - w, 0.86 + w, dot(r, normalize(vec3(-0.55, 0.65, 0.6))));
  float strip = smoothstep(0.93 - w, 0.93 + w, dot(r, normalize(vec3(0.85, 0.15, 0.45))));
  return c + uSunCol * (key * 1.5 + strip * 0.9) * (1.0 - rough * 0.6);
}

vec3 tone(vec3 x) {
  x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return pow(x, vec3(1.0 / 2.2));
}

void main() {
  if (uMirror > 0.0 && vPos.y < 0.0) discard;
  vec3 n = normalize(vNor);
  if (uFoil > 0.0) {
    // Balloon foil: shallow creases that catch the lamps.
    vec3 q = vOwn * vec3(9.0, 9.0, 5.0);
    float e = 0.12;
    float a = noise(q);
    n = normalize(n + uFoil * (vec3(noise(q + vec3(e, 0, 0)), noise(q + vec3(0, e, 0)), noise(q + vec3(0, 0, e))) - a) / e);
  }
  vec3 v = normalize(uEye - vPos);
  float metal = vMat.x, rough = 1.0 - vMat.y;
  float nv = max(dot(n, v), 0.0);
  float shade = lit();
  float sun = max(dot(n, uSunDir) * 0.85 + 0.15, 0.0) * shade;
  vec3 toLamp = uLampAt - vPos;
  float far2 = dot(toLamp, toLamp);
  float lamp = max(dot(n, toLamp / sqrt(far2)) * 0.6 + 0.4, 0.0) / (1.0 + far2 * 0.7);
  vec3 soft = mix(uGround, uSky, n.y * 0.5 + 0.5) + uHorizon * 0.35;
  vec3 toFlash = normalize(uFlashAt - vPos);
  vec3 light = uSunCol * sun + uLampCol * lamp + soft + uFlash * (max(dot(n, toFlash), 0.0) * 0.9 + 0.12);
  vec3 seen = room(reflect(-v, n), rough * 0.8) * mix(0.55, 1.0, shade);
  // A shell going off behind glints round the edges of whatever stands before it.
  seen += uFlash * smoothstep(0.55, 1.0, dot(reflect(-v, n), toFlash)) * 3.0;
  float edge = pow(1.0 - nv, 5.0) * (1.0 - 0.7 * vMat.x); // metal keeps its own colour to the rim
  vec3 f0 = mix(vec3(0.04), vCol, metal);
  vec3 fres = f0 + (max(vec3(vMat.y), f0) - f0) * edge;
  vec3 h = normalize(v + uSunDir);
  float shine = pow(max(dot(n, h), 0.0), mix(12.0, 220.0, vMat.y * vMat.y)) * (0.15 + 3.0 * vMat.y) * shade;
  vec3 c = vCol * (1.0 - metal) * light * 0.72 + seen * fres * mix(vMat.y, 1.15, metal) + uSunCol * shine * mix(vec3(0.25), vCol, metal);
  c = mix(c, vCol * vMat.z, clamp(vMat.z, 0.0, 1.0));
  c = tone(c);
  vec3 back = backdrop(gl_FragCoord.xy / uSize);
  if (uMelt.y > 0.0) c = mix(c, back, smoothstep(uMelt.x, uMelt.y, length(vPos.xz)));
  if (uMirror > 0.0) c = mix(back, c, uMirror * (1.0 - smoothstep(0.0, 1.3, vPos.y)));
  o = vec4(mix(back, c, uShown), uGlass);
}`;

/** Soft points: lights that twinkle, falling snow, rockets and their bursts. */
export const POINT_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aVel;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aHow; // size, phase, start, kind
uniform mat4 uModel, uView;
uniform float uTime, uTall, uShown, uMirror;
out vec3 vCol;
out float vHard;
void main() {
  vec3 p = aPos;
  float a = 1.0, size = aHow.x, kind = aHow.w, heat = 0.0;
  vHard = 0.0;
  if (kind < 0.5) {            // a light that comes on, then twinkles
    a = smoothstep(aHow.z, aHow.z + 0.5, uTime) * (0.72 + 0.28 * sin(uTime * (1.4 + fract(aHow.y) * 1.6) + aHow.y * 6.283));
    p = (uModel * vec4(p, 1.0)).xyz;
  } else if (kind < 1.5) {     // snow: falls, drifts, comes round again (aVel.xz drift, aVel.y speed)
    float h = 9.0;
    p.y = mod(aPos.y - uTime * aVel.y, h) - 2.6;
    p.x += sin(uTime * 0.6 + aHow.y * 6.283) * aVel.x;
    p.z += cos(uTime * 0.5 + aHow.y * 6.283) * aVel.z;
    a = smoothstep(-2.6, -1.6, p.y) * smoothstep(h - 2.6, h - 3.8, p.y) * 0.85;
    vHard = 0.6;
  } else if (kind > 3.5) {     // smoke: swells and drifts after a burst
    float s = mod(max(uTime - aHow.z, 0.0), 6.4) - 1.1;
    a = uTime < aHow.z || s < 0.0 ? 0.0 : smoothstep(0.0, 0.6, s) * (1.0 - smoothstep(1.4, 4.6, s));
    p += aVel * s;
    size *= 1.0 + s * 0.35;
    vHard = -1.0;
  } else {                     // a firework, over and over: 2 = rocket, 3 = burst (aHow.y = trail lag, aHow.z = start)
    const float EVERY = 6.4, RISE = 0.9;
    float t = mod(max(uTime - aHow.z, 0.0), EVERY) - aHow.y;
    if (uTime < aHow.z || t < 0.0) a = 0.0;
    if (kind < 2.5) {
      float k = clamp(t / RISE, 0.0, 1.0);
      p.y = mix(aPos.y - 5.0, aPos.y, 1.0 - (1.0 - k) * (1.0 - k));
      a *= step(t, RISE) * (1.0 - aHow.y * 5.0);
    } else {
      float s = t - RISE;
      float drag = (1.0 - exp(-2.1 * s)) / 2.1;
      p += aVel * drag - vec3(0.0, 0.42 * s * s, 0.0);
      a *= step(0.0, s) * (1.0 - smoothstep(1.0, 2.3, s)) * (1.0 - aHow.y * 3.2);
      // White hot, then its own colour; embers gutter as they die.
      a *= mix(1.0, 0.35 + 0.65 * abs(sin(s * 23.0 + aVel.x * 40.0)), smoothstep(0.8, 1.6, s));
      heat = exp(-7.0 * s);
    }
  }
  if (uMirror > 0.0) { a *= 0.75 * step(0.0, p.y); p.y = -p.y; }
  gl_Position = uView * vec4(p, 1.0);
  gl_PointSize = clamp(size * uTall / gl_Position.w, 0.0, 512.0);
  if (a <= 0.003) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); a = 0.0; }
  vCol = mix(aCol, vec3(1.0, 0.95, 0.85), heat) * a * uShown;
}`;

export const POINT_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
in float vHard;
out vec4 o;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (vHard < -0.5) { float m = max(1.0 - d * d, 0.0); o = vec4(vCol * m * m, 0.0); return; }
  float soft = pow(max(1.0 - d, 0.0), 2.4) + 0.9 * smoothstep(0.24, 0.05, d);
  float flake = smoothstep(1.0, 0.35, d);
  o = vec4(vCol * mix(soft, flake, step(0.5, vHard)), 0.0);
}`;

/** Paper confetti that tumbles as it falls. */
export const PAPER_VS = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSeed;
layout(location = 2) in vec3 aCol;
uniform mat4 uView;
uniform float uTime;
uniform vec4 uRoom; // half width, height, half depth, floor
out vec3 vCol;
void main() {
  float speed = 0.6 + aSeed.y * 0.6;
  float gone = uTime * speed - aSeed.x * uRoom.y * 0.5;
  float y = uRoom.w + uRoom.y - mod(gone, uRoom.y);
  vec3 p = vec3((aSeed.z * 2.0 - 1.0) * uRoom.x + 0.22 * sin(uTime * (0.8 + aSeed.y) + aSeed.w * 6.283), y, (aSeed.w * 2.0 - 1.0) * uRoom.z);
  float a = uTime * (1.6 + aSeed.w * 2.4) + aSeed.z * 6.283, b = uTime * (0.9 + aSeed.x) + aSeed.y * 6.283;
  vec3 right = vec3(cos(b), 0.0, sin(b));
  vec3 up = vec3(-sin(b) * sin(a), cos(a), cos(b) * sin(a));
  vec3 n = cross(right, up);
  // Pieces above the start line wait their turn; near the floor they shrink away.
  float size = 0.052 * step(0.0, gone) * smoothstep(0.0, 0.5, y - uRoom.w);
  p += (right * aCorner.x + up * aCorner.y * 0.62) * size;
  vCol = aCol * (0.45 + 0.75 * abs(n.y) + 0.8 * pow(abs(dot(n, normalize(vec3(-0.4, 0.6, 0.7)))), 12.0));
  gl_Position = uView * vec4(p, 1.0);
}`;

export const PAPER_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
out vec4 o;
void main() { o = vec4(pow(min(vCol, vec3(1.0)), vec3(1.0 / 2.2)), 1.0); }`;
