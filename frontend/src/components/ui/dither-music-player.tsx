/**
 * Dither music player: a card whose cover is drawn as a field of dots behind
 * the controls, a progress line of dots with an equaliser riding the playhead,
 * and a play button whose dots fly between ▶ and ❚❚.
 *
 * 1.28 — from a component the owner supplied, fitted to this app:
 *  - it plays nothing itself. It is given an `engine` (what is playing and how
 *    to change it), so the app's one player stays the only source of sound;
 *  - no motion library and no web fonts: everything moves on one shared
 *    requestAnimationFrame loop that stops when nothing moves, when the tab is
 *    hidden and when the card is off screen, and that thins the dots out on a
 *    device that cannot keep up;
 *  - colours come in from the caller and from the design tokens, so it sits in
 *    light and dark;
 *  - without WebGL (or with `cover` off) the card is simply glass.
 * Reduced motion: the cover holds still and the equaliser stays two dots high.
 */
import * as React from "react";
import { cn } from "@/utils/cn";
import { formatDuration } from "@/utils/format";
import "@/styles/pages/dither.css";

/* ------------------------------------------------------------------ colour */
function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  return [255, 255, 255];
}

/* ------------------------------------------------------------------ shader */
/**
 * An ordered 8x8 Bayer dither of the cover, as dots. `u_fade` is how far down
 * the card the picture runs before it has faded into the glass.
 */
const DITHER_FRAG_SHADER = /* glsl */ `
precision mediump float;

uniform vec2 u_resolution;
uniform float u_cell;
uniform vec3 u_color;
uniform float u_bias;
uniform float u_dissolve;
uniform float u_hasOld;
uniform float u_hasNew;
uniform float u_aspectOld;
uniform float u_aspectNew;
uniform vec2 u_thumbCenter;
uniform float u_shockProgress;
uniform float u_shockActive;
uniform vec2 u_shockOrigin;
uniform float u_shockWidth;
uniform float u_shockMaxRadius;

uniform sampler2D u_texOld;
uniform sampler2D u_texNew;

// Pure GLSL ES 1.00 8x8 Bayer matrix (no bitwise XOR, works in WebGL1 and WebGL2).
float bayer2(vec2 p) {
  vec2 c = floor(mod(p, 2.0));
  return mod(c.x * 2.0 + c.y * 3.0, 4.0);
}

float bayer8(vec2 p) {
  float b0 = bayer2(p);
  float b1 = bayer2(floor(p * 0.5));
  float b2 = bayer2(floor(p * 0.25));
  return (b2 * 16.0 + b1 * 4.0 + b0 + 0.5) / 64.0;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float luminance(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  l = pow(max(l, 0.0), 0.9);
  return clamp((l - 0.5) * 1.25 + 0.5, 0.0, 1.0);
}

// Cover-fit UV anchored so the figure sits behind the header.
vec2 coverUv(vec2 uv, vec2 res, float texAspect) {
  float cardAspect = res.x / max(res.y, 1.0);
  vec2 scaled = uv;
  if (cardAspect > texAspect) {
    float ratio = texAspect / cardAspect;
    scaled.y = uv.y * ratio;
  } else {
    float ratio = cardAspect / max(texAspect, 0.01);
    scaled.x = (uv.x - 0.5) * ratio + 0.5;
  }
  return clamp(scaled, 0.0, 1.0);
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  vec2 cellIdx = floor(frag / u_cell);
  vec2 cellCenter = (cellIdx + 0.5) * u_cell;
  vec2 uv = clamp(cellCenter / u_resolution, 0.0, 1.0);

  // Vertical alpha mask: 1.0 at 0%, 0.85 at 30%, 0.25 at 55%, 0.0 at 70%.
  float vMask = 1.0;
  if (uv.y > 0.55) {
    vMask = mix(0.25, 0.0, smoothstep(0.55, 0.70, uv.y));
  } else if (uv.y > 0.30) {
    vMask = mix(0.85, 0.25, smoothstep(0.30, 0.55, uv.y));
  } else {
    vMask = mix(1.0, 0.85, smoothstep(0.0, 0.30, uv.y));
  }
  if (vMask <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float bayer = bayer8(cellIdx);
  float noiseL = 0.22 + 0.28 * hash12(cellIdx);

  vec2 uvOld = coverUv(uv, u_resolution, u_aspectOld);
  vec2 uvNew = coverUv(uv, u_resolution, u_aspectNew);

  vec3 rgbOld = u_hasOld > 0.5 ? texture2D(u_texOld, uvOld).rgb : u_color;
  vec3 rgbNew = u_hasNew > 0.5 ? texture2D(u_texNew, uvNew).rgb : u_color;

  float lumOld = u_hasOld > 0.5 ? luminance(rgbOld) : noiseL;
  float lumNew = u_hasNew > 0.5 ? luminance(rgbNew) : noiseL;

  float radial = length(cellCenter - u_thumbCenter) / max(length(u_resolution), 1.0);
  float threshold = 0.7 * clamp(radial * 1.15, 0.0, 1.0) + 0.3 * bayer;
  float mixFactor = smoothstep(threshold - 0.08, threshold + 0.08, u_dissolve);
  float L = mix(lumOld, lumNew, mixFactor);
  vec3 artRgb = mix(rgbOld, rgbNew, mixFactor);

  // Boost color richness slightly so colorful album art reads vividly in fine dots.
  float artGray = dot(artRgb, vec3(0.299, 0.587, 0.114));
  vec3 dotColor = clamp(mix(vec3(artGray), artRgb, 1.28), 0.0, 1.0);
  if (u_hasNew < 0.5 && u_hasOld < 0.5) {
    dotColor = u_color;
  }

  float shockBias = 0.0;
  if (u_shockActive > 0.5) {
    float dist = length(cellCenter - u_shockOrigin);
    float ringPos = u_shockProgress * u_shockMaxRadius;
    float ringDist = abs(dist - ringPos);
    float ring = exp(-(ringDist * ringDist) / (2.0 * u_shockWidth * u_shockWidth * 0.25));
    shockBias = 0.5 * ring * (1.0 - u_shockProgress);
  }

  float totalBias = u_bias + shockBias;
  float eps = 0.08;
  float radius = 0.46 * u_cell * smoothstep(-eps, eps, L + totalBias - bayer);

  float d = length(frag - cellCenter);
  float aa = 0.65;
  float circle = 1.0 - smoothstep(radius - aa, radius + aa, d);

  float maxAlpha = (u_hasNew < 0.5 && u_hasOld < 0.5) ? 0.0 : 0.42;
  float alpha = circle * vMask * maxAlpha;

  gl_FragColor = vec4(dotColor * alpha, alpha);
}
`;

/* ---------------------------------------------------------- one shared loop */
/**
 * Callback signature for shared-loop subscribers.
 * Return `true` to keep the loop running on the next frame, or `false` when settled.
 */
type RafSubscriber = (dt: number, nowMs: number) => boolean;

interface AdaptiveQualityState {
  /** Current dither cell size in CSS px (4 default, steps to 6 under load). */
  cellSize: number;
  /** Whether pointer depth parallax/tilt is disabled by the governor. */
  disablePointerDepth: boolean;
  /** Whether the background dither animation is frozen by the governor. */
  freezeBackground: boolean;
}

interface SharedRafController {
  /** Register a frame callback. Returns an unsubscribe function. */
  subscribe: (id: string, fn: RafSubscriber) => () => void;
  /** Request the loop to wake up (e.g., on pointer move, hover, or playback start). */
  wake: () => void;
  /** Current adaptive quality state. */
  getQuality: () => AdaptiveQualityState;
  /** Subscribe to quality downgrades. */
  onQualityChange: (listener: (q: AdaptiveQualityState) => void) => () => void;
}

/**
 * One shared `requestAnimationFrame` loop for all canvases & physics inside MusicPlayer.
 * - Stops completely when all subscribers return `false` (zero idle CPU).
 * - Pauses when `document.hidden` or when the player is off-screen.
 * - Includes an adaptive frame-time governor (steps down after 2s over budget).
 */
