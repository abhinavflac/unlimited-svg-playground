"use client";

import { useEffect, useRef, useState } from "react";

/* Exact port of folio-v2's PixelReveal shader and motion curves (word rise from
   -6 deg with a 0.25 ghost layer + 5px diagonal pixel-block wave flashing the
   lime edge colour before settling), implemented directly on WebGL1 with zero
   extra runtime dependencies. */

const VERTEX_SHADER = `
attribute vec2 a_pos;
attribute vec2 a_uv;
uniform vec2 u_canvasSize;
uniform vec2 u_quadSize;
uniform vec2 u_center;
uniform float u_rotation;
varying vec2 vUv;

void main() {
  vUv = a_uv;
  vec2 local = a_pos * u_quadSize;
  float c = cos(u_rotation);
  float s = sin(u_rotation);
  vec2 rotated = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 world = rotated + u_center;
  vec2 clip = (world / (u_canvasSize * 0.5));
  gl_Position = vec4(clip, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;
uniform sampler2D uTexture;
uniform float uReveal;
uniform float uPixelSize;
uniform float uNoise;
uniform float uEdgeSoftness;
uniform vec2  uResolution;
uniform int   uDirection;
uniform int   uNoiseMode;
uniform float uWaveRand;
uniform float uColorNoise;
uniform float uColorStabilize;
uniform vec3  uEdgeColor;
uniform float uEdgeWidth;
uniform float uEdgeIntensity;
uniform float uEdgeRandomness;
uniform float uSlideClip;
uniform vec2  uGlobalOffset;
uniform vec2  uGlobalScale;
uniform int   uPerWord;
uniform float uOpacity;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(233.34, 851.73));
  p += dot(p, p + 23.45);
  return fract(p.x * p.y);
}

vec3 hash23(vec2 p) {
  return vec3(hash21(p), hash21(p + 127.33), hash21(p + 254.66)) * 2.0 - 1.0;
}

float getBlockNoise(vec2 bc, int mode, vec2 grid) {
  if (mode == 0) return hash21(bc);
  if (mode == 9) {
    float dg = (bc.x + bc.y) / max(grid.x + grid.y, 1.0);
    float sc = hash21(bc) * uWaveRand;
    return dg * (1.0 - uWaveRand) + sc;
  }
  return 0.0;
}

void main() {
  if (uReveal <= 0.001) discard;
  if (uDirection != 4 && vUv.y < uSlideClip) discard;

  vec4 sharpTex = texture2D(uTexture, vUv);
  if (sharpTex.a < 0.01) discard;

  vec2 grid = uResolution / uPixelSize;
  vec2 blockCoord = floor(vUv * uResolution / uPixelSize);
  vec2 blockUv = clamp((blockCoord * uPixelSize + uPixelSize * 0.5) / uResolution, vec2(0.0), vec2(1.0));

  float noise = getBlockNoise(blockCoord, uNoiseMode, grid);
  vec2 globalBlockUv = uGlobalOffset + blockUv * uGlobalScale;
  vec2 baseUv = (uPerWord == 1) ? blockUv : globalBlockUv;

  float base;
  if      (uDirection == 0) base = baseUv.y;
  else if (uDirection == 1) base = 1.0 - baseUv.y;
  else if (uDirection == 2) base = baseUv.x;
  else if (uDirection == 3) base = 1.0 - baseUv.x;
  else                      base = 0.0;

  float threshold;
  if (uDirection == 4) {
    threshold = noise;
  } else if (uPerWord == 2) {
    float noiseOffset = (noise - 0.5) * uNoise * 0.2;
    float jitter = (hash21(blockCoord) - 0.5) * uWaveRand * 0.15;
    threshold = base + noiseOffset + jitter;
  } else {
    threshold = mix(base, noise, uNoise);
  }
  threshold = max(threshold, uEdgeSoftness + 0.01);
  float vis = smoothstep(threshold - uEdgeSoftness, threshold, uReveal);
  if (vis < 0.01) discard;

  float freshness = 1.0 - smoothstep(threshold, threshold + uColorStabilize, uReveal);
  vec4 blockTex = texture2D(uTexture, blockUv);
  vec3 blockRgb = blockTex.a > 0.5 ? blockTex.rgb : sharpTex.rgb;
  vec3 texRgb = mix(sharpTex.rgb, blockRgb, freshness);
  vec3 noisyColor = clamp(texRgb + hash23(blockCoord) * uColorNoise * freshness, 0.0, 1.0);

  float proximity = uReveal - threshold;
  float blockJitter = hash21(blockCoord + 99.0) * uEdgeRandomness;
  float edgeBlend = 1.0 - smoothstep(0.0, uEdgeWidth + blockJitter, proximity);
  vec3 finalColor = mix(noisyColor, uEdgeColor, edgeBlend * uEdgeIntensity);

  gl_FragColor = vec4(finalColor, sharpTex.a * vis * uOpacity);
}
`;

