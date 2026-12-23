/**
 * Brings a greeting's picture to life. The picture is ray traced once, on our
 * own computer (scripts/greetings), and saved as light: one image per group of
 * lamps, a depth map and a cut-out. Here they are added up again, so lamps
 * twinkle and fireworks light the foil for real; the camera moves by depth;
 * and what must never repeat (snow, flames, fireworks) is made on the spot.
 */
import { clamp, dice, frameShot, mix, smooth, type Frame, type RGB, type Stage } from './math';
import { DOT_FS, DOT_VS, DOWN_FS, FLAME_FS, FLAME_VS, FOIL_FS, FOIL_VS, FULL_VS, PLATE_FS, PRINT_FS, SHELL_FS, SHELL_VS, SKY_FS, UP_FS } from './shaders';
import { Sky, type Burst } from './fireworks';
import type { Shot } from './shots';

export interface Engine {
  resize: () => void;
  /** Move the camera by a drag, in shares of the window. */
  pull: (x: number, y: number) => void;
  /** Lean towards the pointer: −1 … 1 each way. */
  lean: (x: number, y: number) => void;
  hold: (on: boolean) => void;
  /** Freeze on the frame it is at, and carry on from there. */
  rest: (on: boolean) => void;
  stop: () => void;
}
export interface RunOptions {
  /** Where the subject goes on the canvas, in CSS pixels. */
  stage: () => Stage;
  /** One finished frame, for reduced motion. */
  still: boolean;
  /** Smaller pictures, let run out to the sides: the card on Home. */
  small?: boolean;
  /** The pictures are on the glass. */
  onReady?: () => void;
}

/** Everything has come on and into focus by now: the still picture. */
const SETTLED = 9;
const GLOWS = 6;

type Program = { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null };
function program(gl: WebGL2RenderingContext, vs: string, fs: string): Program {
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

interface Batch { vao: WebGLVertexArrayObject; count: number; buffer: WebGLBuffer }
/** One square (or streak) per row of `data`; `sizes` are the attributes in a row. */
function batch(gl: WebGL2RenderingContext, data: number[], sizes: number[]): Batch {
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  const row = sizes.reduce((a, b) => a + b, 0);
  let at = 0;
  sizes.forEach((n, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, row * 4, at * 4);
    gl.vertexAttribDivisor(i, 1);
    at += n;
  });
  gl.bindVertexArray(null);
  return { vao, count: data.length / row, buffer };
}

interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }

