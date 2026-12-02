"use client";

import { useEffect, useRef } from "react";
import { createInkRenderer } from "./marketing-hero-ink-renderer";

type InkDot = [
  x: number,
  y: number,
  gridIndex: number,
  xWeight: number,
  yWeight: number,
  grain: number,
  size: number,
];

// Cells outside the flow field are stationary and carry no ink.
function cell(field: Float32Array, index: number) {
  return field[index] ?? 0;
}

const COLOR_STEPS = 13;
const OPACITY_STEPS = 8;
// Bound compositing cost on tall heroes and high-density displays.
const MAX_CANVAS_PIXELS = 1_400_000;
const MAX_DRAWN_GRAINS = 2_800;
const MAX_POINTER_SAMPLES = 12;
const RIPPLE_DURATION_MS = 850;
const INTRO_SWEEP_DURATION_MS = 680;

function colorRamp(stops: readonly (readonly [number, number, number])[]) {
  return Array.from({ length: COLOR_STEPS }, (_, index) => {
    const position = (index * (stops.length - 1)) / (COLOR_STEPS - 1);
    const start = Math.min(stops.length - 2, Math.floor(position));
    const fraction = position - start;
    const rgb = stops[start]?.map((channel, i) =>
      Math.round(
        channel + ((stops[start + 1]?.[i] ?? channel) - channel) * fraction,
      ),
    );
    return `rgb(${rgb?.join(" ")})`;
  });
}

const inkPalettes = {
  dark: colorRamp([
    [174, 155, 255],
    [113, 194, 255],
    [100, 243, 195],
  ]),
  light: colorRamp([
    [99, 68, 193],
    [39, 111, 180],
    [5, 125, 98],
  ]),
};

type PointerSample = { x: number; y: number; now: number };
type InkBrush = PointerSample & { dx: number; dy: number };

