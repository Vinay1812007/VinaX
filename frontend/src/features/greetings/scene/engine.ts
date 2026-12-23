/**
 * A small WebGL2 renderer for the greeting scenes: solids with one shadowed
 * light, a warm lamp and a room to reflect; glowing points; paper confetti.
 * Made here rather than brought in as a library: this is about 12 KB, and
 * every listener's service worker keeps a copy.
 */
import type { Mesh } from './geometry';
import { add, clamp, identity, lookAt, multiply, norm, ortho, perspective, place, scale, smooth, type Mat4, type V3 } from './math';
import { BACK_FS, BACK_VS, PAPER_FS, PAPER_VS, POINT_FS, POINT_VS, SHADOW_FS, SHADOW_VS, SOLID_FS, SOLID_VS } from './shaders';

export interface Part {
  mesh: Mesh;
  /** Where it is at time `t` (seconds), inside the turning scene. Left out: it stays put. */
  at?: (t: number) => Mat4;
  /** Creased balloon foil (0 … 0.3). */
  foil?: number;
  /** Fades into the backdrop between these distances from the middle: a floor with no edge. */
  melt?: readonly [number, number];
  /** Far away: stays put while the scene turns. */
  still?: boolean;
  /** Catches shadows but throws none, and is left out of the floor's reflection. */
  flat?: boolean;
}

/** One glowing point: see POINT_VS for what each kind reads. */
export interface Spark { at: V3; vel?: V3; c: V3; size: number; phase?: number; start?: number; kind?: 0 | 1 | 2 | 3 | 4 }

export interface Look {
  /** Screen colours (0 … 1). */
  top: V3;
  low: V3;
  glow: V3;
  reach: number;
  sun: V3;
  sunDir: V3;
  lamp: V3;
  lampAt: V3;
  sky: V3;
  horizon: V3;
  ground: V3;
}

export interface Scene {
  look: Look;
  parts: Part[];
  /** Turn with the scene. */
  lights?: Spark[];
  /** Stay with the room: snow, fireworks. */
  sparks?: Spark[];
  /** Fireworks light the scene: where and when each goes off (seconds into its round). */
  flashes?: { at: V3; c: V3; start: number }[];
  confetti?: { colours: V3[]; count: number };
  /** The space the scene needs, for fitting it to any window. */
  size: { w: number; h: number; mid: number };
  /** How far the camera looks down, in radians. */
  tilt: number;
  /** 'spin' keeps turning; 'sway' looks left and right and comes back after a drag. */
  turn: 'spin' | 'sway';
  /** Strength of the floor's reflection. */
  mirror?: number;
}

/** Where on the canvas the scene goes, in CSS pixels. */
export interface Stage { x: number; y: number; w: number; h: number }

export interface Engine {
  resize: () => void;
  /** Radians, from a drag. */
  turnBy: (angle: number) => void;
  hold: (on: boolean) => void;
  /** Freeze on the frame it is at, and carry on from there. */
  rest: (on: boolean) => void;
  stop: () => void;
}

const TAN = Math.tan(0.27);
const SHADOW = 1024;
/** A firework's round and its rocket's climb, in seconds; POINT_VS has the same two numbers. */
export const ROUND = 6.4;
const RISE = 0.9;
/** Long past every entrance: the still picture for reduced motion. */
const SETTLED = 7.2;

function program(gl: WebGL2RenderingContext, vs: string, fs: string): { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null } {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type);
    if (!s) throw new Error('no shader');
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const why = (gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)).join('\n');
    throw new Error(`greeting shader: ${gl.getProgramInfoLog(p)} ${why}`);
  }
  const seen = new Map<string, WebGLUniformLocation | null>();
  return {
    p,
    u: (name) => {
      if (!seen.has(name)) seen.set(name, gl.getUniformLocation(p, name));
      return seen.get(name) ?? null;
    },
  };
}

