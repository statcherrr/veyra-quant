"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";

// Tuning knobs. Raise CELL or FRAME_MS if it feels heavy.
const CELL = 20;
const FONT_PX = 14;
const FRAME_MS = 40;
const TRAIL_MS = 900;
const RIPPLE_MS = 1400;
const LEVELS = 8;
const CHARS = Array.from("01+-×÷=<>%$#/|{}[]()*~^∑∆≈λσ0123456789");

type Pt = { x: number; y: number; t: number };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function GlyphBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const base = document.createElement("canvas");
    const bctx = base.getContext("2d");
    if (!canvas || !ctx || !bctx) return;

    const dark = resolvedTheme === "dark";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ink = dark ? "225,225,218" : "40,40,36";
    const accent = dark ? "63,181,163" : "31,122,109";
    const baseAlpha = dark ? [0.05, 0.08, 0.12] : [0.045, 0.07, 0.1];
    const maxAlpha = dark ? 0.85 : 0.62;
    const font = `${FONT_PX}px ui-monospace, "DM Mono", Menlo, monospace`;

    let w = 0;
    let h = 0;
    let cols = 0;
    let rows = 0;
    let dpr = 1;
    let glyphs = new Uint8Array(0);
    let lit = new Float32Array(0);
    const trail: Pt[] = [];
    const ripples: Pt[] = [];

    const glows = [
      { fx: 0.00035, fy: 0.0004, px: 0.0, py: 1.0, r: 260, k: 0.55 },
      { fx: 0.0005, fy: 0.0003, px: 2.0, py: 0.4, r: 200, k: 0.45 },
      { fx: 0.00025, fy: 0.00045, px: 4.1, py: 2.2, r: 320, k: 0.35 },
    ];

    const setup = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      base.width = canvas.width;
      base.height = canvas.height;
      cols = Math.ceil(w / CELL);
      rows = Math.ceil(h / CELL);

      const rand = rng(1234);
      const count = cols * rows;
      glyphs = new Uint8Array(count);
      const tone = new Uint8Array(count);
      for (let i = 0; i < count; i++) {
        glyphs[i] = Math.floor(rand() * CHARS.length);
        tone[i] = Math.floor(rand() * 3);
      }
      lit = new Float32Array(count);

      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, w, h);
      bctx.font = font;
      bctx.textAlign = "center";
      bctx.textBaseline = "middle";
      for (let level = 0; level < 3; level++) {
        bctx.fillStyle = `rgba(${ink},${baseAlpha[level]})`;
        for (let i = 0; i < count; i++) {
          if (tone[i] !== level) continue;
          bctx.fillText(CHARS[glyphs[i]], ((i % cols) + 0.5) * CELL, (Math.floor(i / cols) + 0.5) * CELL);
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
    };

    const addBlob = (cx: number, cy: number, sigma: number, amp: number) => {
      const reach = sigma * 2.4;
      const c0 = Math.max(0, Math.floor((cx - reach) / CELL));
      const c1 = Math.min(cols - 1, Math.floor((cx + reach) / CELL));
      const r0 = Math.max(0, Math.floor((cy - reach) / CELL));
      const r1 = Math.min(rows - 1, Math.floor((cy + reach) / CELL));
      const inv = 1 / (2 * sigma * sigma);
      for (let r = r0; r <= r1; r++) {
        const dy = (r + 0.5) * CELL - cy;
        for (let c = c0; c <= c1; c++) {
          const dx = (c + 0.5) * CELL - cx;
          lit[r * cols + c] += amp * Math.exp(-(dx * dx + dy * dy) * inv);
        }
      }
    };

    const addRing = (cx: number, cy: number, radius: number, thick: number, amp: number) => {
      const s = thick / 2;
      const reach = radius + s * 2.4;
      const c0 = Math.max(0, Math.floor((cx - reach) / CELL));
      const c1 = Math.min(cols - 1, Math.floor((cx + reach) / CELL));
      const r0 = Math.max(0, Math.floor((cy - reach) / CELL));
      const r1 = Math.min(rows - 1, Math.floor((cy + reach) / CELL));
      const inv = 1 / (2 * s * s);
      for (let r = r0; r <= r1; r++) {
        const dy = (r + 0.5) * CELL - cy;
        for (let c = c0; c <= c1; c++) {
          const dx = (c + 0.5) * CELL - cx;
          const e = Math.sqrt(dx * dx + dy * dy) - radius;
          if (e > s * 2.4 || e < -s * 2.4) continue;
          lit[r * cols + c] += amp * Math.exp(-e * e * inv);
        }
      }
    };

    const draw = (now: number) => {
      lit.fill(0);
      for (const g of glows) {
        addBlob(
          w * (0.5 + 0.42 * Math.sin(now * g.fx + g.px)),
          h * (0.5 + 0.4 * Math.cos(now * g.fy + g.py)),
          g.r,
          g.k,
        );
      }
      while (trail.length && now - trail[0].t > TRAIL_MS) trail.shift();
      for (const p of trail) {
        const a = 1 - (now - p.t) / TRAIL_MS;
        addBlob(p.x, p.y, 48, 0.9 * a * a);
      }
      while (ripples.length && now - ripples[0].t > RIPPLE_MS) ripples.shift();
      for (const rp of ripples) {
        const age = (now - rp.t) / RIPPLE_MS;
        addRing(rp.x, rp.y, age * Math.max(w, h) * 0.55, 46, 1.1 * (1 - age));
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const buckets: number[][] = Array.from({ length: LEVELS }, () => []);
      for (let i = 0; i < lit.length; i++) {
        const v = lit[i];
        if (v < 0.06) continue;
        const twinkle = 0.82 + 0.18 * Math.sin(now * 0.004 + i * 1.7);
        const q = Math.min(LEVELS - 1, Math.floor(Math.min(1, v * twinkle) * LEVELS));
        buckets[q].push(i);
      }
      for (let q = 0; q < LEVELS; q++) {
        if (buckets[q].length === 0) continue;
        ctx.fillStyle = `rgba(${accent},${(0.12 + (maxAlpha - 0.12) * ((q + 1) / LEVELS)).toFixed(2)})`;
        for (const i of buckets[q]) {
          ctx.fillText(CHARS[glyphs[i]], ((i % cols) + 0.5) * CELL, (Math.floor(i / cols) + 0.5) * CELL);
        }
      }
    };

    setup();

    let raf = 0;
    let last = 0;
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    let lastX = -999;
    let lastY = -999;

    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        setup();
        if (reduce) draw(4000);
      }, 150);
    };
    window.addEventListener("resize", onResize);

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (dx * dx + dy * dy < 64) return;
      lastX = e.clientX;
      lastY = e.clientY;
      trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (trail.length > 40) trail.shift();
    };
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, select, textarea")) return;
      ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (ripples.length > 4) ripples.shift();
    };

    if (reduce) {
      draw(4000);
    } else {
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        if (document.hidden || now - last < FRAME_MS) return;
        last = now;
        draw(now);
      };
      raf = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [resolvedTheme]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 50% at 12% 8%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 70%), radial-gradient(55% 45% at 92% 88%, color-mix(in srgb, #7c5cd6 12%, transparent), transparent 70%), radial-gradient(40% 35% at 70% 20%, color-mix(in srgb, #c98a1b 8%, transparent), transparent 70%)",
        }}
      />
      <canvas ref={canvasRef} className="absolute inset-0" />
    </div>
  );
}
