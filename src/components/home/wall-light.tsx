"use client";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * The hero's brick wall, lit live. The wall is a rendered tile (colour + normal map,
 * scripts/blender/brick.py); a small shader lights it with the two tubes of the neon sign and with
 * a warm lamp that follows the pointer (on a phone it drifts on its own and sinks as the page
 * scrolls). The normals make every brick catch the light on the side that faces it, which is what
 * makes the wall read as a real surface and not as a picture of one.
 *
 * Progressive: the section already carries the same wall as a CSS background, so without WebGL,
 * with "reduce motion" or with data saving on, nothing is missing — the canvas simply never fades in.
 */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `
precision mediump float;
uniform sampler2D uColor, uNormal;
uniform vec2 uRes;      // canvas size in device px
uniform float uDpr;
uniform vec2 uTile;     // size of one wall tile in css px
uniform vec3 uSign;     // neon sign: centre x, y (css px from the top-left) and its width
uniform vec4 uLamp;     // lamp: x, y, strength, reach in css px
uniform vec2 uNeon;     // brightness of the red tube and of the blue tube, 0..1
uniform float uShade;   // 0 at the top of the page, 1 once the hero has scrolled away

vec3 lit(vec3 n, vec2 px, vec3 pos, vec3 colour, float reach) {
  vec3 d = vec3(pos.x - px.x, px.y - pos.y, pos.z);   // image y runs down, the normal map's y runs up
  float dist = length(d);
  float fall = 1. / (1. + pow(dist / reach, 2.2) * 3.2);
  return colour * fall * (max(dot(n, d / dist), 0.) + 0.07);
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 uv = px / uTile;
  vec3 base = texture2D(uColor, uv).rgb;
  vec3 n = normalize(texture2D(uNormal, uv).rgb * 2. - 1.);

  float w = uSign.z;
  vec3 light = vec3(0.2, 0.16, 0.155);                                             // the room at night
  // the tubes stand off the wall, so they wash it softly instead of burning a spot into it
  light += lit(n, px, vec3(uSign.x, uSign.y + w * 0.06, w * 0.5), vec3(0.62, 0.09, 0.12), w * 1.15) * uNeon.x;
  light += lit(n, px, vec3(uSign.x + w * 0.12, uSign.y - w * 0.16, w * 0.4), vec3(0.08, 0.26, 0.5), w * 0.8) * uNeon.y;
  light += lit(n, px, vec3(uLamp.xy, uLamp.w * 0.5), vec3(1., 0.74, 0.5), uLamp.w) * uLamp.z;

  vec3 col = base * light * 1.5;
  col = mix(col, col * 0.35, uShade);
  gl_FragColor = vec4(col, 1.);
}`;

/** the CSS keyframes of the sign (globals.css `neon-on`), so the wall flickers with the tubes */
const ON: [number, number][] = [[0, 0.08], [0.12, 0.08], [0.14, 0.9], [0.16, 0.08], [0.3, 0.08], [0.32, 0.9], [0.34, 0.08], [0.46, 0.9], [0.5, 0.25], [0.58, 1], [1, 1]];
function neonOn(t: number, delay: number, duration: number): number {
  const k = (t - delay) / duration;
  if (k <= 0) return 0.08;
  if (k >= 1) return 1;
  for (let i = 1; i < ON.length; i++) {
    if (k <= ON[i][0]) {
      const [a, va] = ON[i - 1];
      const [b, vb] = ON[i];
      return va + ((vb - va) * (k - a)) / (b - a || 1);
    }
  }
  return 1;
}
/** `neon-hum`: once every nine seconds the red tube dips for a moment */
const hum = (t: number) => {
  if (t < 3.4) return 1;
  const k = ((t - 3.4) % 9) / 9;
  return k > 0.91 && k < 0.94 ? 0.55 + Math.abs(k - 0.925) * 30 : 1;
};

function texture(gl: WebGLRenderingContext, unit: number, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      resolve();
    };
    img.onerror = () => reject(new Error(`could not load ${src}`));
    img.src = src;
  });
}