function useRafLoop(containerRef: React.RefObject<HTMLElement | null>): SharedRafController {
  const subscribersRef = React.useRef<Map<string, RafSubscriber>>(new Map());
  const qualityListenersRef = React.useRef<Set<(q: AdaptiveQualityState) => void>>(new Set());
  const rafIdRef = React.useRef<number | null>(null);
  const lastTimeRef = React.useRef<number>(0);
  const visibleRef = React.useRef<boolean>(true);
  const onScreenRef = React.useRef<boolean>(true);
  const overBudgetMsRef = React.useRef<number>(0);

  const qualityRef = React.useRef<AdaptiveQualityState>({
    cellSize: 2.5,
    disablePointerDepth: false,
    freezeBackground: false,
  });

  const emitQuality = React.useCallback((next: AdaptiveQualityState) => {
    qualityRef.current = next;
    for (const listener of qualityListenersRef.current) {
      listener(next);
    }
  }, []);

  const stop = React.useCallback(() => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    lastTimeRef.current = 0;
  }, []);

  const tick = React.useCallback(
    (nowMs: number) => {
      rafIdRef.current = null;
      if (!visibleRef.current || !onScreenRef.current) {
        lastTimeRef.current = 0;
        return;
      }

      const prev = lastTimeRef.current || nowMs;
      const rawDt = Math.max(0, (nowMs - prev) / 1000);
      lastTimeRef.current = nowMs;
      // Clamp dt for stability across tab switches while keeping 60Hz/120Hz identical.
      const dt = Math.min(rawDt, 1 / 30);

      const frameStart = typeof performance !== "undefined" ? performance.now() : nowMs;
      let keepAlive = false;
      for (const fn of subscribersRef.current.values()) {
        if (fn(dt, nowMs)) {
          keepAlive = true;
        }
      }
      const frameCost = (typeof performance !== "undefined" ? performance.now() : nowMs) - frameStart;

      // Adaptive governor: if frame work or cadence stays over budget for 2s, step down cleanly.
      if (rawDt > 0 && (rawDt > 0.022 || frameCost > 10)) {
        overBudgetMsRef.current += rawDt * 1000;
        if (overBudgetMsRef.current >= 2000) {
          overBudgetMsRef.current = 0;
          const q = qualityRef.current;
          if (q.cellSize < 6) {
            emitQuality({ ...q, cellSize: 6 });
          } else if (!q.disablePointerDepth) {
            emitQuality({ ...q, disablePointerDepth: true });
          } else if (!q.freezeBackground) {
            emitQuality({ ...q, freezeBackground: true });
          }
        }
      } else {
        overBudgetMsRef.current = Math.max(0, overBudgetMsRef.current - rawDt * 500);
      }

      if (keepAlive && typeof requestAnimationFrame !== "undefined") {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        lastTimeRef.current = 0;
      }
    },
    [emitQuality]
  );

  const wake = React.useCallback(() => {
    if (typeof window === "undefined" || typeof requestAnimationFrame === "undefined") return;
    if (!visibleRef.current || !onScreenRef.current) return;
    if (rafIdRef.current !== null) return;
    lastTimeRef.current = performance.now();
    rafIdRef.current = requestAnimationFrame(tick);
  }, [tick]);

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => {
      visibleRef.current = !document.hidden;
      if (!visibleRef.current) {
        stop();
      } else {
        wake();
      }
    };
    visibleRef.current = !document.hidden;
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [stop, wake]);

  React.useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        onScreenRef.current = entry.isIntersecting;
        if (!entry.isIntersecting) {
          stop();
        } else {
          wake();
        }
      },
      { threshold: 0.01 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [containerRef, stop, wake]);

  React.useEffect(() => () => stop(), [stop]);

  return React.useMemo(
    () => ({
      subscribe: (id: string, fn: RafSubscriber) => {
        subscribersRef.current.set(id, fn);
        wake();
        return () => {
          subscribersRef.current.delete(id);
        };
      },
      wake,
      getQuality: () => qualityRef.current,
      onQualityChange: (listener: (q: AdaptiveQualityState) => void) => {
        qualityListenersRef.current.add(listener);
        return () => {
          qualityListenersRef.current.delete(listener);
        };
      },
    }),
    [wake]
  );
}

/* ----------------------------------------------------------------- squircle */
/**
 * Generates an SVG superellipse (Figma-style squircle, cornerSmoothing ~ 0.6) path
 * for a given width, height, and corner radius.
 */
function getSquirclePath(
  width: number,
  height: number,
  radius: number,
  smoothing = 0.6
): string {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  if (w === 0 || h === 0) return "";

  const maxR = Math.min(w, h) / 2;
  const r = Math.max(0, Math.min(radius, maxR));
  if (r <= 0.5) {
    return `M0,0 H${w} V${h} H0 Z`;
  }

  // Extend the tangent run-out based on cornerSmoothing (Figma 0.6 ≈ 1.28x radius, clamped).
  const p = Math.min(maxR, r * (1 + smoothing * 0.48));
  // Pull control handles inward for continuous curvature (G2-like smooth transition).
  const k = r * (0.45 * (1 - smoothing * 0.35));

  return [
    `M ${p.toFixed(2)},0`,
    `L ${(w - p).toFixed(2)},0`,
    `C ${(w - k).toFixed(2)},0 ${w.toFixed(2)},${k.toFixed(2)} ${w.toFixed(2)},${p.toFixed(2)}`,
    `L ${w.toFixed(2)},${(h - p).toFixed(2)}`,
    `C ${w.toFixed(2)},${(h - k).toFixed(2)} ${(w - k).toFixed(2)},${h.toFixed(2)} ${(w - p).toFixed(2)},${h.toFixed(2)}`,
    `L ${p.toFixed(2)},${h.toFixed(2)}`,
    `C ${k.toFixed(2)},${h.toFixed(2)} 0,${(h - k).toFixed(2)} 0,${(h - p).toFixed(2)}`,
    `L 0,${p.toFixed(2)}`,
    `C 0,${k.toFixed(2)} ${k.toFixed(2)},0 ${p.toFixed(2)},0`,
    "Z",
  ].join(" ");
}

interface SquircleProps {
  radius: number;
  smoothing?: number;
  /** Optional 1px inner stroke color drawn inside the squircle path. */
  strokeColor?: string;
  /** Optional top-edge highlight color fading down to transparent. */
  topHighlightColor?: string;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

/**
 * Clips children to a true superellipse squircle path and optionally draws
 * a crisp 1px inner stroke + top-edge highlight inside the path.
 */
export function Squircle({
  radius,
  smoothing = 0.6,
  strokeColor,
  topHighlightColor,
  className,
  style,
  children,
}: SquircleProps) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const gradId = React.useId().replace(/:/g, "");

  React.useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const w = node.clientWidth;
      const h = node.clientHeight;
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const path = React.useMemo(
    () => getSquirclePath(size.w, size.h, radius, smoothing),
    [size.w, size.h, radius, smoothing]
  );

  return (
    <div
      ref={ref}
      className={`relative ${className ?? ""}`}
      style={{
        ...style,
        clipPath: path ? `path('${path}')` : undefined,
        WebkitClipPath: path ? `path('${path}')` : undefined,
      }}
    >
      {children}

      {(strokeColor || topHighlightColor) && size.w > 0 && size.h > 0 ? (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${size.w} ${size.h}`}
          className="pointer-events-none absolute inset-0 z-30 h-full w-full"
          fill="none"
        >
          {topHighlightColor ? (
            <defs>
              <linearGradient id={`${gradId}-hi`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={topHighlightColor} />
                <stop offset="28%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>
            </defs>
          ) : null}
          {strokeColor ? (
            <path d={path} stroke={strokeColor} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          ) : null}
          {topHighlightColor ? (
            <path
              d={path}
              stroke={`url(#${gradId}-hi)`}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>
      ) : null}
    </div>
  );
}

/** Squircle-shaped focus ring overlay (2px stroke, 3px outside the button). */
function SquircleFocusRing({
  size,
  radius,
  visible,
}: {
  size: number;
  radius: number;
  visible: boolean;
}) {
  const pad = 3;
  const outer = size + pad * 2;
  const path = React.useMemo(
    () => getSquirclePath(size + pad, size + pad, radius + pad * 0.5, 0.6),
    [size, pad, radius]
  );

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${outer} ${outer}`}
      className="pointer-events-none absolute -inset-[3px] z-30 transition-opacity duration-150"
      style={{ width: outer, height: outer, opacity: visible ? 1 : 0 }}
      fill="none"
    >
      <g transform={`translate(${pad * 0.5}, ${pad * 0.5})`}>
        <path d={path} stroke="rgb(var(--ember-400))" strokeWidth={2} />
      </g>
    </svg>
  );
}

/* ----------------------------------------------------------- the dotted cover */
const VERT_SHADER = /* glsl */ `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

function parseHexColor(hex: string): [number, number, number] {
  const [r, g, b] = parseHexRgb(hex);
  return [r / 255, g / 255, b / 255];
}

/** Exact cubic-bezier(0.65, 0, 0.35, 1) evaluation for the 800ms dissolve. */
function easeInOutCubicBezier(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  let s = u;
  for (let i = 0; i < 4; i += 1) {
    const inv = 1 - s;
    const x = 3 * inv * inv * s * 0.65 + 3 * inv * s * s * 0.35 + s * s * s;
    const dx = 3 * inv * inv * 0.65 + 6 * inv * s * (0.35 - 0.65) + 3 * s * s * (1 - 0.35);
    if (Math.abs(dx) < 1e-5) break;
    s = Math.max(0, Math.min(1, s - (x - u) / dx));
  }
  return s * s * s;
}

interface DitherBackgroundProps {
  artworkSrc: string;
  color: string;
  grain: number;
  isPlaying: boolean;
  isHovered: boolean;
  reducedMotion: boolean;
  shockwaveKey: number;
  getBass: () => number;
  thumbCenter?: { x: number; y: number };
  playCenter?: { x: number; y: number };
  raf: SharedRafController;
}

interface GlState {
  gl: WebGLRenderingContext | WebGL2RenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer | null;
  texOld: WebGLTexture | null;
  texNew: WebGLTexture | null;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

function compileShader(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  type: number,
  src: string
): { shader: WebGLShader | null; log: string | null } {
  const shader = gl.createShader(type);
  if (!shader) return { shader: null, log: "createShader returned null" };
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || "unknown compile error";
    gl.deleteShader(shader);
    return { shader: null, log };
  }
  return { shader, log: null };
}

function createPlaceholderTexture(
  gl: WebGLRenderingContext | WebGL2RenderingContext
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255])
  );
  return tex;
}

