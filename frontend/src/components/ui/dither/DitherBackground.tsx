import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { parseHexRgb } from './color';
import { DITHER_FRAG_SHADER, DITHER_VERT_SHADER } from './shader';
import type { SharedRafController } from './useRafLoop';

/** "#rrggbb" as 0-1 channels; anything else is white. */
function parseHexColor(hex: string): [number, number, number] {
  return parseHexRgb(hex).map((v) => v / 255) as [number, number, number];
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

export interface DitherBackgroundProps {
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

function compileShader(gl: WebGLRenderingContext | WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  console.warn('[dotted player] shader:', gl.getShaderInfoLog(shader));
  gl.deleteShader(shader);
  return null;
}

function createPlaceholderTexture(gl: WebGLRenderingContext | WebGL2RenderingContext): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  return tex;
}

export const DitherBackground = memo(function DitherBackground({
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glStateRef = useRef<GlState | null>(null);
  const [glDisabled, setGlDisabled] = useState(false);
  /** Bumped when the browser hands a lost context back: the cover is uploaded again. */
  const [glEpoch, setGlEpoch] = useState(0);

  const sizeRef = useRef({ cssW: 0, cssH: 0 });
  const hasOldRef = useRef(false);
  const hasNewRef = useRef(false);
  const aspectOldRef = useRef(1);
  const aspectNewRef = useRef(1);
  const dissolveRef = useRef(1);
  const dissolveActiveRef = useRef(false);

  const hoverBiasRef = useRef(0);
  const bassBiasRef = useRef(0);
  const lastBassStepAtRef = useRef(0);
  const targetBassBiasRef = useRef(0);

  const shockProgressRef = useRef(0);
  const shockActiveRef = useRef(false);
  const lastShockKeyRef = useRef(shockwaveKey);

  const propsRef = useRef({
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

  const drawFrame = useCallback(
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
    [raf],
  );

  const initGl = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const opts: WebGLContextAttributes = {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'low-power',
    };
    const gl = canvas.getContext('webgl2', opts) ?? canvas.getContext('webgl', opts);
    if (!gl) {
      console.warn('[dotted player] WebGL unavailable; falling back to plain thumbnail.');
      setGlDisabled(true);
      return false;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, DITHER_VERT_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, DITHER_FRAG_SHADER);
    if (!vs || !fs) {
      setGlDisabled(true);
      return false;
    }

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
      console.warn('[dotted player] WebGL program link failed:', gl.getProgramInfoLog(program));
      setGlDisabled(true);
      return false;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    const loc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const texOld = createPlaceholderTexture(gl);
    const texNew = createPlaceholderTexture(gl);

    const uniformNames = [
      'u_resolution',
      'u_cell',
      'u_color',
      'u_bias',
      'u_dissolve',
      'u_hasOld',
      'u_hasNew',
      'u_aspectOld',
      'u_aspectNew',
      'u_thumbCenter',
      'u_shockProgress',
      'u_shockActive',
      'u_shockOrigin',
      'u_shockWidth',
      'u_shockMaxRadius',
      'u_texOld',
      'u_texNew',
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
  useLayoutEffect(() => {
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
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(canvas);

    const onLost = (e: Event) => {
      e.preventDefault();
      glStateRef.current = null;
    };
    const onRestored = () => {
      hasOldRef.current = false;
      hasNewRef.current = false;
      if (initGl()) {
        drawFrame(0, performance.now());
        setGlEpoch((n) => n + 1);
      }
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    return () => {
      ro?.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      const st = glStateRef.current;
      if (st) {
        if (st.texOld) st.gl.deleteTexture(st.texOld);
        if (st.texNew) st.gl.deleteTexture(st.texNew);
        if (st.buffer) st.gl.deleteBuffer(st.buffer);
        st.gl.deleteProgram(st.program);
      }
      glStateRef.current = null;
      hasOldRef.current = false;
      hasNewRef.current = false;
    };
  }, [drawFrame, initGl]);

  // Decode & upload artwork with img.decode(), then draw immediately & run radial dissolve.
  useEffect(() => {
    if (!artworkSrc || glDisabled) return;
    let cancelled = false;

    const loadArtwork = async () => {
      try {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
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
        if (typeof createImageBitmap === 'function') {
          try {
            bitmap = await createImageBitmap(img, {
              resizeWidth: targetW,
              resizeHeight: targetH,
              resizeQuality: 'medium',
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
            console.warn('[dotted player] Artwork texture tainted (CORS); falling back.');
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
        console.warn('[dotted player] Failed to decode artwork for dither background.');
      }
    };

    void loadArtwork();
    return () => {
      cancelled = true;
    };
  }, [artworkSrc, drawFrame, glDisabled, glEpoch, raf]);

  // Redraw one static frame on theme/color/grain changes even when paused.
  useEffect(() => {
    drawFrame(0, performance.now());
    raf.wake();
  }, [isPlaying, isHovered, color, grain, drawFrame, raf]);

  useEffect(() => {
    if (shockwaveKey === lastShockKeyRef.current) return;
    lastShockKeyRef.current = shockwaveKey;
    if (propsRef.current.reducedMotion) return;
    shockProgressRef.current = 0;
    shockActiveRef.current = true;
    raf.wake();
  }, [shockwaveKey, raf]);

  useEffect(() => {
    return raf.subscribe('dither-bg', drawFrame);
  }, [drawFrame, raf]);

  if (glDisabled) {
    return null;
  }

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
});
