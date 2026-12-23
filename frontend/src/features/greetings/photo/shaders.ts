/** GLSL (WebGL2) for the greeting pictures. Light is added up in linear HDR, then toned for the screen once, at the end. */

/** Noise without a texture. */
const HASH = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

export const FULL_VS = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

/** The night behind everything: a sky, and the glow of a town or a room. */
export const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uTop, uLow, uGlow, uFlash;
uniform vec4 uGlowAt; // centre, reach across, reach up
out vec4 o;
${HASH}
void main() {
  vec2 d = (vUv - uGlowAt.xy) / uGlowAt.zw;
  float g = exp(-dot(d, d));
  vec3 c = mix(uLow, uTop, smoothstep(0.0, 1.0, vUv.y)) + uGlow * g;
  // Smoke and haze take the colour of whatever is going off in them.
  float haze = noise(vUv * vec2(5.0, 3.5) + 3.0) * 0.6 + noise(vUv * vec2(13.0, 9.0)) * 0.4;
  o = vec4(c + uFlash * (0.15 + haze * vUv.y * 1.4) * 0.05, 1.0);
}`;

/** The picture itself: each lamp's light on its own, seen from a camera that can move a little. */
export const PLATE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uA, uB, uC, uD, uDepth, uCut, uBehind;
uniform vec3 uGain[4];
uniform vec4 uMap;   // canvas (0..1, from the top) to picture: offset, scale
uniform vec3 uCam;   // how far the camera has moved, and the distance that stays put
uniform vec4 uSwing[3]; // things on threads: where they are tied, how wide, how far they are out just now
uniform float uFade, uFour;
out vec4 o;
vec3 light(sampler2D s, vec2 p) { vec3 v = texture(s, p).rgb; return (exp2(v * 8.005625) - 1.0) / 16.0; } // scripts/greetings/plates.mjs packs it
void main() {
  vec2 at = uMap.xy + vec2(vUv.x, 1.0 - vUv.y) * uMap.zw, p = at;
  // From the nearest layer to the farthest: the first one that is there is what the eye meets.
  // Beside a near thing this lands on the soft rim of its depth, so the background stretches, never the thing.
  float d = 1.0, back = 1.0;
  for (int i = 0; i <= 16; i++) {
    d = 1.0 - float(i) / 16.0;
    if (texture(uDepth, at + uCam.xy * (d - uCam.z)).r >= d) break;
    back = d;
  }
  for (int i = 0; i < 5; i++) {
    float m = (d + back) * 0.5;
    if (texture(uDepth, at + uCam.xy * (m - uCam.z)).r >= m) d = m; else back = m;
  }
  p = at + uCam.xy * (d - uCam.z);
  for (int i = 0; i < 3; i++) {
    vec4 s = uSwing[i];
    float down = max(p.y - s.y, 0.0);
    p.x -= s.w * down * (1.0 - smoothstep(s.z * 0.8, s.z * 1.25, abs(p.x - s.x))) * step(0.001, s.z);
  }
  vec3 c = light(uA, p) * uGain[0] + light(uB, p) * uGain[1] + light(uC, p) * uGain[2];
  if (uFour > 0.5) c += light(uD, p) * uGain[3];
  // Beyond the picture's edge (a card wider than the scene) it melts into the night.
  vec2 e = smoothstep(vec2(0.0), vec2(uFade), p) * smoothstep(vec2(0.0), vec2(uFade), 1.0 - p);
  float on = uFade > 0.0 ? e.x * e.y : 1.0;
  float cut = texture(uCut, p).r * on;
  o = vec4(c * on + texture(uBehind, vUv).rgb * (1.0 - cut), 1.0);
}`;