const FX = {
  pixelSize: 5,
  edgeSoftness: 0,
  noise: 0.4,
  waveRand: 0.4,
  colorNoise: 0.15,
  colorStabilize: 0.2,
  edgeWidth: 0.32,
  edgeIntensity: 0.53,
  edgeRandomness: 0.095,
  splitDistance: 1.45,
  splitRotation: -6,
  revealDuration: 1.1,
  revealDelay: 0.15,
  revealStagger: 0.08,
  shadowOpacity: 0.25,
  shadowSplitDistance: 1.45,
  shadowSplitStagger: 0.05,
  shadowSplitDuration: 1.5,
};

function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 6; i += 1) {
    const inv = 1 - t;
    const cx = 3 * inv * inv * t * x1 + 3 * inv * t * t * x2 + t * t * t;
    const dx = 3 * inv * inv * x1 + 6 * inv * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    t = Math.max(0, Math.min(1, t - (cx - x) / dx));
  }
  const inv = 1 - t;
  return 3 * inv * inv * t * y1 + 3 * inv * t * t * y2 + t * t * t;
}

// folio-v2's CustomEase 'natureSway': M0,0 C0.08,0.494 0.14,1 1,1
const easeNatureSway = (t: number) => cubicBezier(0.08, 0.494, 0.14, 1, t);
const easeSineOut = (t: number) => Math.sin((Math.max(0, Math.min(1, t)) * Math.PI) / 2);

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ];
}

interface WordQuad {
  texture: WebGLTexture;
  px: number;
  py: number;
  physW: number;
  physH: number;
  globalOffset: [number, number];
  globalScale: [number, number];
  ghost: boolean;
  index: number;
}

export interface PixelRevealProps {
  text: string;
  fontFamily?: string;
  fontWeight?: string;
  lineHeight?: number;
  letterSpacingEm?: number;
  getFontSize: (containerWidth: number) => number;
  immediate?: boolean;
  singleLine?: boolean;
  className?: string;
}