const DitherBackground = React.memo(function DitherBackground({
  artworkSrc,
  color,
  grain,
  isPlaying,
  isHovered,
  reducedMotion,
  shockwaveKey,
  getBass,
  thumbCenter = { x: 74, y: 74 },
  playCenter = { x: 200, y: 266 },
  raf,
}: DitherBackgroundProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const glStateRef = React.useRef<GlState | null>(null);
  const [glDisabled, setGlDisabled] = React.useState(false);
  /** Moves when the browser gives a lost canvas back: its pictures are gone and are sent again. */
  const [restored, setRestored] = React.useState(0);

  const sizeRef = React.useRef({ cssW: 0, cssH: 0 });
  const hasOldRef = React.useRef(false);
  const hasNewRef = React.useRef(false);
  const aspectOldRef = React.useRef(1);
  const aspectNewRef = React.useRef(1);
  const dissolveRef = React.useRef(1);
  const dissolveActiveRef = React.useRef(false);

  const hoverBiasRef = React.useRef(0);
  const bassBiasRef = React.useRef(0);
  const lastBassStepAtRef = React.useRef(0);
  const targetBassBiasRef = React.useRef(0);

  const shockProgressRef = React.useRef(0);
  const shockActiveRef = React.useRef(false);
  const lastShockKeyRef = React.useRef(shockwaveKey);

  const propsRef = React.useRef({
    color,
    grain,
    isPlaying,
    isHovered,
    reducedMotion,
    thumbCenter,
    playCenter,
    getBass,
  });
  propsRef.current = {
    color,
    grain,
    isPlaying,
    isHovered,
    reducedMotion,
    thumbCenter,
    playCenter,
    getBass,
  };

  const drawFrame = React.useCallback(
    (dt: number, nowMs: number): boolean => {
      const state = glStateRef.current;
      const canvas = canvasRef.current;
      if (!state || !canvas) return false;

      const cssW = sizeRef.current.cssW || canvas.clientWidth;
      const cssH = sizeRef.current.cssH || canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return false;

      const { gl, uniforms } = state;
      const p = propsRef.current;
      const quality = raf.getQuality();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxW = Math.max(1, Math.round(cssW * dpr));
      const pxH = Math.max(1, Math.round(cssH * dpr));

      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      let stillAnimating = false;

      const targetHover = p.isHovered ? 0.03 : 0;
      if (Math.abs(hoverBiasRef.current - targetHover) > 0.0004) {
        hoverBiasRef.current += (targetHover - hoverBiasRef.current) * Math.min(1, dt / 0.12);
        stillAnimating = true;
      } else {
        hoverBiasRef.current = targetHover;
      }

      if (p.isPlaying && !p.reducedMotion && !quality.freezeBackground) {
        if (nowMs - lastBassStepAtRef.current >= 160) {
          lastBassStepAtRef.current = nowMs;
          targetBassBiasRef.current = p.getBass() * 0.07;
        }
        const tau = targetBassBiasRef.current > bassBiasRef.current ? 0.06 : 0.3;
        bassBiasRef.current += (targetBassBiasRef.current - bassBiasRef.current) * Math.min(1, dt / tau);
        stillAnimating = true;
      } else if (Math.abs(bassBiasRef.current) > 0.0004) {
        bassBiasRef.current += (0 - bassBiasRef.current) * Math.min(1, dt / 0.18);
        stillAnimating = true;
      } else {
        bassBiasRef.current = 0;
      }

      if (dissolveActiveRef.current) {
        const dur = p.reducedMotion ? 0.18 : 0.8;
        dissolveRef.current = Math.min(1, dissolveRef.current + dt / dur);
        if (dissolveRef.current >= 1) {
          dissolveActiveRef.current = false;
        } else {
          stillAnimating = true;
        }
      }

      if (shockActiveRef.current) {
        shockProgressRef.current = Math.min(1, shockProgressRef.current + dt / 0.6);
        if (shockProgressRef.current >= 1) {
          shockActiveRef.current = false;
          shockProgressRef.current = 0;
        } else {
          stillAnimating = true;
        }
      }

      const cellCss = Math.max(p.grain, quality.cellSize);
      const [r, g, b] = parseHexColor(p.color);
      const maxRadius = Math.hypot(cssW, cssH) * dpr;

      gl.viewport(0, 0, pxW, pxH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.texOld);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, state.texNew);

      gl.uniform2f(uniforms.u_resolution, pxW, pxH);
      gl.uniform1f(uniforms.u_cell, cellCss * dpr);
      gl.uniform3f(uniforms.u_color, r, g, b);
      gl.uniform1f(uniforms.u_bias, hoverBiasRef.current + bassBiasRef.current);
      gl.uniform1f(uniforms.u_dissolve, easeInOutCubicBezier(dissolveRef.current));
      gl.uniform1f(uniforms.u_hasOld, hasOldRef.current ? 1 : 0);
      gl.uniform1f(uniforms.u_hasNew, hasNewRef.current ? 1 : 0);
      gl.uniform1f(uniforms.u_aspectOld, aspectOldRef.current);
      gl.uniform1f(uniforms.u_aspectNew, aspectNewRef.current);
      gl.uniform2f(uniforms.u_thumbCenter, p.thumbCenter.x * dpr, p.thumbCenter.y * dpr);
      gl.uniform1f(uniforms.u_shockProgress, shockProgressRef.current);
      gl.uniform1f(uniforms.u_shockActive, shockActiveRef.current ? 1 : 0);
      gl.uniform2f(uniforms.u_shockOrigin, p.playCenter.x * dpr, p.playCenter.y * dpr);
      gl.uniform1f(uniforms.u_shockWidth, 60 * dpr);
      gl.uniform1f(uniforms.u_shockMaxRadius, maxRadius);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return stillAnimating;
    },
    [raf]
  );

  const initGl = React.useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const opts: WebGLContextAttributes = {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: "high-performance",
    };
    const gl = canvas.getContext("webgl2", opts) ?? canvas.getContext("webgl", opts);
    if (!gl) {
      setGlDisabled(true);
      return false;
    }

    const vsRes = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
    const fsRes = compileShader(gl, gl.FRAGMENT_SHADER, DITHER_FRAG_SHADER);
    if (!vsRes.shader || !fsRes.shader) {
      setGlDisabled(true);
      return false;
    }
    const vs = vsRes.shader;
    const fs = fsRes.shader;

    const program = gl.createProgram();
    if (!program) {
      setGlDisabled(true);
      return false;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setGlDisabled(true);
      return false;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const loc = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const texOld = createPlaceholderTexture(gl);
    const texNew = createPlaceholderTexture(gl);

    const uniformNames = [
      "u_resolution",
      "u_cell",
      "u_color",
      "u_bias",
      "u_dissolve",
      "u_hasOld",
      "u_hasNew",
      "u_aspectOld",
      "u_aspectNew",
      "u_thumbCenter",
      "u_shockProgress",
      "u_shockActive",
      "u_shockOrigin",
      "u_shockWidth",
      "u_shockMaxRadius",
      "u_texOld",
      "u_texNew",
    ];
    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    for (const name of uniformNames) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }

    gl.useProgram(program);
    gl.uniform1i(uniforms.u_texOld, 0);
    gl.uniform1i(uniforms.u_texNew, 1);

    glStateRef.current = { gl, program, buffer: buf, texOld, texNew, uniforms };
    return true;
  }, []);

  // Size canvas via ResizeObserver and draw a static frame on mount & resize.
  React.useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    initGl();

    const updateSize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) {
        sizeRef.current = { cssW: w, cssH: h };
        drawFrame(0, performance.now());
      }
    };

    updateSize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateSize) : null;
    ro?.observe(canvas);

    const onLost = (e: Event) => {
      e.preventDefault();
      glStateRef.current = null;
    };
    const onRestored = () => {
      if (initGl()) {
        hasOldRef.current = false;
        hasNewRef.current = false;
        setRestored((n) => n + 1);
        drawFrame(0, performance.now());
        raf.wake();
      }
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    return () => {
      ro?.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      const st = glStateRef.current;
      if (st) {
        if (st.texOld) st.gl.deleteTexture(st.texOld);
        if (st.texNew) st.gl.deleteTexture(st.texNew);
        if (st.buffer) st.gl.deleteBuffer(st.buffer);
        st.gl.deleteProgram(st.program);
      }
      glStateRef.current = null;
    };
  }, [drawFrame, initGl, raf]);

  // Decode & upload artwork with img.decode(), then draw immediately & run radial dissolve.
  React.useEffect(() => {
    if (!artworkSrc || glDisabled) return;
    let cancelled = false;

    const loadArtwork = async () => {
      try {
        const img = new window.Image();
        img.crossOrigin = "anonymous";
        img.src = artworkSrc;
        await img.decode();
        if (cancelled) return;

        const w = img.naturalWidth || 128;
        const h = img.naturalHeight || 128;
        const aspect = w / Math.max(1, h);
        const scale = Math.min(1, 128 / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        let source: TexImageSource = img;
        let bitmap: ImageBitmap | null = null;
        if (typeof createImageBitmap === "function") {
          try {
            bitmap = await createImageBitmap(img, {
              resizeWidth: targetW,
              resizeHeight: targetH,
              resizeQuality: "medium",
            });
            source = bitmap;
          } catch {
            source = img;
          }
        }
        if (cancelled) {
          bitmap?.close();
          return;
        }

        const state = glStateRef.current;
        if (!state) {
          bitmap?.close();
          return;
        }
        const { gl, texOld, texNew } = state;

        if (hasNewRef.current && texOld && texNew) {
          state.texOld = texNew;
          state.texNew = texOld;
          hasOldRef.current = true;
          aspectOldRef.current = aspectNewRef.current;
        }
        aspectNewRef.current = aspect;

        const uploadTarget = state.texNew;
        if (uploadTarget) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, uploadTarget);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          try {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
            hasNewRef.current = true;
          } catch {
            bitmap?.close();
            return;
          }
        }
        bitmap?.close();

        dissolveRef.current = 0;
        dissolveActiveRef.current = true;
        drawFrame(0, performance.now());
        raf.wake();
      } catch {
        // The cover could not be read (offline, or a host without CORS): the card stays plain glass.
      }
    };

    void loadArtwork();
    return () => {
      cancelled = true;
    };
  }, [artworkSrc, drawFrame, glDisabled, raf, restored]);

  // Redraw one static frame on theme/color/grain changes even when paused.
  React.useEffect(() => {
    drawFrame(0, performance.now());
    raf.wake();
  }, [isPlaying, isHovered, color, grain, drawFrame, raf]);

  React.useEffect(() => {
    if (shockwaveKey === lastShockKeyRef.current) return;
    lastShockKeyRef.current = shockwaveKey;
    if (propsRef.current.reducedMotion) return;
    shockProgressRef.current = 0;
    shockActiveRef.current = true;
    raf.wake();
  }, [shockwaveKey, raf]);

  React.useEffect(() => {
    return raf.subscribe("dither-bg", drawFrame);
  }, [drawFrame, raf]);

  if (glDisabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
});