/** Discs of light, snow and glitter: one square each, placed on the canvas. */
export const DOT_VS = `#version 300 es
layout(location = 0) in vec4 aAt;   // x, y, nearness (0 far .. 1 near), size
layout(location = 1) in vec4 aCol;  // rgb, phase
layout(location = 2) in vec4 aGo;   // kind, speed, sway, blur
uniform vec4 uFrame; // aspect, size of the unit, time, amount shown
uniform vec4 uPlace; // offset and scale: from the picture's own places to the canvas (lights only)
uniform vec3 uCam;
uniform float uAll;
out vec2 vQ;
out vec4 vCol;
out vec2 vHow;
void main() {
  vec2 q = vec2(gl_VertexID % 2 == 0 ? -1.0 : 1.0, gl_VertexID < 2 ? -1.0 : 1.0);
  float t = uFrame.z, a = 1.0, ph = aCol.w * 6.2832;
  vec2 p = aAt.xy; float size = aAt.w;
  if (aGo.x < 0.5) { // a far light: keeps its place in the picture, burns not quite steadily
    p = (p - uPlace.xy) / uPlace.zw; size /= uPlace.w;
    a = 0.78 + 0.22 * sin(t * aGo.y + ph) * sin(t * aGo.y * 0.37 + ph * 3.0);
    a *= smoothstep(0.0, 0.7, t * 0.9 - aCol.w * 1.6);
  } else if (aGo.x < 1.5) { // snow
    float fall = 1.25;
    p.y = fract(p.y + t * aGo.y / fall) * fall - 0.12;
    p.x = fract(p.x + t * aGo.y * 0.22 + aGo.z * sin(t * 0.55 + ph) / uFrame.x + 0.02 * sin(t * 0.13)) * 1.2 - 0.1;
    a = smoothstep(0.0, 1.8, t);
  } else { // gold in the air: hangs, turns, catches the light now and then
    float fall = 1.25;
    p.y = fract(p.y + t * aGo.y / fall) * fall - 0.12;
    p.x = fract(p.x + aGo.z * sin(t * 0.4 + ph)) * 1.2 - 0.1;
    float turn = sin(t * (0.7 + aCol.w * 1.4) + ph * 5.0);
    a = smoothstep(0.0, 2.5, t) * (0.12 + pow(abs(turn), 14.0) * 5.0);
  }
  p -= uCam.xy * (aAt.z - uCam.z) / vec2(max(uPlace.z, 0.2), max(uPlace.w, 0.2));
  vQ = q; vCol = vec4(aCol.rgb * a * uAll, aAt.z); vHow = vec2(aGo.x, aGo.w);
  vec2 c = p + q * size * vec2(1.0 / uFrame.x, 1.0);
  gl_Position = vec4(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0);
}`;
export const DOT_FS = `#version 300 es
precision highp float;
in vec2 vQ;
in vec4 vCol;
in vec2 vHow;
out vec4 o;
${HASH}
void main() {
  float d = length(vQ), blur = vHow.y;
  if (d > 1.0) discard;
  float disc = 1.0 - smoothstep(1.0 - 0.10 - 0.25 * (1.0 - blur), 1.0, d);
  if (vHow.x < 0.5) { // a lens turns a far lamp into a disc, a little brighter at its rim
    float rim = 0.72 + 0.5 * smoothstep(0.55, 0.93, d) + 0.10 * (noise(vQ * 5.0 + vCol.xy * 40.0) - 0.5);
    o = vec4(vCol.rgb * disc * rim, 0.0); return;
  }
  if (vHow.x < 1.5) { // in focus a flake is an uneven clump; out of it, a faint disc
    float lump = 1.0 - smoothstep(0.2, 0.95, d + 0.5 * (noise(vQ * 2.6 + vCol.w * 91.0) - 0.5));
    float faint = 1.0 - smoothstep(0.35, 1.0, d + 0.12 * (noise(vQ * 1.7 + vCol.w * 53.0) - 0.5));
    o = vec4(vCol.rgb * mix(lump, faint, smoothstep(0.1, 0.5, blur)), 0.0); return;
  }
  o = vec4(vCol.rgb * mix(pow(1.0 - d, 2.0) * 2.0, disc, blur), 0.0);
}`;

/** A candle flame, leaning in the draught. */
export const FLAME_VS = `#version 300 es
layout(location = 0) in vec4 aAt; // where the wick is on the canvas, half height, phase
layout(location = 1) in vec2 aHow; // out of focus, nearness
uniform vec4 uFrame;
uniform vec4 uPlace;
uniform vec3 uCam;
out vec2 vQ;
out vec2 vHow;
void main() {
  vec2 q = vec2(gl_VertexID % 2 == 0 ? -1.0 : 1.0, gl_VertexID < 2 ? -1.0 : 1.0);
  vQ = q; vHow = vec2(aAt.w, aHow.x);
  vec2 c = aAt.xy - uCam.xy * (aHow.y - uCam.z) / uPlace.zw + vec2(q.x / uFrame.x, q.y - 0.62) * aAt.z;
  gl_Position = vec4(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0);
}`;
export const FLAME_FS = `#version 300 es
precision highp float;
in vec2 vQ;
in vec2 vHow;
uniform vec4 uFrame;
uniform float uLit;
out vec4 o;
${HASH}
void main() {
  float t = uFrame.z, ph = vHow.x * 17.0;
  float y = 0.62 - vQ.y * 1.0; // 0 at the wick, up from there
  float flick = noise(vec2(t * 2.1 + ph, ph)) - 0.5, fast = noise(vec2(t * 7.0 + ph * 2.0, 4.0)) - 0.5;
  float tall = (1.12 + 0.30 * flick + 0.08 * fast) * uLit;
  float u = (y + 0.10) / max(tall, 0.05);
  float lean = (flick * 0.30 + fast * 0.08) * u * u + 0.02 * sin(t * 9.0 + y * 7.0 + ph) * u;
  float x = vQ.x - lean;
  // A drop: round at the foot, drawn to a point.
  float w = 0.185 * sqrt(max(u, 0.0)) * pow(max(1.0 - u, 0.0), 0.78) * 2.15;
  float soft = 0.035 + 0.10 * vHow.y + 0.05 * u;
  float in1 = smoothstep(soft, -soft, abs(x) - w) * step(0.0, u) * step(u, 1.02);
  float core = smoothstep(w, 0.0, abs(x) * 1.15) * smoothstep(0.06, 0.34, u) * (1.0 - 0.55 * u);
  float dark = exp(-pow(length(vec2(x * 2.2, (u - 0.13) * 1.6)) / 0.16, 2.0)); // the cool heart round the wick
  vec3 c = mix(vec3(1.0, 0.30, 0.045), vec3(1.0, 0.70, 0.30), core) * (1.1 + 6.0 * core) * in1 * (1.0 - 0.72 * dark);
  c += vec3(0.05, 0.16, 0.75) * in1 * smoothstep(0.22, 0.0, u) * 1.2;
  float halo = exp(-dot(vQ * vec2(1.35, 1.0) + vec2(0.0, -0.05), vQ * vec2(1.35, 1.0)) * 3.6);
  c += vec3(1.0, 0.36, 0.09) * max(halo - 0.03, 0.0) * 0.20 * (1.0 + flick) * uLit;
  o = vec4(c, 0.0);
}`;