/** Runs `shot` on `canvas`. Null when the device has no WebGL2: the caller keeps its plain backdrop. */
export function run(canvas: HTMLCanvasElement, shot: Shot, o: RunOptions): Engine | null {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const hdr = !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));
  const sky = program(gl, FULL_VS, SKY_FS);
  const plate = program(gl, FULL_VS, PLATE_FS);
  const dot = program(gl, DOT_VS, DOT_FS);
  const flame = program(gl, FLAME_VS, FLAME_FS);
  const shell = program(gl, SHELL_VS, SHELL_FS);
  const foil = program(gl, FOIL_VS, FOIL_FS);
  const down = program(gl, FULL_VS, DOWN_FS);
  const up = program(gl, FULL_VS, UP_FS);
  const print = program(gl, FULL_VS, PRINT_FS);
  const plain = gl.createVertexArray();

  /* What is made on the spot. */
  const d = dice(7);
  const row = (x: number, y: number, near: number, size: number, c: RGB, phase: number, kind: number, speed: number, sway: number, blur: number) => [x, y, near, size, ...c, phase, kind, speed, sway, blur];
  const lights = batch(gl, shot.lights.flatMap((l) => row(l.x, l.y, 0.02, l.size, l.c, d(), 0, d(0.7, 2.4), 0, 1)), [4, 4, 4]);
  const drift = (count: number, near: boolean) => {
    const rows: number[] = [];
    for (let i = 0; i < count; i++) {
      if (shot.air === 'snow') {
        // Most of it is far off and small; a few flakes pass right by the lens.
        const close = near ? d() ** 7 : 0;
        const size = near ? 0.0016 + 0.0026 * d() + 0.034 * close : 0.0012 + 0.0016 * d();
        const blur = near ? clamp(close * 4, 0, 1) : 0.1;
        const lit = (near ? 1.0 : 0.5) * (0.0042 / Math.max(size, 0.0042)) ** 1.35;
        const warm = d() < 0.3;
        rows.push(...row(d(), d() * 1.25, near ? 0.35 + close * 1.4 : 0.1, size, warm ? [lit * 1.25, lit * 0.92, lit * 0.62] : [lit * 0.80, lit * 0.92, lit * 1.15], d(), 1, near ? 0.045 + 0.13 * close + 0.02 * d() : 0.03 + 0.015 * d(), 0.006 + 0.016 * d(), blur));
      } else {
        const close = d() ** 2.2;
        const size = 0.0011 + 0.0012 * d() + 0.011 * close ** 2;
        const lit = 0.5 * (0.0024 / Math.max(size, 0.0024)) ** 1.1;
        rows.push(...row(d(), d() * 1.25, 0.3 + close, size, [lit * 1.5, lit * 0.86, lit * 0.32], d(), 2, (shot.air === 'embers' ? -1 : 1) * (0.006 + 0.014 * d()), 0.008 + 0.012 * d(), clamp(close * 1.6, 0, 1)));
      }
    }
    return batch(gl, rows, [4, 4, 4]);
  };
  const many = o.small ? 0.35 : 1;
  const far = drift(shot.air === 'snow' ? Math.round(420 * many) : 0, false);
  const near = drift(Math.round((shot.air === 'snow' ? 330 : 90) * many), true);
  const paper = batch(gl, Array.from({ length: shot.foil ? Math.round(110 * many) : 0 }, (_, i) => [d(), d(), d(), d(), ...(shot.foil ?? [])[i % (shot.foil?.length ?? 1)], d()]).flat(), [4, 4]);
  const show = shot.fireworks ? new Sky(shot.fireworks) : null;
  const stars = batch(gl, show ? Sky.stars() : [], [4]);
  let wicks: Batch | null = null;

  /* The picture. */
  const blank = (v: number) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([v, v, v, 255]));
    return t;
  };
  const maps = Array.from({ length: 6 }, () => blank(0)); // four lamps, depth, cut-out
  let ready = false;
  let gone = false;
  let since = 0; // when the pictures arrived, on the scene's own clock

  /* Room to work in: the night, the scene, and its glow at ever smaller sizes. */
  let targets: Target[] = [];
  const target = (w: number, h: number): Target => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, hdr ? gl.RGBA16F : gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  };

  let quality = Math.min(window.devicePixelRatio || 1, 2);
  let frame: Frame = { x: 0, y: 0, w: 1, h: 1 };
  let aspect = 1;
  const camera = { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, lx: 0, ly: 0 };
  let held = false;
  let resting = false;

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    canvas.width = Math.max(2, Math.round(w * quality));
    canvas.height = Math.max(2, Math.round(h * quality));
    aspect = w / h;
    frame = frameShot(shot, o.stage(), w, h, !o.small);
    for (const t of targets) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fbo);
    }
    targets = [target(canvas.width, canvas.height), target(canvas.width, canvas.height)];
    for (let i = 1; i <= GLOWS; i++) targets.push(target(Math.max(2, canvas.width >> i), Math.max(2, canvas.height >> i)));
    if (shot.wicks) {
      if (wicks) {
        gl.deleteBuffer(wicks.buffer);
        gl.deleteVertexArray(wicks.vao);
      }
      wicks = batch(gl, shot.wicks.flatMap(([x, y, cm, z], i) => [(x - frame.x) / frame.w, (y - frame.y) / frame.h, (cm * 1.75) / frame.h, i * 0.37, i < 2 ? 0 : 0.7, z]), [4, 2]);
    }
  };

  const bind = (unit: number, tex: WebGLTexture | null, at: WebGLUniformLocation | null) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(at, unit);
  };
  const into = (t: Target | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fbo ?? null);
    gl.viewport(0, 0, t?.w ?? canvas.width, t?.h ?? canvas.height);
  };
  const full = () => {
    gl.bindVertexArray(plain);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const squares = (b: Batch | null, verts = 4) => {
    if (!b?.count) return;
    gl.bindVertexArray(b.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, verts, b.count);
  };

  const draw = (t: number) => {
    const on = o.still ? 20 : t - since;
    // The camera breathes; a hand or the pointer moves it further.
    const sway = shot.sway * (o.small ? 0.8 : 1);
    const cam: [number, number, number] = [
      sway * (0.55 * Math.sin(t * 0.31) + camera.lx * 0.8) + camera.px,
      sway * (0.32 * Math.sin(t * 0.23 + 1.2) + camera.ly * 0.5) + camera.py,
      shot.focus,
    ];
    const lit = ready ? smooth(0.1, 1.6, on) : 0;
    const bursts: Burst[] = show?.at(t) ?? [];
    const gain: RGB[] = shot.gain(t, lit, on);
    let flash: RGB = [0, 0, 0];
    for (const b of bursts) {
      const k = b.light;
      flash = [flash[0] + b.one[0] * k, flash[1] + b.one[1] * k, flash[2] + b.one[2] * k];
      if (!shot.fireworks) continue;
      // Its light reaches the foil from its own side.
      const right = clamp(b.x, 0, 1);
      for (const [g, share] of [[2, 1 - right], [3, right]] as const) gain[g] = [gain[g][0] + b.one[0] * k * share * lit, gain[g][1] + b.one[1] * k * share * lit, gain[g][2] + b.one[2] * k * share * lit];
    }
    const frameU = (p: Program) => gl.uniform4f(p.u('uFrame'), aspect, 1, o.still ? SETTLED : t, 1);
    const [night, scene, ...glow] = targets;

    // 1. The night: sky, far lights, fireworks.
    gl.disable(gl.BLEND);
    into(night);
    gl.useProgram(sky.p);
    gl.uniform3fv(sky.u('uTop'), shot.sky.top);
    gl.uniform3fv(sky.u('uLow'), shot.sky.low);
    gl.uniform3fv(sky.u('uGlow'), shot.sky.glow);
    gl.uniform3fv(sky.u('uFlash'), flash);
    const [gx, gy, gw, gh] = shot.sky.at;
    gl.uniform4f(sky.u('uGlowAt'), (gx - frame.x) / frame.w, 1 - (gy - frame.y) / frame.h, gw / frame.w, gh / frame.h);
    full();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const dots = (b: Batch, all: number) => {
      gl.useProgram(dot.p);
      frameU(dot);
      gl.uniform4f(dot.u('uPlace'), frame.x, frame.y, frame.w, frame.h);
      gl.uniform3fv(dot.u('uCam'), cam);
      gl.uniform1f(dot.u('uAll'), all);
      squares(b);
    };
    dots(lights, 1);
    dots(far, 1);
    if (bursts.length) {
      gl.useProgram(shell.p);
      frameU(shell);
      for (const b of bursts) {
        // Fireworks keep their place in the picture's sky.
        const x = shot.fireworks ? (b.x - frame.x) / frame.w + (cam[0] * shot.focus) / frame.w : b.x;
        const y = shot.fireworks ? (b.y - frame.y) / frame.h + (cam[1] * shot.focus) / frame.h : b.y;
        gl.uniform4f(shell.u('uAt'), x, y, b.size / frame.h, b.age);
        gl.uniform4f(shell.u('uKind'), b.drag, b.fall, b.life, b.trail);
        gl.uniform3fv(shell.u('uOne'), b.one);
        gl.uniform3fv(shell.u('uTwo'), b.two);
        gl.uniform2f(shell.u('uStyle'), b.glitter, Math.max(0.0011, 0.0016 / frame.h));
        gl.uniform1f(shell.u('uBright'), b.bright);
        gl.bindVertexArray(stars.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 16, Math.min(stars.count, b.stars));
      }
    }

    // 2. The picture over it, lamp by lamp.
    gl.disable(gl.BLEND);
    into(scene);
    gl.useProgram(plate.p);
    maps.forEach((m, i) => bind(i, m, plate.u(['uA', 'uB', 'uC', 'uD', 'uDepth', 'uCut'][i])));
    bind(6, night.tex, plate.u('uBehind'));
    gl.uniform3fv(plate.u('uGain[0]'), gain.flat());
    gl.uniform4f(plate.u('uMap'), frame.x, frame.y, frame.w, frame.h);
    gl.uniform3fv(plate.u('uCam'), cam);
    gl.uniform1f(plate.u('uFour'), shot.pictures.length > 3 ? 1 : 0);
    gl.uniform1f(plate.u('uFade'), o.small ? 0.07 : 0);
    const swing = shot.swings ?? [];
    gl.uniform4fv(plate.u('uSwing[0]'), [0, 1, 2].flatMap((i) => (swing[i] ? [...swing[i], 0.011 * Math.sin(t * (1.05 + i * 0.17) + i * 2.1) * (0.7 + 0.3 * Math.sin(t * 0.19 + i))] : [0, 0, 0, 0])));
    full();

    // 3. In front of it: flames, then whatever is in the air.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (wicks) {
      gl.useProgram(flame.p);
      frameU(flame);
      gl.uniform4f(flame.u('uPlace'), frame.x, frame.y, frame.w, frame.h);
      gl.uniform3fv(flame.u('uCam'), cam);
      gl.uniform1f(flame.u('uLit'), smooth(0.5, 1.5, on) * lit);
      squares(wicks);
    }
    if (paper.count) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(foil.p);
      frameU(foil);
      gl.uniform4f(foil.u('uFrame'), aspect, 1, o.still ? 40 : t, 1);
      gl.uniform3fv(foil.u('uCam'), cam);
      squares(paper);
      gl.blendFunc(gl.ONE, gl.ONE);
    }
    dots(near, 1);
    gl.disable(gl.BLEND);

    // 4. Bright things glow: down to a few pixels and back up.
    gl.useProgram(down.p);
    let from = scene;
    for (const g of glow) {
      into(g);
      bind(0, from.tex, down.u('uFrom'));
      gl.uniform2f(down.u('uStep'), 0.5 / g.w, 0.5 / g.h);
      full();
      from = g;
    }
    gl.useProgram(up.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (let i = glow.length - 1; i > 0; i--) {
      into(glow[i - 1]);
      bind(0, glow[i].tex, up.u('uFrom'));
      gl.uniform2f(up.u('uStep'), 0.5 / glow[i].w, 0.5 / glow[i].h);
      gl.uniform1f(up.u('uMix'), 0.62);
      full();
    }
    gl.disable(gl.BLEND);

    // 5. The print. It opens out of focus and pulls sharp.
    into(null);
    gl.useProgram(print.p);
    bind(0, scene.tex, print.u('uSharp'));
    bind(1, glow[0].tex, print.u('uSoft'));
    gl.uniform4f(print.u('uHow'), shot.glow, o.still || !ready ? 0 : 1 - smooth(0.3, 2.3, on), shot.exposure, t);
    gl.uniform1f(print.u('uCorners'), o.small ? 0 : 0.55);
    full();
    gl.bindVertexArray(null);
  };

  let raf = 0;
  let last = 0;
  let time = o.still ? SETTLED : 0;
  let slow = 0;
  const tick = (now: number) => {
    if (resting || gone) return;
    raf = window.requestAnimationFrame(tick);
    // A hidden tab stops the frames; time picks up where it was.
    const step = last ? Math.min((now - last) / 1000, 0.05) : 0;
    // A device that can't keep up gets fewer pixels, not fewer frames.
    if (last && now - last > 26 && now - last < 400) slow += 1;
    else slow = Math.max(0, slow - 0.5);
    last = now;
    if (slow > 20 && quality > 0.7) {
      quality = Math.max(0.65, quality * 0.8);
      slow = 0;
      resize();
    }
    time += step;
    const ease = 1 - Math.exp(-3.2 * step);
    camera.lx = mix(camera.lx, camera.x, ease);
    camera.ly = mix(camera.ly, camera.y, ease);
    if (!held) {
      // Let go, and it drifts back like something on a spring.
      camera.vx += (-camera.px * 9 - camera.vx * 4.2) * step;
      camera.vy += (-camera.py * 9 - camera.vy * 4.2) * step;
      camera.px += camera.vx * step;
      camera.py += camera.vy * step;
    }
    show?.step(time);
    draw(time);
  };
  const lost = (e: Event) => {
    e.preventDefault();
    window.cancelAnimationFrame(raf);
  };
  canvas.addEventListener('webglcontextlost', lost);

  // A year with no picture of its own: the live night greets by itself.
  if (!shot.pictures.length) ready = true;
  else void Promise.all([...shot.pictures, shot.depth, shot.cut].map(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  })).then((all) => {
    if (gone) return;
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    all.forEach((img, i) => {
      const slot = i < shot.pictures.length ? i : 4 + i - shot.pictures.length;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, maps[slot]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, shot.beyond ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    });
    ready = true;
    since = time;
    if (o.still || resting) draw(time);
    o.onReady?.();
  }).catch(() => undefined); // offline, or a picture went missing: the night, the lights and the words are still there

  resize();
  if (o.still) draw(time);
  else raf = window.requestAnimationFrame(tick);

  return {
    resize: () => {
      resize();
      if (o.still || resting) draw(time);
    },
    pull: (x, y) => {
      const most = shot.sway * 2.2;
      camera.px = clamp(camera.px - x * most * 1.6, -most, most);
      camera.py = clamp(camera.py - y * most * 1.2, -most * 0.6, most * 0.6);
      if (o.still) draw(time);
    },
    lean: (x, y) => {
      camera.x = clamp(x, -1, 1);
      camera.y = clamp(y, -1, 1);
    },
    hold: (on) => {
      held = on;
      camera.vx = camera.vy = 0;
    },
    rest: (on) => {
      if (o.still || on === resting) return;
      resting = on;
      last = 0;
      window.cancelAnimationFrame(raf);
      if (!on) raf = window.requestAnimationFrame(tick);
    },
    stop: () => {
      gone = true;
      window.cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', lost);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