export function WallLight({ sign, className = "" }: { /** the neon logo: the lights sit where it hangs */ sign: RefObject<SVGSVGElement | null>; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    const host = el?.parentElement;
    if (!el || !host) return;
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver) return;
    const gl = el.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return;

    const shader = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const loc = { res: u("uRes"), dpr: u("uDpr"), tile: u("uTile"), sign: u("uSign"), lamp: u("uLamp"), neon: u("uNeon"), shade: u("uShade") };
    gl.uniform1i(u("uColor"), 0);
    gl.uniform1i(u("uNormal"), 1);

    let alive = true;
    let raf = 0;
    let visible = true;
    let dpr = 1;
    let size = { w: 0, h: 0 };
    let tile = 480;
    const born = performance.now();
    const pointer = { x: 0, y: 0, at: -1e9 };
    const lamp = { x: 0, y: 0 };

    const fit = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      size = { w: host.clientWidth, h: host.clientHeight };
      el.width = Math.round(size.w * dpr);
      el.height = Math.round(size.h * dpr);
      gl.viewport(0, 0, el.width, el.height);
      // one tile is as wide as the CSS wall of the other sections (--wall-size)
      tile = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--wall-size")) * parseFloat(getComputedStyle(document.documentElement).fontSize) || 480;
      if (!lamp.x) Object.assign(lamp, { x: size.w * 0.7, y: size.h * 0.6 });
    };

    const frame = (now: number) => {
      raf = 0;
      if (!alive) return;
      const t = (now - born) / 1000;
      const box = host.getBoundingClientRect();
      const logo = sign.current?.getBoundingClientRect();
      const sx = logo ? logo.left - box.left + logo.width / 2 : size.w / 2;
      const sy = logo ? logo.top - box.top + logo.height / 2 : size.h * 0.16;
      const sw = logo ? logo.width : Math.min(size.w * 0.64, 300);
      const scrolled = Math.min(Math.max(-box.top / Math.max(size.h, 1), 0), 1);

      // the lamp: under the pointer while it moves, otherwise on a slow loop that sinks with the scroll
      const idle = now - pointer.at > 2600;
      const tx = idle ? size.w * (0.5 + 0.34 * Math.sin(t * 0.33 + 1.2)) : pointer.x;
      const ty = idle ? size.h * (0.58 + 0.14 * Math.sin(t * 0.21) + scrolled * 0.5) : pointer.y;
      const ease = reduce ? 1 : idle ? 0.03 : 0.14;
      lamp.x += (tx - lamp.x) * ease;
      lamp.y += (ty - lamp.y) * ease;

      const lit = reduce ? 1 : 0;
      gl.uniform2f(loc.res, el.width, el.height);
      gl.uniform1f(loc.dpr, dpr);
      gl.uniform2f(loc.tile, tile, (tile * 1050) / 1040);
      gl.uniform3f(loc.sign, sx, sy, sw);
      // on a phone the lamp is smaller and dimmer: it should cross the wall, not flood it
      gl.uniform4f(loc.lamp, lamp.x, lamp.y, size.w < 640 ? 0.45 : 0.6, Math.min(Math.max(size.w * 0.42, 150), 330));
      gl.uniform2f(loc.neon, lit || neonOn(t, 0.5, 2.6) * hum(t), lit || neonOn(t, 0.1, 1.9));
      gl.uniform1f(loc.shade, scrolled);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (visible && !reduce && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf && alive) raf = requestAnimationFrame(frame);
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return; // a finger on the glass is scrolling, not pointing
      const box = host.getBoundingClientRect();
      Object.assign(pointer, { x: e.clientX - box.left, y: e.clientY - box.top, at: performance.now() });
    };
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) kick();
    });
    const resized = new ResizeObserver(() => {
      fit();
      kick();
    });

    Promise.all([texture(gl, 0, "/media/brick/red-1024.webp"), texture(gl, 1, "/media/brick/normal-1024.webp")])
      .then(() => {
        if (!alive) return;
        fit();
        seen.observe(host);
        resized.observe(host);
        host.addEventListener("pointermove", move);
        document.addEventListener("visibilitychange", kick);
        kick();
        setReady(true);
      })
      .catch(() => {});

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      seen.disconnect();
      resized.disconnect();
      host.removeEventListener("pointermove", move);
      document.removeEventListener("visibilitychange", kick);
      // the context is not dropped here: it belongs to the canvas, and this effect can run again on the
      // same canvas (React re-runs effects in development), which would then find it dead
      gl.deleteProgram(program);
    };
  }, [reduce, sign]);

  return <canvas ref={canvas} aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-[1200ms] ${ready ? "opacity-100" : "opacity-0"} ${className}`} />;
}