/** One shell of a firework: every star a streak along the path it has just flown. */
export const SHELL_VS = `#version 300 es
layout(location = 0) in vec4 aStar; // direction, its own number
uniform vec4 uFrame;
uniform vec4 uAt;    // x, y on the canvas, size, age
uniform vec4 uKind;  // drag, fall, life, trail (seconds)
uniform vec3 uOne, uTwo;
uniform vec2 uStyle; // glitter, thickness
out vec3 vCol;
out float vSide;
vec2 fly(float s) {
  float far = (1.0 - exp(-uKind.x * s)) / uKind.x;
  vec3 v = aStar.xyz * (0.86 + 0.20 * fract(aStar.w * 7.31));
  float z = 1.0 / (1.0 - v.z * far * 0.18);
  return vec2(v.x, -v.y) * far * uAt.z * z + vec2(0.0, uKind.y * s * s / (1.0 + 0.55 * s)) * uAt.z;
}
void main() {
  float u = float(gl_VertexID / 2) / 7.0, side = gl_VertexID % 2 == 0 ? -1.0 : 1.0;
  float life = uKind.z * (0.78 + 0.3 * fract(aStar.w * 3.77)), age = uAt.w;
  // A slowing star still leaves a long, thin trail: the tail reaches further back as it ages.
  float s = max(age - u * min(uKind.w * (1.0 + 1.3 * age), age * 0.85), 0.0);
  vec2 p = fly(s), n = fly(s + 0.012) - p;
  vec2 dir = length(n) > 1e-7 ? normalize(n) : vec2(0, 1);
  float left = clamp(1.0 - age / life, 0.0, 1.0), head = pow(1.0 - u, 1.7);
  float glint = mix(1.0, step(0.52, fract(sin(floor((age - u * uKind.w) * 26.0) * 12.9 + aStar.w * 78.2) * 43758.5)) * 1.9, uStyle.x * smoothstep(0.25, 0.6, age));
  float hot = exp(-6.5 * age);
  vec3 c = mix(uTwo, uOne, smoothstep(0.35, 0.62, left));
  vCol = (mix(c, vec3(1.0, 0.86, 0.66), hot * 0.85) * (1.0 + 5.0 * hot) ) * head * glint * pow(left, 0.75) * step(0.0, age) * step(age, life);
  vSide = side;
  float w = uStyle.y * (0.3 + 0.7 * head) * (1.0 + 1.6 * hot) * (0.55 + 0.45 * left);
  vec2 c2 = uAt.xy + (p + vec2(-dir.y, dir.x) * side * w) * vec2(1.0 / uFrame.x, 1.0);
  gl_Position = vec4(c2.x * 2.0 - 1.0, 1.0 - c2.y * 2.0, 0.0, 1.0);
}`;
export const SHELL_FS = `#version 300 es
precision highp float;
in vec3 vCol;
in float vSide;
uniform float uBright;
out vec4 o;
void main() { float a = 1.0 - vSide * vSide; o = vec4(vCol * a * a * uBright, 0.0); }`;