// The ink is advected as a shared density field. The dots sample its density and edges.
function mountInk(
  canvas: HTMLCanvasElement,
  hero: HTMLElement,
  gpu: ReturnType<typeof createInkRenderer>,
  introPlayed: { current: boolean },
) {
  const ctx = gpu ? null : canvas.getContext("2d");
  if (!gpu && !ctx) return;
  const motion = window.matchMedia(
    "(prefers-reduced-motion: reduce), (forced-colors: active)",
  );
  const transparency = window.matchMedia(
    "(prefers-reduced-transparency: reduce)",
  );
  const fadeDelay = 2900;
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;
  let visible = true;
  let markTilt: Animation | undefined;
  let previous: InkBrush | null = null;
  const pointerSamples: PointerSample[] = [];
  const batches = Array.from(
    { length: COLOR_STEPS * OPACITY_STEPS },
    () => [] as InkDot[],
  );
  let columns = 0;
  let rows = 0;
  let stride = 0;
  let step = 0;
  let u: Float32Array;
  let v: Float32Array;
  let sourceU: Float32Array;
  let sourceV: Float32Array;
  let pressure: Float32Array;
  let nextPressure: Float32Array;
  let divergence: Float32Array;
  let curl: Float32Array;
  let dyeA: Float32Array;
  let dyeB: Float32Array;
  let oldA: Float32Array;
  let oldB: Float32Array;
  let edge: Float32Array;
  let cellPeak: Float32Array;
  let grain: InkDot[] = [];
  let rings: { x: number; y: number; start: number }[] = [];
  let introSweep: {
    from: number;
    to: number;
    y: number;
    start: number;
  } | null = null;
  let travel = 0;
  let lastInk = Number.NEGATIVE_INFINITY;
  function canAnimate() {
    return (
      visible && !document.hidden && !motion.matches && !transparency.matches
    );
  }
  function measure() {
    width = hero.clientWidth;
    height = hero.clientHeight;
    const scale = Math.min(
      1.5,
      window.devicePixelRatio,
      Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, width * height)),
    );
    canvas.width = Math.floor(width * scale);
    canvas.height = Math.floor(height * scale);
    ctx?.setTransform(scale, 0, 0, scale, 0, 0);
    step = Math.max(9, width / 80, height / 100);
    columns = Math.ceil(width / step);
    rows = Math.ceil(height / step);
    stride = columns + 2;
    const field = () => new Float32Array(stride * (rows + 2));
    u = field();
    v = field();
    sourceU = field();
    sourceV = field();
    pressure = field();
    nextPressure = field();
    divergence = field();
    curl = field();
    dyeA = field();
    dyeB = field();
    oldA = field();
    oldB = field();
    edge = field();
    cellPeak = field();
    grain = [];
    const spacing = Math.max(
      2,
      width / 330,
      Math.sqrt((width * height) / 92000),
    );
    for (let y = 0; y < height; y += spacing)
      for (let x = 0; x < width; x += spacing) {
        if (Math.random() < 0.17) continue;
        const px = x + Math.random() * spacing;
        const py = y + Math.random() * spacing;
        const gx = Math.min(columns + 0.5, px / step + 1);
        const gy = Math.min(rows + 0.5, py / step + 1);
        const left = Math.floor(gx);
        const top = Math.floor(gy);
        grain.push([
          px,
          py,
          left + top * stride,
          gx - left,
          gy - top,
          Math.random(),
          0.85 + Math.random() * 1.28,
        ]);
      }
    if (gpu) {
      gpu.resize(
        width,
        height,
        scale,
        stride,
        rows + 2,
        step,
        grain.map(([x, y, , , , noise, size]) => [x, y, noise, size]),
      );
    }
    // Use a stable random order so a saturated frame drops grain evenly
    // across the wake instead of clipping the bottom of the canvas.
    for (let i = gpu ? 0 : grain.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const current = grain[i];
      const selected = grain[j];
      if (current && selected) {
        grain[i] = selected;
        grain[j] = current;
      }
    }
    rings = [];
    previous = null;
  }
  function sample(a: Float32Array, gridX: number, gridY: number) {
    const x = Math.max(0.5, Math.min(columns + 0.5, gridX));
    const y = Math.max(0.5, Math.min(rows + 0.5, gridY));
    const left = Math.floor(x);
    const top = Math.floor(y);
    return interpolate(a, left + top * stride, x - left, y - top);
  }
  function interpolate(a: Float32Array, i: number, x: number, y: number) {
    const top = cell(a, i) * (1 - x) + cell(a, i + 1) * x;
    const bottom = cell(a, i + stride) * (1 - x) + cell(a, i + stride + 1) * x;
    return top + (bottom - top) * y;
  }
  function push(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    spin: number,
  ) {
    for (
      let j = Math.max(1, Math.floor(y - radius));
      j <= Math.min(rows, Math.ceil(y + radius));
      j++
    ) {
      for (
        let k = Math.max(1, Math.floor(x - radius));
        k <= Math.min(columns, Math.ceil(x + radius));
        k++
      ) {
        const dx = k - x;
        const dy = j - y;
        const d2 = (dx * dx + dy * dy) / (radius * radius);
        if (d2 >= 1) continue;
        const i = k + j * stride;
        const w = (1 - d2) ** 2;
        u[i] = cell(u, i) + (vx - dy * spin) * w;
        v[i] = cell(v, i) + (vy + dx * spin) * w;
      }
    }
  }
  function advance(dt: number) {
    // Backtrace the velocity, then restore curl lost to interpolation.
    sourceU.set(u);
    sourceV.set(v);
    for (let j = 1; j <= rows; j++)
      for (let k = 1; k <= columns; k++) {
        const i = k + j * stride;
        const x = k - cell(sourceU, i) * dt;
        const y = j - cell(sourceV, i) * dt;
        u[i] = sample(sourceU, x, y) * 0.987;
        v[i] = sample(sourceV, x, y) * 0.987;
        curl[i] =
          0.5 *
          (cell(sourceV, i + 1) -
            cell(sourceV, i - 1) -
            cell(sourceU, i + stride) +
            cell(sourceU, i - stride));
      }
    for (let j = 1; j <= rows; j++)
      for (let k = 1; k <= columns; k++) {
        const i = k + j * stride;
        const gx = Math.abs(cell(curl, i + 1)) - Math.abs(cell(curl, i - 1));
        const gy =
          Math.abs(cell(curl, i + stride)) - Math.abs(cell(curl, i - stride));
        const magnitude = Math.hypot(gx, gy) + 0.001;
        const force = (cell(curl, i) * dt * 0.38) / magnitude;
        u[i] = cell(u, i) + gy * force;
        v[i] = cell(v, i) - gx * force;
      }
    for (let j = 1; j <= rows; j++)
      for (let k = 1; k <= columns; k++) {
        const i = k + j * stride;
        divergence[i] =
          0.5 *
          (cell(u, i + 1) -
            cell(u, i - 1) +
            cell(v, i + stride) -
            cell(v, i - stride));
      }
    // Project velocity toward a divergence-free field so the wake folds rather than inflates.
    pressure.fill(0);
    nextPressure.fill(0);
    for (let pass = 0; pass < 9; pass++) {
      for (let j = 1; j <= rows; j++)
        for (let k = 1; k <= columns; k++) {
          const i = k + j * stride;
          nextPressure[i] =
            0.25 *
            (cell(pressure, i - 1) +
              cell(pressure, i + 1) +
              cell(pressure, i - stride) +
              cell(pressure, i + stride) -
              cell(divergence, i));
        }
      [pressure, nextPressure] = [nextPressure, pressure];
    }
    for (let j = 1; j <= rows; j++)
      for (let k = 1; k <= columns; k++) {
        const i = k + j * stride;
        u[i] = Math.max(
          -120,
          Math.min(
            120,
            cell(u, i) - 0.5 * (cell(pressure, i + 1) - cell(pressure, i - 1)),
          ),
        );
        v[i] = Math.max(
          -120,
          Math.min(
            120,
            cell(v, i) -
              0.5 * (cell(pressure, i + stride) - cell(pressure, i - stride)),
          ),
        );
      }
  }
  function transport(dt: number) {
    oldA.set(dyeA);
    oldB.set(dyeB);
    const fade = Math.exp(-dt * 1.68);
    for (let j = 1; j <= rows; j++)
      for (let k = 1; k <= columns; k++) {
        const i = k + j * stride;
        const x = k - cell(u, i) * dt;
        const y = j - cell(v, i) * dt;
        dyeA[i] = sample(oldA, x, y) * fade;
        dyeB[i] = sample(oldB, x, y) * fade;
      }
  }
  function draw(now: number) {
    const darkTheme = document.documentElement.classList.contains("dark");
    if (gpu) {
      gpu.draw(dyeA, dyeB, now / 1000, darkTheme);
      return;
    }
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const palette = darkTheme ? inkPalettes.dark : inkPalettes.light;
    // Compute edge strength and an interpolation bound once per cell.
    for (let j = 1; j <= rows; j++)
      for (let k = 1; k <= columns; k++) {
        const i = k + j * stride;
        const right = i + 1;
        const bottom = i + stride;
        cellPeak[i] = Math.max(
          cell(dyeA, i) + cell(dyeB, i),
          cell(dyeA, right) + cell(dyeB, right),
          cell(dyeA, bottom) + cell(dyeB, bottom),
          cell(dyeA, bottom + 1) + cell(dyeB, bottom + 1),
        );
        edge[i] =
          Math.abs(cell(dyeA, right) - cell(dyeA, i - 1)) +
          Math.abs(cell(dyeB, bottom) - cell(dyeB, i - stride));
      }
    let drawn = 0;
    for (const dot of grain) {
      const [, , index, x, y, noise] = dot;
      const threshold = 0.08 + noise * 0.69;
      if (cell(cellPeak, index) < threshold) continue;
      const a = interpolate(dyeA, index, x, y);
      const b = interpolate(dyeB, index, x, y);
      const density = a + b;
      if (density < threshold) continue;
      const rim = interpolate(edge, index, x, y);
      const alpha =
        Math.min(0.96, density * 0.43 + rim * 0.24) * (0.48 + noise * 0.52);
      const color = Math.round((b / density) * (COLOR_STEPS - 1));
      const opacity = Math.round(alpha * OPACITY_STEPS) - 1;
      if (opacity < 0) continue;
      batches[color * OPACITY_STEPS + opacity]?.push(dot);
      if (++drawn === MAX_DRAWN_GRAINS) break;
    }
    // Draw each color and opacity once instead of submitting every grain separately.
    for (let color = 0; color < COLOR_STEPS; color++) {
      ctx.fillStyle = palette[color] ?? "";
      for (let opacity = 0; opacity < OPACITY_STEPS; opacity++) {
        const dots = batches[color * OPACITY_STEPS + opacity];
        if (!dots?.length) continue;
        ctx.globalAlpha = (opacity + 1) / OPACITY_STEPS;
        ctx.beginPath();
        for (const [x, y, , , , , size] of dots) {
          ctx.rect(x, y, size, size * 0.89);
        }
        ctx.fill();
        dots.length = 0;
      }
    }
    ctx.globalAlpha = 1;
  }
  function tint(
    x: number,
    y: number,
    radius: number,
    mix: number,
    amount: number,
    inner = 0,
  ) {
    const gx = x / step + 1;
    const gy = y / step + 1;
    const r = radius / step;
    for (
      let j = Math.max(1, Math.floor(gy - r));
      j <= Math.min(rows, Math.ceil(gy + r));
      j++
    ) {
      for (
        let k = Math.max(1, Math.floor(gx - r));
        k <= Math.min(columns, Math.ceil(gx + r));
        k++
      ) {
        const distance = Math.hypot(k - gx, j - gy) / r;
        if (distance >= 1) continue;
        const i = k + j * stride;
        if (distance < inner) {
          // Shift the ink behind the expanding rim without adding density.
          const violet = cell(dyeA, i);
          const mint = cell(dyeB, i);
          const shift = ((violet + mint) * mix - mint) * (1 - distance) * 0.42;
          dyeA[i] = violet - shift;
          dyeB[i] = mint + shift;
          continue;
        }
        const weight = Math.sin(
          Math.PI *
            Math.min(1, (1 - distance) / Math.max(0.1, 1 - inner)) *
            0.52,
        );
        dyeA[i] = Math.min(2.2, cell(dyeA, i) + amount * weight * (1 - mix));
        dyeB[i] = Math.min(2.2, cell(dyeB, i) + amount * weight * mix);
      }
    }
  }
  function tick(now: number) {
    frame = 0;
    if (!canAnimate()) {
      clear();
      return;
    }
    if (last && now - last < 25) {
      frame = requestAnimationFrame(tick);
      return;
    }
    if (introSweep) {
      const progress = Math.min(
        1,
        (now - introSweep.start) / INTRO_SWEEP_DURATION_MS,
      );
      const eased = progress * progress * (3 - 2 * progress);
      const box = hero.getBoundingClientRect();
      follow(
        {
          now,
          x:
            box.left +
            introSweep.from +
            (introSweep.to - introSweep.from) * eased,
          y: box.top + introSweep.y + Math.sin(eased * Math.PI * 2) * 8,
        },
        box,
        now,
      );
      if (progress === 1) stopIntroSweep();
    }
    if (pointerSamples.length) {
      const box = hero.getBoundingClientRect();
      for (const point of pointerSamples) follow(point, box, now);
      pointerSamples.length = 0;
    }
    if (now - lastInk > fadeDelay) {
      clear(false);
      return;
    }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.033;
    last = now;
    rings = rings.filter((ring) => {
      const age = Math.max(0, (now - ring.start) / RIPPLE_DURATION_MS);
      if (age >= 1) return false;
      const remaining = 1 - age;
      const reach = Math.min(170, width * 0.34);
      const radius = 22 + reach * (1 - remaining ** 1.5);
      tint(
        ring.x,
        ring.y,
        radius,
        0.15 + age * 0.72,
        1.04 * remaining ** 0.75,
        Math.max(0.18, 1 - 25 / radius),
      );
      return true;
    });
    advance(dt);
    transport(dt);
    draw(now);
    frame = requestAnimationFrame(tick);
  }
  function follow(point: PointerSample, box: DOMRect, frameTime: number) {
    const x = point.x - box.left;
    const y = point.y - box.top;
    const now = point.now;
    if (!previous) {
      previous = { dx: 0, dy: 0, now, x, y };
      return;
    }
    const old = previous;
    const deltaX = x - old.x;
    const deltaY = y - old.y;
    const distance = Math.hypot(deltaX, deltaY);
    if (distance < 2) return;
    const dx = deltaX / distance;
    const dy = deltaY / distance;
    previous = { dx, dy, now, x, y };
    if (distance > Math.max(180, width * 0.56)) return;
    const speed = distance / Math.max(7, now - old.now);
    const energy = Math.min(1, speed / 1.4);
    const turn = old.dx * dy - old.dy * dx;
    const radius =
      Math.max(30, Math.min(105, width * 0.143)) * (0.68 + energy * 0.59);
    const steps = Math.ceil(distance / Math.max(5, radius * 0.21));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = old.x + deltaX * t;
      const py = old.y + deltaY * t;
      travel += distance / steps;
      const mix = 0.5 + 0.49 * Math.sin(travel * 0.011);
      tint(
        px - dx * radius * 0.32,
        py - dy * radius * 0.32,
        radius,
        mix,
        0.39 + energy * 0.32,
      );
      const strength = (4 + energy * 13) / Math.sqrt(steps);
      push(
        px / step + 1,
        py / step + 1,
        dx * strength,
        dy * strength,
        (radius / step) * 0.99,
        turn * 2.2,
      );
      if (Math.abs(turn) > 0.28 || energy > 0.56) {
        const side =
          Math.abs(turn) > 0.28
            ? Math.sign(turn)
            : Math.sin(travel * 0.026) > 0
              ? 1
              : -1;
        push(
          (px - dy * side * radius * 0.65) / step + 1,
          (py + dx * side * radius * 0.65) / step + 1,
          0,
          0,
          (radius / step) * 0.86,
          side * (1.8 + energy * 2.8),
        );
      }
    }
    lastInk = frameTime;
  }
  function stopIntroSweep() {
    if (!introSweep) return;
    introSweep = null;
    previous = null;
  }

  function startRipple(x: number, y: number) {
    const now = performance.now();
    lastInk = now;
    rings.push({ start: now, x, y });
    if (rings.length > 4) rings.shift();
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function clear(resetPointer = true) {
    stopIntroSweep();
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    rings = [];
    pointerSamples.length = 0;
    lastInk = Number.NEGATIVE_INFINITY;
    if (resetPointer) {
      previous = null;
      markTilt?.cancel();
    }
    u.fill(0);
    v.fill(0);
    dyeA.fill(0);
    dyeB.fill(0);
    ctx?.clearRect(0, 0, width, height);
    gpu?.clear();
  }
  function handlePointerMove(event: PointerEvent) {
    if (!canAnimate() || (event.pointerType === "touch" && event.buttons === 0))
      return;
    stopIntroSweep();
    const point = { now: event.timeStamp, x: event.clientX, y: event.clientY };
    // Keep the most recent position if the pointer outruns the rendering loop.
    pointerSamples[Math.min(pointerSamples.length, MAX_POINTER_SAMPLES - 1)] =
      point;
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function handlePointerDown(event: PointerEvent) {
    if (event.pointerType === "touch" && canAnimate()) {
      resetPointer();
      handlePointerMove(event);
    }
  }
  function resetPointer() {
    previous = null;
    pointerSamples.length = 0;
  }
  function handleClick(event: MouseEvent) {
    if (
      !canAnimate() ||
      !(event.target instanceof Element) ||
      event.target.closest("a, button")
    )
      return;
    const box = hero.getBoundingClientRect();
    stopIntroSweep();
    startRipple(event.clientX - box.left, event.clientY - box.top);
    const mark = event.target.closest(".marketing-hero-mark");
    if (mark) {
      markTilt?.cancel();
      const tilt = event.clientX < box.left + box.width / 2 ? -12 : 12;
      markTilt = mark.animate(
        [
          { transform: "rotate(0deg)" },
          { transform: `rotate(${tilt}deg)` },
          { transform: "rotate(0deg)" },
        ],
        { duration: 420, easing: "ease-out" },
      );
    }
  }
  function handleVisibilityChange() {
    if (document.hidden) clear();
  }
  measure();
  const sizeObserver = new ResizeObserver(() => {
    if (width !== hero.clientWidth || height !== hero.clientHeight) {
      clear();
      measure();
    }
  });
  sizeObserver.observe(hero);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    if (!visible) {
      clear();
      return;
    }
    if (introPlayed.current || frame || !canAnimate()) return;
    const headline = hero.querySelector("h1")?.getBoundingClientRect();
    const description = hero
      .querySelector(".hero-description")
      ?.getBoundingClientRect();
    if (!headline || !description) return;
    const y =
      headline.bottom +
      (description.top - headline.bottom) * (0.25 + Math.random() * 0.5);
    const box = hero.getBoundingClientRect();
    const fromLeft = Math.random() < 0.5;
    introPlayed.current = true;
    const start = performance.now();
    introSweep = {
      from: fromLeft ? 0 : width,
      start,
      to: fromLeft ? width : 0,
      y: y - box.top,
    };
    lastInk = start;
    frame = requestAnimationFrame(tick);
  });
  visibilityObserver.observe(hero);
  const preferencesChanged = () => clear();
  motion.addEventListener("change", preferencesChanged);
  transparency.addEventListener("change", preferencesChanged);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  hero.addEventListener("pointermove", handlePointerMove, { passive: true });
  hero.addEventListener("pointerdown", handlePointerDown, { passive: true });
  hero.addEventListener("pointerup", resetPointer);
  hero.addEventListener("pointerleave", resetPointer);
  hero.addEventListener("pointercancel", resetPointer);
  hero.addEventListener("click", handleClick);
  return () => {
    clear();
    sizeObserver.disconnect();
    visibilityObserver.disconnect();
    motion.removeEventListener("change", preferencesChanged);
    transparency.removeEventListener("change", preferencesChanged);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    hero.removeEventListener("pointermove", handlePointerMove);
    hero.removeEventListener("pointerdown", handlePointerDown);
    hero.removeEventListener("pointerup", resetPointer);
    hero.removeEventListener("pointerleave", resetPointer);
    hero.removeEventListener("pointercancel", resetPointer);
    hero.removeEventListener("click", handleClick);
  };
}