/* ------------------------------------------------------------ the dotted line */
interface ProgressDotsProps {
  color: string;
  duration: number;
  isPlaying: boolean;
  isEnded: boolean;
  reducedMotion: boolean;
  getCurrentTime: () => number;
  getBufferedRatio: () => number;
  sampleSpectrum: (dt: number) => { bands: Float32Array; bass: number };
  onSeek: (seconds: number) => void;
  onScrubStateChange?: (scrubbing: boolean, scrubTime: number | null) => void;
  onDisplayTimeTick?: (seconds: number) => void;
  raf: SharedRafController;
}

const EQ_PITCH = 4;
const MAX_EQ_ROWS = 12;
const BAR_HEIGHT = 64;
const BUCKET_COUNT = 6;
const MAX_COLS = 160;

/** Deterministic ±6% per-column variation so neighboring columns feel organic. */
function seededColJitter(col: number): number {
  const x = Math.sin(col * 12.9898 + 78.233) * 43758.5453;
  const frac = x - Math.floor(x);
  return 0.94 + frac * 0.12;
}

const ProgressDots = React.memo(function ProgressDots({
  color,
  duration,
  isPlaying,
  isEnded,
  reducedMotion,
  getCurrentTime,
  getBufferedRatio,
  sampleSpectrum,
  onSeek,
  onScrubStateChange,
  onDisplayTimeTick,
  raf,
}: ProgressDotsProps) {
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  const [hoverTime, setHoverTime] = React.useState<{ x: number; time: number } | null>(null);
  const [ariaNow, setAriaNow] = React.useState(0);

  // Pre-allocated physics & peak-hold buffers (zero allocations per frame).
  const colHeightsRef = React.useRef<Float32Array>(new Float32Array(MAX_COLS));
  const colVelocitiesRef = React.useRef<Float32Array>(new Float32Array(MAX_COLS));
  const peakHeightsRef = React.useRef<Float32Array>(new Float32Array(MAX_COLS));
  const peakHoldTimersRef = React.useRef<Float32Array>(new Float32Array(MAX_COLS));
  const peakVelsRef = React.useRef<Float32Array>(new Float32Array(MAX_COLS));

  const bucketXRef = React.useRef<Float32Array[]>(
    Array.from({ length: BUCKET_COUNT }, () => new Float32Array(MAX_COLS * (MAX_EQ_ROWS + 2)))
  );
  const bucketYRef = React.useRef<Float32Array[]>(
    Array.from({ length: BUCKET_COUNT }, () => new Float32Array(MAX_COLS * (MAX_EQ_ROWS + 2)))
  );
  const bucketRRef = React.useRef<Float32Array[]>(
    Array.from({ length: BUCKET_COUNT }, () => new Float32Array(MAX_COLS * (MAX_EQ_ROWS + 2)))
  );
  const bucketCountsRef = React.useRef<Int32Array>(new Int32Array(BUCKET_COUNT));

  const displayPosRef = React.useRef(0);
  const snapNextRef = React.useRef(false);
  const mountStartRef = React.useRef<number | null>(null);
  const lastAriaAtRef = React.useRef(0);
  const lastUiSecondRef = React.useRef(-1);

  const pointerHoverXRef = React.useRef<number | null>(null);
  const scrubbingRef = React.useRef(false);
  const scrubRatioRef = React.useRef(0);

  const rippleActiveRef = React.useRef(false);
  const rippleOriginXRef = React.useRef(0);
  const rippleTimeRef = React.useRef(0);

  const cachedSizeRef = React.useRef({ w: 324, cols: 81 });

  const propsRef = React.useRef({
    color,
    duration,
    isPlaying,
    isEnded,
    reducedMotion,
    getCurrentTime,
    getBufferedRatio,
    sampleSpectrum,
    onSeek,
    onScrubStateChange,
    onDisplayTimeTick,
  });
  propsRef.current = {
    color,
    duration,
    isPlaying,
    isEnded,
    reducedMotion,
    getCurrentTime,
    getBufferedRatio,
    sampleSpectrum,
    onSeek,
    onScrubStateChange,
    onDisplayTimeTick,
  };

  const bucketStyles = React.useMemo(() => {
    const [r, g, b] = parseHexRgb(color);
    const alphas = [0.22, 0.34, 0.48, 0.64, 0.80, 0.95];
    return alphas.map((a) => `rgba(${r},${g},${b},${a})`);
  }, [color]);
  const bucketStylesRef = React.useRef(bucketStyles);
  bucketStylesRef.current = bucketStyles;

  const triggerRipple = React.useCallback(
    (originX: number) => {
      if (propsRef.current.reducedMotion) return;
      rippleActiveRef.current = true;
      rippleOriginXRef.current = originX;
      rippleTimeRef.current = 0;
      raf.wake();
    },
    [raf]
  );

  React.useEffect(() => {
    const node = wrapRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const updateSize = () => {
      const w = node.clientWidth || 324;
      const cols = Math.max(8, Math.min(MAX_COLS, Math.floor(w / EQ_PITCH)));
      cachedSizeRef.current = { w, cols };
      raf.wake();
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(node);
    return () => ro.disconnect();
  }, [raf]);

  React.useEffect(() => {
    raf.wake();
  }, [isPlaying, isEnded, duration, color, raf]);

  React.useEffect(() => {
    return raf.subscribe("progress-dots", (dt, nowMs) => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;

      if (mountStartRef.current === null) mountStartRef.current = nowMs;
      const mountElapsed = nowMs - mountStartRef.current;

      const p = propsRef.current;
      const { w, cols } = cachedSizeRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxW = Math.max(1, Math.round(w * dpr));
      const pxH = Math.max(1, Math.round(BAR_HEIGHT * dpr));
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      let stillAnimating = false;
      const dur = p.duration > 0 ? p.duration : 1;
      const trueTime = p.getCurrentTime();
      const trueRatio = p.isEnded ? 1 : Math.min(1, Math.max(0, trueTime / dur));

      const targetRatio = scrubbingRef.current ? scrubRatioRef.current : trueRatio;
      if (snapNextRef.current || scrubbingRef.current) {
        displayPosRef.current = targetRatio;
        snapNextRef.current = false;
      } else {
        const diff = targetRatio - displayPosRef.current;
        if (Math.abs(diff) > 0.0002) {
          displayPosRef.current += diff * Math.min(1, dt * 18);
          stillAnimating = true;
        } else {
          displayPosRef.current = targetRatio;
        }
      }

      if (p.isPlaying) {
        stillAnimating = true;
      }

      const shownSec = Math.floor(displayPosRef.current * (p.duration || 0));
      if (!scrubbingRef.current && shownSec !== lastUiSecondRef.current) {
        lastUiSecondRef.current = shownSec;
        p.onDisplayTimeTick?.(shownSec);
      }
      if (nowMs - lastAriaAtRef.current >= 1000) {
        lastAriaAtRef.current = nowMs;
        setAriaNow(shownSec);
      }

      const { bands } = p.sampleSpectrum(dt);
      const bandCount = bands.length;
      const maxRows = p.reducedMotion ? 2 : MAX_EQ_ROWS;
      const playheadCol = displayPosRef.current * (cols - 1);
      const bufferedCols = p.getBufferedRatio() * (cols - 1);
      const hoverCol =
        pointerHoverXRef.current !== null ? pointerHoverXRef.current / EQ_PITCH - 0.5 : null;

      if (rippleActiveRef.current) {
        rippleTimeRef.current += dt;
        if (rippleTimeRef.current > 1.2) {
          rippleActiveRef.current = false;
        } else {
          stillAnimating = true;
        }
      }

      const totalMountMs = Math.min(400, cols * 4);
      if (mountElapsed < totalMountMs + 220) {
        stillAnimating = true;
      }

      // Per-column spring + peak-hold update.
      const colHeights = colHeightsRef.current;
      const colVels = colVelocitiesRef.current;
      const peakHeights = peakHeightsRef.current;
      const peakHoldTimers = peakHoldTimersRef.current;
      const peakVels = peakVelsRef.current;
      const stiffness = 260;
      const damping = 20;

      for (let c = 0; c < cols; c += 1) {
        let targetH = 0;

        if (p.isPlaying && !p.isEnded) {
          const dist = Math.abs(c - playheadCol);
          if (dist <= 16) {
            // Soft outer-edge taper only; spectrum drives the ragged per-bar heights.
            const u = dist / 12.5;
            const superGauss = Math.exp(-(u * u * u * u));
            // Map each column to distinct frequency bands so neighboring bars move independently.
            const bA = (c * 7) % bandCount;
            const bB = (c * 13 + 5) % bandCount;
            const specVal = Math.max(0.08, bands[bA] * 0.72 + bands[bB] * 0.28);
            // Scale to 86% of maxRows so bars never clip flat against the ceiling.
            targetH = Math.min(maxRows * 0.86, specVal * superGauss * seededColJitter(c) * maxRows * 0.92);
          }
        }

        if (scrubbingRef.current && hoverCol !== null) {
          const hDist = Math.abs(c - hoverCol);
          if (hDist <= 6) {
            targetH = Math.max(targetH, (1 - hDist / 6.5) * maxRows * 0.75);
          }
        }

        const force = (targetH - colHeights[c]) * stiffness - colVels[c] * damping;
        colVels[c] += force * dt;
        colHeights[c] = Math.max(0, colHeights[c] + colVels[c] * dt);

        // Peak-hold dot: holds 200ms at new peak, then falls with gravity.
        if (colHeights[c] >= peakHeights[c]) {
          peakHeights[c] = colHeights[c];
          peakHoldTimers[c] = 0.2;
          peakVels[c] = 0;
        } else if (peakHoldTimers[c] > 0) {
          peakHoldTimers[c] = Math.max(0, peakHoldTimers[c] - dt);
        } else {
          peakVels[c] += 28 * dt;
          peakHeights[c] = Math.max(colHeights[c], peakHeights[c] - peakVels[c] * dt);
        }

        if (
          Math.abs(colVels[c]) > 0.01 ||
          Math.abs(targetH - colHeights[c]) > 0.01 ||
          peakHeights[c] > colHeights[c] + 0.05
        ) {
          stillAnimating = true;
        }
      }

      const counts = bucketCountsRef.current;
      counts.fill(0);

      const baselineY = BAR_HEIGHT - 4;
      const rowStep = 4;
      const offsetX = (w - cols * EQ_PITCH) * 0.5 + EQ_PITCH * 0.5;

      const pushDot = (x: number, y: number, r: number, opacity: number) => {
        if (r <= 0.1 || opacity <= 0.05) return;
        const clamped = Math.max(0.05, Math.min(1, opacity));
        const bucket = Math.min(
          BUCKET_COUNT - 1,
          Math.max(0, Math.round(((clamped - 0.2) / 0.75) * (BUCKET_COUNT - 1)))
        );
        const idx = counts[bucket];
        bucketXRef.current[bucket][idx] = x;
        bucketYRef.current[bucket][idx] = y;
        bucketRRef.current[bucket][idx] = r;
        counts[bucket] = idx + 1;
      };

      for (let c = 0; c < cols; c += 1) {
        const x = offsetX + c * EQ_PITCH;

        const colDelay = Math.min(400, c * 4);
        const mountT = Math.max(0, Math.min(1, (mountElapsed - colDelay) / 180));
        const mountEase = 1 - Math.pow(1 - mountT, 3);
        const mountYOffset = (1 - mountEase) * 8;

        let rippleDy = 0;
        if (rippleActiveRef.current) {
          const tR = rippleTimeRef.current;
          const distPx = Math.abs(x - rippleOriginXRef.current);
          const waveFront = 360 * tR;
          if (distPx <= waveFront + 40) {
            const k = 0.09;
            rippleDy =
              -6 *
              Math.sin(k * (distPx - waveFront)) *
              Math.exp(-tR / 0.4) *
              Math.exp(-Math.max(0, waveFront - distPx) * 0.012);
          }
        }

        let scrubScale = 1;
        if (scrubbingRef.current && hoverCol !== null) {
          const hDist = Math.abs(c - hoverCol);
          if (hDist <= 6) {
            scrubScale = 1 + 0.5 * (1 - hDist / 6);
          }
        }

        // Baseline row: played 0.95 (r=1.0), buffered 0.52, unbuffered 0.36 (r=0.8).
        let baseAlpha = 0.36;
        if (c <= Math.floor(playheadCol)) {
          baseAlpha = 0.95;
        } else if (c === Math.floor(playheadCol) + 1) {
          const frac = playheadCol - Math.floor(playheadCol);
          const restAlpha = c <= bufferedCols ? 0.52 : 0.36;
          baseAlpha = restAlpha + (0.95 - restAlpha) * frac;
        } else if (c <= bufferedCols) {
          baseAlpha = 0.52;
        }

        const isHoverCol = hoverCol !== null && !scrubbingRef.current && Math.round(hoverCol) === c;
        if (isHoverCol) {
          baseAlpha = Math.max(baseAlpha, 0.7);
        }

        const isPlayed = c <= Math.ceil(playheadCol);
        const baseR = (isPlayed ? 1.0 : 0.8) * scrubScale;
        pushDot(x, baselineY + mountYOffset + rippleDy, baseR, baseAlpha * mountEase);

        // Equalizer rows above baseline: lit radius 1.15px, opacity ramps 0.95 -> 0.30.
        const hRows = colHeights[c];
        const wholeRows = Math.floor(hRows);
        const fracRow = hRows - wholeRows;

        for (let rIdx = 1; rIdx <= maxRows; rIdx += 1) {
          const heightFrac = rIdx / maxRows;
          const rampAlpha = 0.95 - heightFrac * (0.95 - 0.3);

          if (rIdx <= wholeRows) {
            pushDot(
              x,
              baselineY - rIdx * rowStep + mountYOffset + rippleDy,
              1.15 * scrubScale,
              rampAlpha * mountEase
            );
          } else if (rIdx === wholeRows + 1 && fracRow > 0.06) {
            // Top dot scales smoothly by fractional height.
            pushDot(
              x,
              baselineY - rIdx * rowStep + mountYOffset + rippleDy,
              1.15 * fracRow * scrubScale,
              rampAlpha * mountEase
            );
          } else if (isHoverCol && rIdx <= 5) {
            pushDot(
              x,
              baselineY - rIdx * rowStep + mountYOffset + rippleDy,
              1.0 * scrubScale,
              0.5 * (1 - rIdx * 0.12) * mountEase
            );
          }
        }

        // Peak-hold dot above active column.
        const peakRow = Math.round(peakHeights[c]);
        if (peakRow > wholeRows + 1 && peakRow <= maxRows) {
          const peakAlpha = 0.95 - (peakRow / maxRows) * (0.95 - 0.3);
          pushDot(
            x,
            baselineY - peakRow * rowStep + mountYOffset + rippleDy,
            1.15 * scrubScale,
            peakAlpha * mountEase
          );
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, BAR_HEIGHT);
      const styles = bucketStylesRef.current;

      for (let b = 0; b < BUCKET_COUNT; b += 1) {
        const count = counts[b];
        if (count === 0) continue;
        ctx.fillStyle = styles[b];
        ctx.beginPath();
        const bx = bucketXRef.current[b];
        const by = bucketYRef.current[b];
        const br = bucketRRef.current[b];
        for (let i = 0; i < count; i += 1) {
          const cx = bx[i];
          const cy = by[i];
          const cr = br[i];
          ctx.moveTo(cx + cr, cy);
          ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      return stillAnimating;
    });
  }, [raf]);

  const ratioFromClientX = (clientX: number): { ratio: number; localX: number } => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return { ratio: 0, localX: 0 };
    const localX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    return { ratio: localX / rect.width, localX };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { ratio, localX } = ratioFromClientX(e.clientX);
    scrubbingRef.current = true;
    scrubRatioRef.current = ratio;
    pointerHoverXRef.current = localX;
    const t = ratio * (duration || 0);
    setHoverTime({ x: localX, time: t });
    onScrubStateChange?.(true, t);
    triggerRipple(localX);
    raf.wake();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { ratio, localX } = ratioFromClientX(e.clientX);
    pointerHoverXRef.current = localX;
    const t = ratio * (duration || 0);
    setHoverTime({ x: localX, time: t });
    if (scrubbingRef.current) {
      scrubRatioRef.current = ratio;
      onScrubStateChange?.(true, t);
    }
    raf.wake();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors.
    }
    const { ratio } = ratioFromClientX(e.clientX);
    scrubbingRef.current = false;
    snapNextRef.current = true;
    const targetSec = ratio * (duration || 0);
    onSeek(targetSec);
    onScrubStateChange?.(false, null);
    raf.wake();
  };

  const onPointerLeave = () => {
    if (!scrubbingRef.current) {
      pointerHoverXRef.current = null;
      setHoverTime(null);
      raf.wake();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 15 : 5;
    let nextTime: number | null = null;
    if (e.key === "ArrowRight") nextTime = getCurrentTime() + step;
    else if (e.key === "ArrowLeft") nextTime = getCurrentTime() - step;
    else if (e.key === "Home") nextTime = 0;
    else if (e.key === "End") nextTime = duration || 0;
    if (nextTime === null) return;

    e.preventDefault();
    e.stopPropagation();
    const clamped = Math.max(0, Math.min(duration || 0, nextTime));
    snapNextRef.current = true;
    onSeek(clamped);
    raf.wake();
    const playheadX = ((clamped / (duration || 1)) * cachedSizeRef.current.w) || 0;
    triggerRipple(playheadX);
  };

  const pillLeft = hoverTime
    ? Math.max(24, Math.min((cachedSizeRef.current.w || 324) - 24, hoverTime.x))
    : 0;

  return (
    <div
      ref={wrapRef}
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, Math.round(duration))}
      aria-valuenow={ariaNow}
      aria-valuetext={`${formatDuration(ariaNow)} of ${formatDuration(duration)}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
      className="relative h-[64px] w-full cursor-pointer select-none touch-none rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-ember-400"
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />
      {hoverTime !== null ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 -translate-x-1/2 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink-950"
          style={{ left: pillLeft, background: "rgb(var(--ink-100))" }}
        >
          {formatDuration(hoverTime.time)}
        </div>
      ) : null}
    </div>
  );
});

/* ------------------------------------------------------------- the dotted keys */
interface GridDot {
  col: number;
  row: number;
  x: number;
  y: number;
  active: boolean;
  isBar?: boolean;
}

const MORPH_PITCH = 2;
/** Dot size of the play glyph and the skip keys. At 1x the gaps blur into grey, so the dots close up to keep the shape's contrast. */
const dotRadius = (dpr: number): number => (dpr < 1.5 ? 1.12 : 0.84);

function pointInTriangle(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): boolean {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;

  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;

  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-6) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function buildPlayDots(): GridDot[] {
  const dots: GridDot[] = [];
  for (let row = 0; row < 20; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      const gx = col + 0.5;
      const gy = row + 0.5;
      // Optically centered ~1 dot right on 20x20 lattice.
      if (pointInTriangle(gx, gy, 3.8, 1.2, 3.8, 18.8, 17.8, 10.0)) {
        dots.push({ col, row, x: gx * MORPH_PITCH, y: gy * MORPH_PITCH, active: true });
      }
    }
  }
  return dots;
}

function buildPauseDots(): GridDot[] {
  const dots: GridDot[] = [];
  for (let row = 2; row <= 17; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      if ((col >= 4 && col <= 7) || (col >= 12 && col <= 15)) {
        dots.push({ col, row, x: (col + 0.5) * MORPH_PITCH, y: (row + 0.5) * MORPH_PITCH, active: true });
      }
    }
  }
  return dots;
}

function buildRetryDots(): GridDot[] {
  const dots: GridDot[] = [];
  const cx = 10;
  const cy = 10;
  for (let row = 0; row < 20; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      const gx = col + 0.5;
      const gy = row + 0.5;
      const d = Math.hypot(gx - cx, gy - cy);
      const angle = Math.atan2(gy - cy, gx - cx);
      const onArc = d >= 5.2 && d <= 7.8 && !(angle > -0.9 && angle < -0.15);
      const onHead = pointInTriangle(gx, gy, 14.5, 2.5, 18.0, 7.2, 12.2, 7.2);
      if (onArc || onHead) {
        dots.push({ col, row, x: gx * MORPH_PITCH, y: gy * MORPH_PITCH, active: true });
      }
    }
  }
  return dots;
}

interface PairedParticle {
  sx: number;
  sy: number;
  sa: number;
  ex: number;
  ey: number;
  ea: number;
  targetCol: number;
  perpX: number;
  perpY: number;
  p: number;
  v: number;
  delayMs: number;
}

function pairDotSets(from: GridDot[], to: GridDot[]): PairedParticle[] {
  const a = [...from].sort((u, v) => (u.row !== v.row ? u.row - v.row : u.col - v.col));
  const b = [...to].sort((u, v) => (u.row !== v.row ? u.row - v.row : u.col - v.col));
  const n = Math.max(a.length, b.length);
  const particles: PairedParticle[] = [];

  for (let i = 0; i < n; i += 1) {
    const src = a[i];
    const dst = b[i];

    let sx: number;
    let sy: number;
    let sa: number;
    let ex: number;
    let ey: number;
    let ea: number;
    let targetCol: number;

    if (src && dst) {
      sx = src.x;
      sy = src.y;
      sa = 1;
      ex = dst.x;
      ey = dst.y;
      ea = 1;
      targetCol = dst.col;
    } else if (src && !dst) {
      // Collapse into nearest partner in `b`.
      let best = b[0] ?? src;
      let bestD = Infinity;
      for (const cand of b) {
        const d = Math.hypot(cand.x - src.x, cand.y - src.y);
        if (d < bestD) {
          bestD = d;
          best = cand;
        }
      }
      sx = src.x;
      sy = src.y;
      sa = 1;
      ex = best.x;
      ey = best.y;
      ea = 0;
      targetCol = best.col;
    } else {
      // Spawn from nearest partner in `a`.
      let best = a[0] ?? dst;
      let bestD = Infinity;
      for (const cand of a) {
        const d = Math.hypot(cand.x - dst.x, cand.y - dst.y);
        if (d < bestD) {
          bestD = d;
          best = cand;
        }
      }
      sx = best.x;
      sy = best.y;
      sa = 0;
      ex = dst.x;
      ey = dst.y;
      ea = 1;
      targetCol = dst.col;
    }

    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.hypot(dx, dy) || 1;
    particles.push({
      sx,
      sy,
      sa,
      ex,
      ey,
      ea,
      targetCol,
      perpX: -dy / len,
      perpY: dx / len,
      p: 0,
      v: 0,
      delayMs: Math.min(150, targetCol * 7),
    });
  }
  return particles;
}

interface PlayPauseMorphProps {
  isPlaying: boolean;
  isBuffering: boolean;
  isError: boolean;
  color: string;
  reducedMotion: boolean;
  onClick: () => void;
  /** The button's accessible name. */
  label: string;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
  raf: SharedRafController;
}

const PlayPauseMorph = React.memo(function PlayPauseMorph({
  isPlaying,
  isBuffering,
  isError,
  color,
  reducedMotion,
  onClick,
  label,
  buttonRef,
  raf,
}: PlayPauseMorphProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = React.useState(false);
  const [pressed, setPressed] = React.useState(false);
  const [focused, setFocused] = React.useState(false);

  const playDots = React.useMemo(() => buildPlayDots(), []);
  const pauseDots = React.useMemo(() => buildPauseDots(), []);
  const retryDots = React.useMemo(() => buildRetryDots(), []);

  const targetMode = isError ? "error" : isPlaying ? "pause" : "play";
  const prevModeRef = React.useRef<"play" | "pause" | "error">(targetMode);
  const particlesRef = React.useRef<PairedParticle[]>(
    pairDotSets(
      targetMode === "pause" ? pauseDots : targetMode === "error" ? retryDots : playDots,
      targetMode === "pause" ? pauseDots : targetMode === "error" ? retryDots : playDots
    ).map((pt) => ({ ...pt, p: 1 }))
  );

  const morphStartMsRef = React.useRef(0);
  const morphDirRef = React.useRef<"forward" | "reverse">("forward");
  const hoverProgRef = React.useRef(0);
  const pressScaleRef = React.useRef(1);
  const pressVelRef = React.useRef(0);
  const bufferAngleRef = React.useRef(0);

  const dotColor = color || "#ffffff";
  const squircle64 = React.useMemo(() => getSquirclePath(64, 64, 22, 0.6), []);

  const propsRef = React.useRef({
    hovered,
    pressed,
    isBuffering,
    dotColor,
    reducedMotion,
  });
  propsRef.current = { hovered, pressed, isBuffering, dotColor, reducedMotion };

  // Trigger particle pairing on play <-> pause <-> error state change.
  React.useEffect(() => {
    if (prevModeRef.current === targetMode) return;
    const fromDots =
      prevModeRef.current === "pause"
        ? pauseDots
        : prevModeRef.current === "error"
          ? retryDots
          : playDots;
    const toDots =
      targetMode === "pause" ? pauseDots : targetMode === "error" ? retryDots : playDots;

    morphDirRef.current = targetMode === "pause" ? "forward" : "reverse";
    prevModeRef.current = targetMode;
    particlesRef.current = pairDotSets(fromDots, toDots);
    morphStartMsRef.current = performance.now();
    raf.wake();
  }, [targetMode, playDots, pauseDots, retryDots, raf]);

  const drawCanvas = React.useCallback((dt: number, nowMs: number): boolean => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    const p = propsRef.current;
    const size = 40;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(size * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }

    let stillAnimating = false;

    // Hover wave (180ms).
    const hTarget = p.hovered && !p.reducedMotion ? 1 : 0;
    if (Math.abs(hoverProgRef.current - hTarget) > 0.005) {
      hoverProgRef.current += (hTarget - hoverProgRef.current) * Math.min(1, dt / 0.09);
      stillAnimating = true;
    } else {
      hoverProgRef.current = hTarget;
    }

    // Glyph press spring (0.92, stiffness 700, damping 32).
    const sTarget = p.pressed && !p.reducedMotion ? 0.92 : 1;
    const sForce = (sTarget - pressScaleRef.current) * 700 - pressVelRef.current * 32;
    pressVelRef.current += sForce * dt;
    pressScaleRef.current += pressVelRef.current * dt;
    if (Math.abs(pressVelRef.current) > 0.002 || Math.abs(sTarget - pressScaleRef.current) > 0.001) {
      stillAnimating = true;
    } else {
      pressScaleRef.current = sTarget;
      pressVelRef.current = 0;
    }

    if (p.isBuffering) {
      bufferAngleRef.current = (bufferAngleRef.current + (dt / 0.9) * Math.PI * 2) % (Math.PI * 2);
      stillAnimating = true;
    }

    const stiffness = morphDirRef.current === "forward" ? 220 : 200;
    const damping = morphDirRef.current === "forward" ? 22 : 24;
    const elapsedMorph = nowMs - morphStartMsRef.current;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = p.dotColor;

    const particles = particlesRef.current;
    const center = size / 2;
    const perDotAlpha = p.isBuffering || hoverProgRef.current > 0.01;

    if (!perDotAlpha) {
      ctx.globalAlpha = 0.94;
      ctx.beginPath();
    }

    for (let i = 0; i < particles.length; i += 1) {
      const pt = particles[i];
      if (p.reducedMotion) {
        pt.p = 1;
        pt.v = 0;
      } else if (elapsedMorph >= pt.delayMs && (pt.p < 0.999 || Math.abs(pt.v) > 0.002)) {
        const force = (1 - pt.p) * stiffness - pt.v * damping;
        pt.v += force * dt;
        pt.p += pt.v * dt;
        stillAnimating = true;
      } else if (elapsedMorph < pt.delayMs) {
        stillAnimating = true;
      } else {
        pt.p = 1;
        pt.v = 0;
      }

      const t = pt.p;
      const arc = Math.sin(Math.PI * Math.max(0, Math.min(1, t))) * 3;
      const rawX = pt.sx + (pt.ex - pt.sx) * t + pt.perpX * arc;
      const rawY = pt.sy + (pt.ey - pt.sy) * t + pt.perpY * arc;

      const x = center + (rawX - center) * pressScaleRef.current;
      const y = center + (rawY - center) * pressScaleRef.current;

      const activeScale = pt.sa + (pt.ea - pt.sa) * Math.max(0, Math.min(1, t));
      const arcGrow = 1 + 0.25 * Math.sin(Math.PI * Math.max(0, Math.min(1, t)));

      const distFromCenter = Math.hypot(rawX - center, rawY - center) / 20;
      const wave = Math.max(0, Math.min(1, hoverProgRef.current * 1.4 - distFromCenter * 0.4));
      const r = dotRadius(dpr) * activeScale * arcGrow * (1 + 0.08 * wave);

      if (r <= 0.08) continue;

      if (perDotAlpha) {
        let alpha = 0.94 + 0.06 * wave;
        if (p.isBuffering && distFromCenter > 0.45) {
          const angle = Math.atan2(rawY - center, rawX - center);
          const diff = Math.cos(angle - bufferAngleRef.current);
          alpha = 0.4 + 0.6 * Math.max(0, diff);
        }
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }

    if (!perDotAlpha) {
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    return stillAnimating;
  }, []);

  // Synchronous draw on mount so button is never empty on first paint.
  React.useLayoutEffect(() => {
    drawCanvas(0, performance.now());
  }, [drawCanvas, color]);

  React.useEffect(() => {
    raf.wake();
  }, [hovered, pressed, isBuffering, color, raf]);

  React.useEffect(() => {
    return raf.subscribe("play-pause-dots", drawCanvas);
  }, [drawCanvas, raf]);

  const bezelId = React.useId().replace(/:/g, "");

  return (
    <div
      className="relative h-[64px] w-[64px]"
      style={{ filter: "drop-shadow(0 12px 20px rgb(52 130 250 / 0.5))" }}
    >
      <SquircleFocusRing size={64} radius={22} visible={focused} />
      <button
        ref={buttonRef}
        type="button"
        onClick={onClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false);
          setPressed(false);
        }}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onFocus={(e) => {
          try {
            setFocused(e.currentTarget.matches(":focus-visible"));
          } catch {
            setFocused(true);
          }
        }}
        onBlur={() => setFocused(false)}
        aria-label={label}
        className="vx-dither-play relative flex h-[64px] w-[64px] cursor-pointer items-center justify-center focus:outline-none"
        style={{
          clipPath: `path('${squircle64}')`,
          WebkitClipPath: `path('${squircle64}')`,
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 64 64"
          className="pointer-events-none absolute inset-0 h-full w-full"
          fill="none"
        >
          <defs>
            <linearGradient id={`${bezelId}-bezel`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(255, 255, 255, 0.34)" />
              <stop offset="50%" stopColor="rgba(255, 255, 255, 0.08)" />
              <stop offset="100%" stopColor="rgba(255, 255, 255, 0.03)" />
            </linearGradient>
          </defs>
          <path
            d={squircle64}
            stroke={`url(#${bezelId}-bezel)`}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <canvas ref={canvasRef} className="relative h-[40px] w-[40px]" aria-hidden="true" />
      </button>
    </div>
  );
});

function buildSkipDots(direction: "prev" | "next"): GridDot[] {
  const dots: GridDot[] = [];
  for (let row = 0; row < 16; row += 1) {
    for (let col = 0; col < 16; col += 1) {
      const gx = col + 0.5;
      const gy = row + 0.5;
      const inBar =
        direction === "prev"
          ? col >= 2 && col <= 3 && row >= 2 && row <= 13
          : col >= 12 && col <= 13 && row >= 2 && row <= 13;
      const inTri =
        direction === "prev"
          ? pointInTriangle(gx, gy, 5.2, 8.0, 14.0, 2.2, 14.0, 13.8)
          : pointInTriangle(gx, gy, 10.8, 8.0, 2.0, 2.2, 2.0, 13.8);
      if (inBar || inTri) {
        dots.push({
          col,
          row,
          x: gx * MORPH_PITCH,
          y: gy * MORPH_PITCH,
          active: true,
          isBar: inBar,
        });
      }
    }
  }
  return dots;
}

const SkipDotButton = React.memo(function SkipDotButton({
  direction,
  disabled,
  reducedMotion,
  onClick,
  color,
  label,
  raf,
}: {
  direction: "prev" | "next";
  disabled: boolean;
  reducedMotion: boolean;
  onClick: () => void;
  color: string;
  label: string;
  raf: SharedRafController;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = React.useState(false);
  const [pressed, setPressed] = React.useState(false);
  const [focused, setFocused] = React.useState(false);

  const dots = React.useMemo(() => buildSkipDots(direction), [direction]);
  const squircle52 = React.useMemo(() => getSquirclePath(52, 52, 18, 0.6), []);

  const pressShiftRef = React.useRef(0);
  const pressVelRef = React.useRef(0);
  const clickAnimElapsedRef = React.useRef<number | null>(null);

  const propsRef = React.useRef({ direction, disabled, hovered, pressed, reducedMotion, color });
  propsRef.current = { direction, disabled, hovered, pressed, reducedMotion, color };

  const drawCanvas = React.useCallback(
    (dt: number): boolean => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;

      const p = propsRef.current;
      const size = 32;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const px = Math.round(size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }

      let stillAnimating = false;
      const sign = p.direction === "next" ? 1 : -1;

      // Press 3px shift spring.
      const shiftTarget = p.pressed && !p.disabled && !p.reducedMotion ? sign * 3 : 0;
      const force = (shiftTarget - pressShiftRef.current) * 520 - pressVelRef.current * 28;
      pressVelRef.current += force * dt;
      pressShiftRef.current += pressVelRef.current * dt;
      if (Math.abs(pressVelRef.current) > 0.01 || Math.abs(shiftTarget - pressShiftRef.current) > 0.01) {
        stillAnimating = true;
      } else {
        pressShiftRef.current = shiftTarget;
        pressVelRef.current = 0;
      }

      // Click 260ms triangle slide (6px in direction while fading to 30%, then returning).
      let triSlide = 0;
      let triAlphaMul = 1;
      if (clickAnimElapsedRef.current !== null && !p.reducedMotion) {
        clickAnimElapsedRef.current += dt;
        const t = clickAnimElapsedRef.current / 0.26;
        if (t >= 1) {
          clickAnimElapsedRef.current = null;
        } else {
          const wave = Math.sin(Math.PI * t);
          triSlide = sign * 6 * wave;
          triAlphaMul = 1 - 0.7 * wave;
          stillAnimating = true;
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = p.color;

      const baseAlpha = p.disabled ? 0.3 : p.hovered ? 1 : 0.86;

      const dot = dotRadius(dpr);
      // Batch into at most 2 fill() calls (bar + triangle).
      ctx.globalAlpha = baseAlpha;
      ctx.beginPath();
      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];
        if (!d.isBar) continue;
        const colStagger = 1 - Math.min(0.4, d.col * 0.03);
        const x = d.x + pressShiftRef.current * colStagger;
        ctx.moveTo(x + dot, d.y);
        ctx.arc(x, d.y, dot, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.globalAlpha = baseAlpha * triAlphaMul;
      ctx.beginPath();
      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];
        if (d.isBar) continue;
        const colStagger = 1 - Math.min(0.4, d.col * 0.03);
        const x = d.x + pressShiftRef.current * colStagger + triSlide;
        ctx.moveTo(x + dot, d.y);
        ctx.arc(x, d.y, dot, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.globalAlpha = 1;

      return stillAnimating;
    },
    [dots]
  );

  React.useLayoutEffect(() => {
    drawCanvas(0);
  }, [drawCanvas, disabled, hovered, color]);

  React.useEffect(() => {
    raf.wake();
  }, [disabled, hovered, pressed, raf]);

  React.useEffect(() => {
    return raf.subscribe(`skip-dots-${direction}`, (dt) => drawCanvas(dt));
  }, [direction, drawCanvas, raf]);

  return (
    <div className="relative h-[52px] w-[52px]">
      <SquircleFocusRing size={52} radius={18} visible={focused} />
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          clickAnimElapsedRef.current = 0;
          raf.wake();
          onClick();
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false);
          setPressed(false);
        }}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onFocus={(e) => {
          try {
            setFocused(e.currentTarget.matches(":focus-visible"));
          } catch {
            setFocused(true);
          }
        }}
        onBlur={() => setFocused(false)}
        aria-label={label}
        className="relative flex h-[52px] w-[52px] cursor-pointer items-center justify-center transition-colors duration-150 focus:outline-none disabled:cursor-not-allowed"
        style={{
          backgroundColor: !disabled && hovered ? "var(--vx-hover)" : "transparent",
          clipPath: `path('${squircle52}')`,
          WebkitClipPath: `path('${squircle52}')`,
        }}
      >
        <canvas ref={canvasRef} className="h-[32px] w-[32px]" aria-hidden="true" />
      </button>
    </div>
  );
});

/* ---------------------------------------------------------------- the player */
export interface DitherTrack {
  id: string;
  title: string;
  artist: string;
  /** Needs CORS: the cover is read into a texture. */
  artwork: string | null;
}

/** What is playing, and how to change it. Keep the object's functions stable: the loop holds on to them. */
export interface DitherEngine {
  duration: number;
  isPlaying: boolean;
  isBuffering: boolean;
  isEnded?: boolean;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  /** Read inside the animation loop, so the line moves smoothly between the player's own ticks. */
  getCurrentTime: () => number;
  /** 0…1. */
  getBufferedRatio: () => number;
  /** 24 log-spaced bands and the bass, 0…1, eased over `dt` seconds. The same array may be returned every time. */
  sampleSpectrum: (dt: number) => { bands: Float32Array; bass: number };
  getBass: () => number;
  /** Calls back when the place in the song moved while paused (a lyric line tapped, a saved moment): the line is not drawing then. Returns the way to stop. */
  onMoved?: (cb: () => void) => () => void;
}

export interface DitherMusicPlayerProps {
  track: DitherTrack;
  engine: DitherEngine;
  /** Dots and skip buttons, as a hex colour. */
  color: string;
  /** The play glyph, as a hex colour (it sits on the accent). */
  playColor: string;
  /** Dither cell size in CSS px. */
  grain?: number;
  /** Draw the cover behind the controls. */
  cover?: boolean;
  reducedMotion?: boolean;
  canPrev?: boolean;
  canNext?: boolean;
  /** Replaces the small cover, title and artist at the top. */
  header?: React.ReactNode;
  /** Either side of the transport (shuffle, repeat). */
  start?: React.ReactNode;
  end?: React.ReactNode;
  labels: { play: string; pause: string; prev: string; next: string };
  className?: string;
}

/** The elapsed time: only the digit that changes slides in. */
function RollingTime({ seconds, still }: { seconds: number; still: boolean }) {
  const text = formatDuration(seconds);
  if (still) return <span className="tabular-nums">{text}</span>;
  return (
    <span className="inline-flex tabular-nums">
      {text.split("").map((char, i) => (
        <span key={`${text.length - i}-${char}`} className="vx-dither-digit">{char}</span>
      ))}
    </span>
  );
}

function DefaultHeader({ track, thumbRef }: { track: DitherTrack; thumbRef: React.RefObject<HTMLDivElement | null> }) {
  const [failed, setFailed] = React.useState<string | null>(null);
  return (
    <div className="flex items-center gap-4">
      <div ref={thumbRef} className="h-[84px] w-[84px] shrink-0">
        <Squircle radius={24} strokeColor="rgb(255 255 255 / 0.14)" className="h-full w-full overflow-hidden bg-ink-700">
          {track.artwork && failed !== track.artwork ? (
            <img src={track.artwork} alt="" crossOrigin="anonymous" draggable={false} onError={() => setFailed(track.artwork)} className="absolute inset-0 h-full w-full object-cover" />
          ) : null}
        </Squircle>
      </div>
      <div className="min-w-0 flex-1">
        <p className="vx-dither-title truncate">{track.title}</p>
        <p className="mt-1 truncate text-[14px] text-ink-300">{track.artist}</p>
      </div>
    </div>
  );
}

const PARALLAX_PX = 6;

export function DitherMusicPlayer({
  track, engine, color, playColor, grain = 2.5, cover = true, reducedMotion = false, canPrev = true, canNext = true, header, start, end, labels, className,
}: DitherMusicPlayerProps) {
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const layerRef = React.useRef<HTMLDivElement | null>(null);
  const thumbRef = React.useRef<HTMLDivElement | null>(null);
  const playRef = React.useRef<HTMLButtonElement | null>(null);
  const raf = useRafLoop(cardRef);
  const { onMoved } = engine;
  React.useEffect(() => onMoved?.(() => raf.wake()), [onMoved, raf]);
  const { duration, isPlaying, isBuffering, isEnded = false } = engine;

  const [hovered, setHovered] = React.useState(false);
  const [shockwaveKey, setShockwaveKey] = React.useState(0);
  const [shown, setShown] = React.useState(0);
  const [scrub, setScrub] = React.useState<number | null>(null);
  const [centers, setCenters] = React.useState({ thumb: { x: 66, y: 66 }, play: { x: 190, y: 220 } });

  // Where the cover's dissolve spreads from, and where the ring starts when play is pressed.
  React.useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const measure = () => {
      const c = card.getBoundingClientRect();
      const mid = (el: Element | null, fallback: { x: number; y: number }) => {
        if (!el) return fallback;
        const r = el.getBoundingClientRect();
        return { x: r.left - c.left + r.width / 2, y: r.top - c.top + r.height / 2 };
      };
      setCenters({ thumb: mid(thumbRef.current, { x: c.width / 2, y: 0 }), play: mid(playRef.current, { x: c.width / 2, y: c.height / 2 }) });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(card);
    return () => ro.disconnect();
  }, []);

  React.useEffect(() => setShown(0), [track.id]);

  // A mouse over the card leans the dotted cover a few pixels away from it; the small cover breathes with the bass.
  const lean = React.useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const { getBass } = engine;
  React.useEffect(() => raf.subscribe("lean", (dt) => {
    const l = lean.current;
    const k = Math.min(1, dt * 7);
    l.x += (l.tx - l.x) * k;
    l.y += (l.ty - l.y) * k;
    if (layerRef.current) layerRef.current.style.transform = `translate3d(${l.x.toFixed(2)}px, ${l.y.toFixed(2)}px, 0)`;
    const beat = isPlaying && !reducedMotion;
    if (thumbRef.current) thumbRef.current.style.transform = beat ? `scale(${(1 + getBass() * 0.012).toFixed(4)})` : "";
    return beat || Math.abs(l.tx - l.x) + Math.abs(l.ty - l.y) > 0.05;
  }), [raf, getBass, isPlaying, reducedMotion]);
  const leanTo = (tx: number, ty: number) => {
    lean.current.tx = tx;
    lean.current.ty = ty;
    raf.wake();
  };

  const toggle = React.useCallback(() => {
    setShockwaveKey((k) => k + 1);
    engine.toggle();
  }, [engine]);
  const onScrub = React.useCallback((on: boolean, t: number | null) => setScrub(on ? t : null), []);

  const at = scrub ?? shown;
  return (
    <div
      ref={cardRef}
      className={cn("vx-dither", className)}
      onPointerEnter={() => setHovered(true)}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || reducedMotion || raf.getQuality().disablePointerDepth) return;
        const r = e.currentTarget.getBoundingClientRect();
        leanTo(-(((e.clientX - r.left) / r.width) * 2 - 1) * PARALLAX_PX, -(((e.clientY - r.top) / r.height) * 2 - 1) * PARALLAX_PX);
      }}
      onPointerLeave={() => {
        setHovered(false);
        leanTo(0, 0);
      }}
    >
      {cover && track.artwork ? (
        <div ref={layerRef} aria-hidden="true" className="vx-dither-cover">
          <DitherBackground
            artworkSrc={track.artwork}
            color={color}
            grain={grain}
            isPlaying={isPlaying}
            isHovered={hovered}
            reducedMotion={reducedMotion}
            shockwaveKey={shockwaveKey}
            getBass={getBass}
            thumbCenter={centers.thumb}
            playCenter={centers.play}
            raf={raf}
          />
        </div>
      ) : null}
      <div className="relative z-10 flex flex-col">
        {header ?? <DefaultHeader track={track} thumbRef={thumbRef} />}
        <div className="vx-dither-line">
          <ProgressDots
            color={color}
            duration={duration}
            isPlaying={isPlaying}
            isEnded={isEnded}
            reducedMotion={reducedMotion}
            getCurrentTime={engine.getCurrentTime}
            getBufferedRatio={engine.getBufferedRatio}
            sampleSpectrum={engine.sampleSpectrum}
            onSeek={engine.seek}
            onScrubStateChange={onScrub}
            onDisplayTimeTick={setShown}
            raf={raf}
          />
          {/* The slider above says both times; these are for the eyes. */}
          <div className="vx-seek-times flex justify-between" aria-hidden="true">
            <RollingTime seconds={at} still={reducedMotion || scrub !== null} />
            <span className="tabular-nums">{duration > 0 ? `−${formatDuration(Math.max(0, duration - at))}` : formatDuration(duration)}</span>
          </div>
        </div>
        <div className="vx-dither-transport">
          {start ?? <span />}
          <SkipDotButton direction="prev" disabled={!canPrev} reducedMotion={reducedMotion} onClick={engine.prev} color={color} label={labels.prev} raf={raf} />
          <PlayPauseMorph buttonRef={playRef} isPlaying={isPlaying} isBuffering={isBuffering} isError={false} color={playColor} reducedMotion={reducedMotion} onClick={toggle} label={isPlaying ? labels.pause : labels.play} raf={raf} />
          <SkipDotButton direction="next" disabled={!canNext} reducedMotion={reducedMotion} onClick={engine.next} color={color} label={labels.next} raf={raf} />
          {end ?? <span />}
        </div>
      </div>
    </div>
  );
}