function vertexArray(gl: WebGL2RenderingContext, data: number[], sizes: readonly number[], index?: number[]): WebGLVertexArrayObject {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  const stride = sizes.reduce((a, b) => a + b, 0) * 4;
  let at = 0;
  sizes.forEach((n, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at);
    at += n * 4;
  });
  if (index) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
  }
  gl.bindVertexArray(null);
  return vao;
}

function points(gl: WebGL2RenderingContext, list: Spark[]): { vao: WebGLVertexArrayObject; count: number } {
  const data: number[] = [];
  for (const s of list) data.push(...s.at, ...(s.vel ?? [0, 0, 0]), ...s.c, s.size, s.phase ?? 0, s.start ?? 0, s.kind ?? 0);
  return { vao: vertexArray(gl, data, [3, 3, 3, 4]), count: list.length };
}

/** Runs `scene` on `canvas`. Null when the device has no WebGL2: the caller keeps its plain backdrop. */
export function run(canvas: HTMLCanvasElement, scene: Scene, stage: () => Stage, still: boolean, cap = 2): Engine | null {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const back = program(gl, BACK_VS, BACK_FS);
  const solid = program(gl, SOLID_VS, SOLID_FS);
  const caster = program(gl, SHADOW_VS, SHADOW_FS);
  const point = program(gl, POINT_VS, POINT_FS);
  const paper = program(gl, PAPER_VS, PAPER_FS);

  const parts = scene.parts.map((p) => ({ ...p, vao: vertexArray(gl, p.mesh.data, [3, 3, 3, 4], p.mesh.index), count: p.mesh.index.length }));
  const lights = points(gl, scene.lights ?? []);
  const sparks = points(gl, scene.sparks ?? []);
  const empty = gl.createVertexArray();
  let bits: { vao: WebGLVertexArrayObject; count: number } | null = null;
  if (scene.confetti) {
    const { colours, count } = scene.confetti;
    const data: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < count; i++) {
      const seed = [0.618, 0.755, 0.57, 0.819].map((k, j) => ((i + 1) * k + j * 0.37) % 1);
      const c = colours[i % colours.length];
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) data.push(x, y, ...seed, ...c);
      index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
    }
    bits = { vao: vertexArray(gl, data, [2, 4, 3], index), count: index.length };
  }

  const depth = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  for (const [k, v] of [
    [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const shadowBuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const { look, size } = scene;
  const sunDir = norm(look.sunDir);
  const middle: V3 = [0, size.mid, 0];
  const reach = Math.hypot(size.w, size.h) / 2 + 0.6;
  const sunEye: V3 = [middle[0] + sunDir[0] * reach * 2, middle[1] + sunDir[1] * reach * 2, middle[2] + sunDir[2] * reach * 2];
  const sun = multiply(ortho(reach, 0.1, reach * 4), lookAt(sunEye, middle));

  let quality = Math.min(window.devicePixelRatio || 1, cap);
  let drag = 0;
  let pull = 0;
  let held = false;
  let resting = false;
  let view = identity();
  let eye: V3 = [0, 0, 1];
  let bgAt: [number, number] = [0.5, 0.5];
  let confettiRoom: [number, number, number, number] = [1, 1, 1, 0];

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    canvas.width = Math.round(w * quality);
    canvas.height = Math.round(h * quality);
    const s = stage();
    const shift: [number, number] = [((s.x + s.w / 2) / w) * 2 - 1, 1 - ((s.y + s.h / 2) / h) * 2];
    const aspect = w / h;
    const away = Math.max(size.h / (2 * TAN * (s.h / h)), size.w / (2 * TAN * aspect * (s.w / w))) + 1.1;
    eye = [0, size.mid + Math.sin(scene.tilt) * away, Math.cos(scene.tilt) * away];
    view = multiply(perspective(TAN, aspect, 0.5, away + 40, shift), lookAt(eye, middle));
    bgAt = [(shift[0] + 1) / 2, (shift[1] + 1) / 2];
    // Confetti falls through the whole window, wherever the scene stands in it.
    const tall = TAN * away;
    confettiRoom = [tall * aspect * (1 + Math.abs(shift[0])) * 1.05, tall * 2.6 + 1, 1.8, size.mid - tall * (1 + shift[1]) - 0.4];
  };

  const backdropUniforms = (u: (n: string) => WebGLUniformLocation | null) => {
    gl.uniform3fv(u('uBgTop'), look.top);
    gl.uniform3fv(u('uBgLow'), look.low);
    gl.uniform3fv(u('uBgGlow'), look.glow);
    gl.uniform4f(u('uBgAt'), bgAt[0], bgAt[1], look.reach * (canvas.width > canvas.height ? 0.6 : 1), canvas.height / canvas.width);
    gl.uniform2f(u('uSize'), canvas.width, canvas.height);
  };

  const draw = (t: number) => {
    const turn = drag + (scene.turn === 'spin' ? t * 0.22 : Math.sin(t * 0.45) * 0.24);
    const root = place([0, 0, 0], [0, turn, 0]);
    const models = parts.map((p) => (p.still ? identity() : p.at ? multiply(root, p.at(t)) : root));
    const shown = still ? 1 : smooth(0, 0.7, t);
    // What the fireworks add to the lamp and the sky just now, and where from.
    let glow: V3 = [0, 0, 0];
    let from: V3 = look.lampAt;
    let most = 0;
    for (const f of scene.flashes ?? []) {
      const s = ((t - f.start) % ROUND) - RISE;
      if (t < f.start || s < 0) continue;
      const k = Math.exp(-2.6 * s);
      glow = add(glow, scale(f.c, k));
      if (k > most) {
        most = k;
        from = f.at;
      }
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // 1. What the light sees.
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 2);
    gl.useProgram(caster.p);
    gl.uniformMatrix4fv(caster.u('uView'), false, sun);
    gl.uniform1f(caster.u('uTime'), t);
    parts.forEach((p, i) => {
      if (p.flat) return;
      gl.uniformMatrix4fv(caster.u('uModel'), false, models[i]);
      gl.bindVertexArray(p.vao);
      gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0);
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);

    // 2. The backdrop.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(back.p);
    backdropUniforms(back.u);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);

    const drawPoints = (set: { vao: WebGLVertexArrayObject; count: number }, model: Mat4, mirror = 0) => {
      if (!set.count) return;
      gl.useProgram(point.p);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.uniformMatrix4fv(point.u('uView'), false, view);
      gl.uniformMatrix4fv(point.u('uModel'), false, model);
      gl.uniform1f(point.u('uTime'), t);
      gl.uniform1f(point.u('uTall'), canvas.height / (2 * TAN));
      gl.uniform1f(point.u('uShown'), shown);
      gl.uniform1f(point.u('uMirror'), mirror);
      gl.bindVertexArray(set.vao);
      gl.drawArrays(gl.POINTS, 0, set.count);
      gl.disable(gl.BLEND);
    };

    // 3. The solids, their reflection first.
    const drawSolids = (mirror: number) => {
      gl.useProgram(solid.p);
      gl.depthMask(true);
      backdropUniforms(solid.u);
      gl.uniformMatrix4fv(solid.u('uView'), false, view);
      gl.uniformMatrix4fv(solid.u('uSun'), false, sun);
      gl.uniform3fv(solid.u('uEye'), eye);
      gl.uniform3fv(solid.u('uSunDir'), sunDir);
      gl.uniform3fv(solid.u('uSunCol'), look.sun);
      // The lamp breathes a little, like a flame.
      gl.uniform3fv(solid.u('uLampCol'), scale(look.lamp, smooth(0.6, 2, t) * (1 + 0.06 * Math.sin(t * 9) * Math.sin(t * 5.3))));
      gl.uniform3fv(solid.u('uLampAt'), look.lampAt);
      gl.uniform3fv(solid.u('uSky'), add(look.sky, scale(glow, 0.55)));
      gl.uniform3fv(solid.u('uFlash'), glow);
      gl.uniform3fv(solid.u('uFlashAt'), from);
      gl.uniform3fv(solid.u('uHorizon'), look.horizon);
      gl.uniform3fv(solid.u('uGround'), look.ground);
      gl.uniform1f(solid.u('uTime'), t);
      gl.uniform1f(solid.u('uMirror'), mirror);
      gl.uniform1f(solid.u('uShown'), shown);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.uniform1i(solid.u('uShadow'), 0);
      parts.forEach((p, i) => {
        if (mirror && p.flat) return;
        // The floor is a dark glass over its reflection.
        const glass = scene.mirror && p.melt ? 1 - scene.mirror : 1;
        if (glass < 1) gl.enable(gl.BLEND);
        else gl.disable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(solid.u('uGlass'), glass);
        gl.uniformMatrix4fv(solid.u('uModel'), false, models[i]);
        gl.uniform1f(solid.u('uFoil'), p.foil ?? 0);
        gl.uniform2f(solid.u('uMelt'), p.melt?.[0] ?? 0, p.melt?.[1] ?? 0);
        gl.bindVertexArray(p.vao);
        gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0);
      });
      gl.disable(gl.BLEND);
    };
    if (scene.mirror) {
      drawPoints(sparks, identity(), 1);
      drawSolids(1);
    }
    drawSolids(0);

    // 4. Paper, then light on top of everything.
    if (bits) {
      gl.useProgram(paper.p);
      gl.uniformMatrix4fv(paper.u('uView'), false, view);
      gl.uniform1f(paper.u('uTime'), still ? t + 14 : t * 1.15);
      gl.uniform4f(paper.u('uRoom'), ...confettiRoom);
      gl.bindVertexArray(bits.vao);
      gl.drawElements(gl.TRIANGLES, bits.count, gl.UNSIGNED_INT, 0);
    }
    drawPoints(sparks, identity());
    drawPoints(lights, root);
    gl.bindVertexArray(null);
  };

  let raf = 0;
  let last = 0;
  let time = still ? SETTLED : 0;
  let slow = 0;
  const frame = (now: number) => {
    if (resting) return;
    raf = window.requestAnimationFrame(frame);
    // A hidden tab stops the frames; time picks up where it was.
    const step = last ? Math.min((now - last) / 1000, 0.05) : 0;
    // A device that can't keep up gets fewer pixels, not fewer frames.
    if (last && now - last > 30 && now - last < 400) slow += 1;
    else slow = Math.max(0, slow - 0.5);
    last = now;
    if (slow > 24 && quality > 0.8) {
      quality = Math.max(0.75, quality * 0.75);
      slow = 0;
      resize();
    }
    time += step;
    if (!held) {
      drag += pull * step;
      pull *= Math.exp(-2.5 * step);
      if (scene.turn === 'sway') drag *= Math.exp(-0.9 * step);
    }
    draw(time);
  };
  const lost = (e: Event) => {
    e.preventDefault();
    window.cancelAnimationFrame(raf);
  };
  canvas.addEventListener('webglcontextlost', lost);

  resize();
  if (still) draw(time);
  else raf = window.requestAnimationFrame(frame);

  return {
    resize: () => {
      resize();
      if (still || resting) draw(time);
    },
    turnBy: (angle) => {
      drag += angle;
      pull = clamp(angle * 45, -5, 5);
      if (still) draw(time);
    },
    hold: (on) => {
      held = on;
      if (on) pull = 0;
    },
    rest: (on) => {
      if (still || on === resting) return;
      resting = on;
      last = 0;
      window.cancelAnimationFrame(raf);
      if (!on) raf = window.requestAnimationFrame(frame);
    },
    stop: () => {
      window.cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', lost);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