export function MarketingHeroInk() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLCanvasElement>(null);
  const introPlayed = useRef(false);
  useEffect(() => {
    const canvas = canvasRef.current;
    const fallback = fallbackRef.current;
    const hero = canvas?.parentElement;
    if (!canvas || !fallback || !hero) return;
    const gpu = createInkRenderer(canvas);
    let unmount: (() => void) | undefined;
    function mountFallback() {
      unmount?.();
      if (!canvas || !fallback || !hero) return;
      canvas.hidden = true;
      fallback.hidden = false;
      unmount = mountInk(fallback, hero, null, introPlayed);
    }
    if (gpu) {
      canvas.hidden = false;
      fallback.hidden = true;
      unmount = mountInk(canvas, hero, gpu, introPlayed);
      canvas.addEventListener("webglcontextlost", mountFallback, {
        once: true,
      });
    } else {
      mountFallback();
    }
    return () => {
      unmount?.();
      gpu?.dispose();
      canvas.removeEventListener("webglcontextlost", mountFallback);
    };
  }, []);
  return (
    <>
      <canvas ref={canvasRef} aria-hidden className="marketing-hero-ink" />
      <canvas
        ref={fallbackRef}
        aria-hidden
        className="marketing-hero-ink"
        hidden
      />
    </>
  );
}