/** Foil paper, tumbling: dark on edge, blinding when it faces a lamp. */
export const FOIL_VS = `#version 300 es
layout(location = 0) in vec4 aSeed;
layout(location = 1) in vec4 aCol; // rgb, nearness
uniform vec4 uFrame;
uniform vec3 uCam;
out vec3 vCol;
out vec2 vQ;
out float vSoft;
void main() {
  vec2 q = vec2(gl_VertexID % 2 == 0 ? -1.0 : 1.0, gl_VertexID < 2 ? -1.0 : 1.0);
  float t = uFrame.z, near = aCol.w;
  float gone = t * (0.055 + 0.05 * aSeed.y) * (0.6 + near) - aSeed.x * 1.3;
  float y = gone < 0.0 ? -1.0 : fract(gone / 1.3) * 1.3 - 0.12;
  float x = aSeed.z * 1.16 - 0.08 + 0.022 * sin(t * (0.7 + aSeed.y) + aSeed.w * 6.28);
  float a = t * (1.5 + aSeed.w * 2.6) + aSeed.z * 6.28, b = t * (0.7 + aSeed.x * 0.9) + aSeed.y * 6.28;
  vec3 r = vec3(cos(b), sin(b) * 0.35, sin(b)), u = vec3(-sin(b) * sin(a), cos(a), cos(b) * sin(a));
  vec3 n = normalize(cross(r, u));
  float blur = abs(near - 0.5) * 2.0, size = 0.0062 * (0.55 + near * 1.5) * (0.7 + 0.6 * aSeed.w);
  vec2 c = vec2(x, y) - uCam.xy * (near + 0.25 - uCam.z) + (r.xy * q.x + u.xy * q.y * 0.6) * size * (1.0 + blur * 0.7) * vec2(1.0 / uFrame.x, 1.0);
  float shine = pow(abs(dot(n, normalize(vec3(-0.45, 0.55, 0.7)))), 22.0) * 7.0 + pow(abs(dot(n, normalize(vec3(0.7, 0.2, 0.68)))), 16.0) * 3.0;
  vCol = aCol.rgb * (0.10 + 0.22 * abs(n.y) + shine) * smoothstep(0.0, 1.0, t);
  vQ = q; vSoft = blur;
  gl_Position = vec4(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0);
}`;
export const FOIL_FS = `#version 300 es
precision highp float;
in vec3 vCol;
in vec2 vQ;
in float vSoft;
out vec4 o;
void main() {
  float e = 0.04 + vSoft * 0.75; vec2 k = smoothstep(vec2(1.0), vec2(1.0 - e), abs(vQ));
  float a = k.x * k.y * (1.0 - 0.55 * vSoft);
  o = vec4(vCol * a, a);
}`;

/** Halve and soften, or spread back out: together they are the glow round bright things. */
export const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uFrom;
uniform vec2 uStep;
out vec4 o;
void main() {
  vec4 c = texture(uFrom, vUv) * 4.0;
  c += texture(uFrom, vUv - uStep) + texture(uFrom, vUv + uStep) + texture(uFrom, vUv + vec2(uStep.x, -uStep.y)) + texture(uFrom, vUv - vec2(uStep.x, -uStep.y));
  o = min(c / 8.0, vec4(40.0));
}`;
export const UP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uFrom;
uniform vec2 uStep;
uniform float uMix;
out vec4 o;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uFrom, vUv + vec2(-2.0, 0.0) * uStep).rgb + texture(uFrom, vUv + vec2(2.0, 0.0) * uStep).rgb + texture(uFrom, vUv + vec2(0.0, 2.0) * uStep).rgb + texture(uFrom, vUv + vec2(0.0, -2.0) * uStep).rgb;
  c += 2.0 * (texture(uFrom, vUv + vec2(-1.0, 1.0) * uStep).rgb + texture(uFrom, vUv + vec2(1.0, 1.0) * uStep).rgb + texture(uFrom, vUv + vec2(-1.0, -1.0) * uStep).rgb + texture(uFrom, vUv + vec2(1.0, -1.0) * uStep).rgb);
  o = vec4(c / 12.0, uMix);
}`;

/** The print: glow, focus, a filmic curve, darker corners and a breath of grain. */
export const PRINT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSharp, uSoft;
uniform vec4 uHow; // glow, out of focus, exposure, time
uniform float uCorners;
out vec4 o;
${HASH}
void main() {
  vec3 soft = texture(uSoft, vUv).rgb, c = mix(texture(uSharp, vUv).rgb, soft, uHow.y) + soft * uHow.x;
  vec2 d = vUv - 0.5;
  c *= uHow.z * (1.0 - uCorners * smoothstep(0.12, 0.62, dot(d, d) * 1.5));
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));
  float g = hash(gl_FragCoord.xy + fract(uHow.w * 7.3) * 311.0) - 0.5;
  o = vec4(c + g * (0.012 + 0.018 * (1.0 - c)), 1.0);
}`;