export function PixelReveal({
  text,
  fontFamily = "'GT Standard Trial', 'Lay Grotesk', sans-serif",
  fontWeight = "400",
  lineHeight = 0.92,
  letterSpacingEm = -0.04,
  getFontSize,
  immediate = false,
  singleLine = false,
  className = "",
}: PixelRevealProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);
  const [fallbackSize, setFallbackSize] = useState<number | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const sync = () =>
      setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const host = hostRef.current;
    if (!wrap || !host) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setFallback(true);
      return;
    }

    const color = theme === "light" ? "#121212" : "#f5f5f6";
    const edgeColor = theme === "light" ? "#7fa000" : "#c9fd34";

    let raf = 0;
    let dead = false;
    let resizeTimer = 0;
    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let posBuf: WebGLBuffer | null = null;
    let uvBuf: WebGLBuffer | null = null;
    let canvasEl: HTMLCanvasElement | null = null;
    let quads: WordQuad[] = [];
    let io: IntersectionObserver | null = null;

    const teardown = () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
      io = null;
      if (gl) {
        quads.forEach((q) => gl!.deleteTexture(q.texture));
        if (posBuf) gl.deleteBuffer(posBuf);
        if (uvBuf) gl.deleteBuffer(uvBuf);
        if (program) gl.deleteProgram(program);
      }
      quads = [];
      posBuf = null;
      uvBuf = null;
      program = null;
      gl = null;
      if (canvasEl) {
        canvasEl.remove();
        canvasEl = null;
      }
    };

    const build = () => {
      teardown();
      if (dead) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const containerW = Math.max(240, wrap.clientWidth || window.innerWidth * 0.8);
      const requestedSize = getFontSize(containerW);

      const measureCtx = document.createElement("canvas").getContext("2d");
      if (!measureCtx) {
        setFallback(true);
        return;
      }

      const words = text.split(" ").filter(Boolean);
      if (words.length === 0) return;

      const applyMeasureFont = (px: number) => {
        measureCtx.font = `${fontWeight} ${px}px ${fontFamily}`;
        if ("letterSpacing" in measureCtx) {
          (measureCtx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
            `${letterSpacingEm * px}px`;
        }
      };

      let size = requestedSize;

      if (singleLine) {
        // Shrink only as far as needed so the whole string stays on one line.
        const maxLineW = containerW * 0.995;
        for (let i = 0; i < 4; i += 1) {
          applyMeasureFont(size);
          const spaceW = measureCtx.measureText(" ").width;
          let total = 0;
          for (let w = 0; w < words.length; w += 1) {
            total += measureCtx.measureText(words[w]).width;
            if (w < words.length - 1) total += spaceW;
          }
          if (total <= maxLineW) break;
          size = Math.max(12, size * (maxLineW / total));
        }
      }

      applyMeasureFont(size);

      const spacingPx = letterSpacingEm * size;
      const lineH = size * lineHeight;
      const space = measureCtx.measureText(" ").width;
      const laidOut: Array<{ word: string; x: number; y: number; textW: number; textH: number }> = [];
      let x = 0;
      let y = 0;

      for (const word of words) {
        const tw = measureCtx.measureText(word).width;
        if (!singleLine && x + tw > containerW && x > 0) {
          x = 0;
          y += lineH;
        }
        laidOut.push({ word, x, y, textW: tw, textH: lineH });
        x += tw + space;
      }

      const padX = 6;
      const padBottom = Math.ceil(size * 0.24);
      const cssW = Math.ceil(Math.max(...laidOut.map((o) => o.x + o.textW)) + padX * 2);
      const cssH = Math.ceil(y + lineH + padBottom);
      const pw = Math.round(cssW * dpr);
      const ph = Math.round(cssH * dpr);

      canvasEl = document.createElement("canvas");
      canvasEl.width = pw;
      canvasEl.height = ph;
      canvasEl.style.width = `${cssW}px`;
      canvasEl.style.height = `${cssH}px`;
      canvasEl.style.marginLeft = `-${padX}px`;
      canvasEl.style.display = "block";
      canvasEl.style.maxWidth = `calc(100% + ${padX}px)`;

      gl = canvasEl.getContext("webgl", {
        alpha: true,
        antialias: false,
        premultipliedAlpha: false,
      });

      if (!gl) {
        canvasEl = null;
        setFallback(true);
        return;
      }

      const compile = (type: number, src: string) => {
        const shader = gl!.createShader(type);
        if (!shader) return null;
        gl!.shaderSource(shader, src);
        gl!.compileShader(shader);
        if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
          gl!.deleteShader(shader);
          return null;
        }
        return shader;
      };

      const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (!vs || !fs) {
        setFallback(true);
        return;
      }

      program = gl.createProgram();
      if (!program) {
        setFallback(true);
        return;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        setFallback(true);
        return;
      }

      gl.useProgram(program);
      gl.viewport(0, 0, pw, ph);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5]),
        gl.STATIC_DRAW
      );
      const aPos = gl.getAttribLocation(program, "a_pos");
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
        gl.STATIC_DRAW
      );
      const aUv = gl.getAttribLocation(program, "a_uv");
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

      const u = (name: string) => gl!.getUniformLocation(program!, name);
      const loc = {
        canvasSize: u("u_canvasSize"),
        quadSize: u("u_quadSize"),
        center: u("u_center"),
        rotation: u("u_rotation"),
        texture: u("uTexture"),
        reveal: u("uReveal"),
        pixelSize: u("uPixelSize"),
        noise: u("uNoise"),
        edgeSoftness: u("uEdgeSoftness"),
        resolution: u("uResolution"),
        direction: u("uDirection"),
        noiseMode: u("uNoiseMode"),
        waveRand: u("uWaveRand"),
        colorNoise: u("uColorNoise"),
        colorStabilize: u("uColorStabilize"),
        edgeColor: u("uEdgeColor"),
        edgeWidth: u("uEdgeWidth"),
        edgeIntensity: u("uEdgeIntensity"),
        edgeRandomness: u("uEdgeRandomness"),
        slideClip: u("uSlideClip"),
        globalOffset: u("uGlobalOffset"),
        globalScale: u("uGlobalScale"),
        perWord: u("uPerWord"),
        opacity: u("uOpacity"),
      };

      const makeWordTexture = (word: string, fill: string) => {
        const c = document.createElement("canvas");
        const ctx = c.getContext("2d")!;
        ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
        if ("letterSpacing" in ctx) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
            `${spacingPx}px`;
        }
        const tw = ctx.measureText(word).width;
        const wCss = Math.ceil(tw + 8);
        const hCss = Math.ceil(lineH + padBottom + 8);
        c.width = Math.round(wCss * dpr);
        c.height = Math.round(hCss * dpr);
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, wCss, hCss);
        ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
        if ("letterSpacing" in ctx) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
            `${spacingPx}px`;
        }
        ctx.textBaseline = "top";
        ctx.fillStyle = fill;
        ctx.fillText(word, 4, 4 + Math.max(0, (lineH - size) * 0.35));

        const tex = gl!.createTexture()!;
        gl!.bindTexture(gl!.TEXTURE_2D, tex);
        gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, 1);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.NEAREST);
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, c);
        return { tex, physW: c.width, physH: c.height };
      };

      const created: WordQuad[] = [];
      for (const ghost of [true, false]) {
        laidOut.forEach((item, index) => {
          const { tex, physW, physH } = makeWordTexture(item.word, color);
          const px = (item.x + padX + item.textW / 2) * dpr - pw / 2;
          const py = ph / 2 - (item.y + (lineH + padBottom) / 2) * dpr;
          created.push({
            texture: tex,
            px,
            py,
            physW,
            physH,
            globalOffset: [(px - physW / 2 + pw / 2) / pw, (py - physH / 2 + ph / 2) / ph],
            globalScale: [physW / pw, physH / ph],
            ghost,
            index,
          });
        });
      }
      quads = created;
      host.appendChild(canvasEl);
      setFallback(false);

      // Draw one fully-revealed frame off-screen and read it back: if the GPU
      // produced no pixels, bail out to real DOM text instead of showing a
      // blank canvas where a headline should be.
      const paintsPixels = () => {
        if (!gl || !program) return false;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(loc.canvasSize, pw, ph);
        gl.uniform1i(loc.texture, 0);
        gl.uniform1f(loc.pixelSize, FX.pixelSize);
        gl.uniform1i(loc.direction, 0);
        gl.uniform1f(loc.edgeSoftness, FX.edgeSoftness);

        for (const q of quads) {
          if (q.ghost) continue;
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, q.texture);
          gl.uniform2f(loc.quadSize, q.physW, q.physH);
          gl.uniform2f(loc.center, q.px, q.py);
          gl.uniform1f(loc.rotation, 0);
          gl.uniform1f(loc.reveal, 1.15);
          gl.uniform1f(loc.noise, 0);
          gl.uniform1i(loc.noiseMode, 0);
          gl.uniform1f(loc.waveRand, 0);
          gl.uniform2f(loc.resolution, q.physW, q.physH);
          gl.uniform1f(loc.colorNoise, 0);
          gl.uniform1f(loc.colorStabilize, 1.5);
          gl.uniform3f(loc.edgeColor, 0, 0, 0);
          gl.uniform1f(loc.edgeWidth, 0);
          gl.uniform1f(loc.edgeIntensity, 0);
          gl.uniform1f(loc.edgeRandomness, 0);
          gl.uniform1f(loc.slideClip, 0);
          gl.uniform2f(loc.globalOffset, q.globalOffset[0], q.globalOffset[1]);
          gl.uniform2f(loc.globalScale, q.globalScale[0], q.globalScale[1]);
          gl.uniform1i(loc.perWord, 1);
          gl.uniform1f(loc.opacity, 1);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        const pixels = new Uint8Array(pw * ph * 4);
        gl.readPixels(0, 0, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        gl.clear(gl.COLOR_BUFFER_BIT);

        let lit = 0;
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] > 8) {
            lit += 1;
            if (lit > 12) return true;
          }
        }
        return false;
      };

      if (!paintsPixels()) {
        setFallbackSize(size);
        setFallback(true);
        teardown();
        return;
      }

      const fillVec = hexToRgb(color);
      const edgeVec = hexToRgb(edgeColor);
      const rotRad = (FX.splitRotation * Math.PI) / 180;
      const totalAnimSeconds =
        Math.max(
          (laidOut.length - 1) * FX.shadowSplitStagger + FX.shadowSplitDuration,
          FX.revealDelay + (laidOut.length - 1) * FX.revealStagger + FX.revealDuration
        ) + 0.15;

      let startMs: number | null = null;

      const drawFrame = (nowMs: number) => {
        if (!gl || !program) return;
        const elapsed = startMs === null ? 0 : (nowMs - startMs) / 1000;

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(loc.canvasSize, pw, ph);
        gl.uniform1i(loc.texture, 0);
        gl.uniform1f(loc.pixelSize, FX.pixelSize);
        gl.uniform1i(loc.direction, 0);
        gl.uniform1f(loc.edgeSoftness, FX.edgeSoftness);

        for (const q of quads) {
          const slideDelay = q.index * FX.shadowSplitStagger;
          const slideT = Math.max(0, Math.min(1, (elapsed - slideDelay) / FX.shadowSplitDuration));
          const slideNorm = startMs === null ? 1 : 1 - easeNatureSway(slideT);

          let reveal = 1.15;
          if (!q.ghost) {
            const revDelay = FX.revealDelay + q.index * FX.revealStagger;
            const revT = Math.max(0, Math.min(1, (elapsed - revDelay) / FX.revealDuration));
            reveal = startMs === null ? 0 : 1.15 * easeSineOut(revT);
          }

          const dist = q.ghost ? FX.shadowSplitDistance : FX.splitDistance;
          const yPos = q.py - slideNorm * q.physH * dist;

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, q.texture);

          gl.uniform2f(loc.quadSize, q.physW, q.physH);
          gl.uniform2f(loc.center, q.px, yPos);
          gl.uniform1f(loc.rotation, slideNorm * rotRad);
          gl.uniform1f(loc.reveal, reveal);
          gl.uniform1f(loc.noise, q.ghost ? 0 : FX.noise);
          gl.uniform1i(loc.noiseMode, q.ghost ? 0 : 9);
          gl.uniform1f(loc.waveRand, q.ghost ? 0 : FX.waveRand);
          gl.uniform2f(loc.resolution, q.physW, q.physH);
          gl.uniform1f(loc.colorNoise, q.ghost ? 0 : FX.colorNoise);
          gl.uniform1f(loc.colorStabilize, q.ghost ? 0.8 : FX.colorStabilize);
          const ec = q.ghost ? fillVec : edgeVec;
          gl.uniform3f(loc.edgeColor, ec[0], ec[1], ec[2]);
          gl.uniform1f(loc.edgeWidth, q.ghost ? 0 : FX.edgeWidth);
          gl.uniform1f(loc.edgeIntensity, q.ghost ? 0 : FX.edgeIntensity);
          gl.uniform1f(loc.edgeRandomness, q.ghost ? 0 : FX.edgeRandomness);
          gl.uniform1f(loc.slideClip, slideNorm * dist);
          gl.uniform2f(loc.globalOffset, q.globalOffset[0], q.globalOffset[1]);
          gl.uniform2f(loc.globalScale, q.globalScale[0], q.globalScale[1]);
          gl.uniform1i(loc.perWord, q.ghost ? 0 : 1);
          gl.uniform1f(loc.opacity, q.ghost ? FX.shadowOpacity : 1.0);

          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        if (startMs === null || elapsed < totalAnimSeconds) {
          raf = requestAnimationFrame(drawFrame);
        }
      };

      const startPlayback = () => {
        if (startMs !== null) return;
        startMs = performance.now();
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(drawFrame);
      };

      if (immediate) {
        startPlayback();
      } else {
        drawFrame(performance.now());
        io = new IntersectionObserver(
          ([entry]) => {
            if (entry?.isIntersecting) {
              startPlayback();
              io?.disconnect();
            }
          },
          { rootMargin: "0px 0px -12% 0px", threshold: 0 }
        );
        io.observe(wrap);
      }
    };

    const boot = () => {
      if (dead) return;
      const spec = `${fontWeight} 64px ${fontFamily}`;
      (document.fonts ? document.fonts.load(spec).catch(() => undefined) : Promise.resolve()).then(
        () => {
          if (!dead) requestAnimationFrame(build);
        }
      );
    };

    boot();

    let lastW = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth !== lastW) {
        lastW = window.innerWidth;
        clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(build, 180);
      }
    };
    window.addEventListener("resize", onResize);

    return () => {
      dead = true;
      clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      teardown();
    };
  }, [text, fontFamily, fontWeight, lineHeight, letterSpacingEm, getFontSize, immediate, singleLine, theme]);

  if (fallback) {
    return (
      <span
        className={className}
        style={{
          display: singleLine ? "block" : "inline",
          fontFamily,
          fontWeight,
          lineHeight: 1.06,
          letterSpacing: `${letterSpacingEm}em`,
          fontSize: fallbackSize ? `${fallbackSize}px` : undefined,
          whiteSpace: singleLine ? "nowrap" : "normal",
          color: "inherit",
        }}
      >
        {text}
      </span>
    );
  }

  return (
    <div ref={wrapRef} className={`w-full ${className}`} aria-hidden="true">
      <div ref={hostRef} style={{ lineHeight: 0 }} />
    </div>
  );
}
