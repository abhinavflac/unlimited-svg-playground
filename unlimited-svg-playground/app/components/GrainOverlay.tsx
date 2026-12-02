"use client";

import { useEffect, useRef } from "react";

const VERTEX_SHADER = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  uniform float u_time;
  uniform vec2 u_resolution;
  uniform float u_dpr;

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy;
    float t = floor(u_time * 30.0);

    float logicalWidth = u_resolution.x / u_dpr;
    bool isMobile = logicalWidth < 768.0;

    float scale = isMobile ? 1.8 : 1.0;
    vec2 c1 = floor(uv / scale);

    float grain;
    if (isMobile) {
      grain = hash(c1 + t * 0.37);
    } else {
      float layer1 = hash(c1 + t * 0.37);
      float layer2 = hash(c1 * 1.5 + t * 0.41 + vec2(13.0, 37.0));
      grain = max(layer1, layer2);
    }

    float centered = grain - 0.5;
    float intensity = smoothstep(isMobile ? 0.27 : 0.22, 0.5, abs(centered));
    if (isMobile) {
      intensity *= 0.78;
    }
    vec3 color = centered > 0.0 ? vec3(1.0) : vec3(0.0);

    gl_FragColor = vec4(color, intensity);
  }
`;

export function GrainOverlay({ opacity = 0.075 }: { opacity?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef<number | null>(null);
  const lastDrawRef = useRef(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
    });
    if (!gl) return;

    const compileShader = (source: string, type: number) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };

    const vertShader = compileShader(VERTEX_SHADER, gl.VERTEX_SHADER);
    const fragShader = compileShader(FRAGMENT_SHADER, gl.FRAGMENT_SHADER);
    if (!vertShader || !fragShader) return;

    const program = gl.createProgram();
    if (!program) return;

    gl.attachShader(program, vertShader);
    gl.attachShader(program, fragShader);
    gl.linkProgram(program);
    gl.useProgram(program);

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPosition = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(program, "u_time");
    const uResolution = gl.getUniformLocation(program, "u_resolution");
    const uDpr = gl.getUniformLocation(program, "u_dpr");

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    let lastLogicalWidth = 0;

    const resize = (forceOrEvent: boolean | Event = false) => {
      const force = forceOrEvent === true;
      const isMobile = window.innerWidth < 768;
      const nextWidth = Math.round(window.innerWidth);
      if (isMobile && !force && lastLogicalWidth && Math.abs(nextWidth - lastLogicalWidth) < 8) {
        return;
      }

      lastLogicalWidth = nextWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const forceResize = () => resize(true);
    resize(true);
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", forceResize);

    const startTime = performance.now();
    const render = () => {
      const now = performance.now();
      const isMobile = window.innerWidth < 768;
      if (now - lastDrawRef.current < (isMobile ? 50 : 33)) {
        animRef.current = window.requestAnimationFrame(render);
        return;
      }

      lastDrawRef.current = now;
      const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 2);
      const elapsed = (performance.now() - startTime) / 1000;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uDpr, dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      animRef.current = window.requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animRef.current !== null) {
        window.cancelAnimationFrame(animRef.current);
      }
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", forceResize);
      gl.deleteProgram(program);
      gl.deleteShader(vertShader);
      gl.deleteShader(fragShader);
      if (posBuffer) gl.deleteBuffer(posBuffer);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100dvh",
        pointerEvents: "none",
        zIndex: 200,
        opacity,
      }}
    />
  );
}
