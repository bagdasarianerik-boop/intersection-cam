import type { Snapshot } from "./engine";
import { BAY, CROSS_FAR, CROSS_NEAR, DIR_K, DRIVE, HALF, LANE, STOP_Y, TAPER_FAR, TAPER_NEAR, bayX, rotPoint } from "./paths";
import type { Dir, Lamp } from "./types";

const ROT = -0.46;
const COS = Math.cos(ROT);
const SIN = Math.sin(ROT);
const FORE = 0.76;
const VIEW = 26;

const ASPHALT = "#5c646c";
const ASPHALT_IN = "#676f76";
const SIDEWALK = "#c9c3b6";
const GRASS_A = "#66784c";
const GRASS_B = "#5d7046";
const PAINT = "#efeae0";
const YELLOW = "#e0b33a";
const SIGNAL = "#f0c01a";
const POLE = "#e2ac14";

type Proj = { x: number; y: number; ry: number; ppm: number };

function worldRaw(x: number, y: number) {
  // Negate rx: canvas Y grows downward, which would otherwise mirror traffic onto the left.
  const rx = -(x * COS - y * SIN);
  const ry = x * SIN + y * COS;
  const persp = 1 / (1 + ry * 0.0034);
  return { rx, ry, persp };
}

function makeProject(w: number, h: number) {
  const samples: { sx: number; sy: number }[] = [];
  const ring = [
    [-VIEW, -VIEW],
    [VIEW, -VIEW],
    [VIEW, VIEW],
    [-VIEW, VIEW],
    [0, -VIEW],
    [0, VIEW],
    [-VIEW, 0],
    [VIEW, 0],
  ];
  for (const [x, y] of ring) {
    const p = worldRaw(x, y);
    samples.push({ sx: p.rx * p.persp, sy: p.ry * p.persp * FORE });
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.sx);
    maxX = Math.max(maxX, s.sx);
    minY = Math.min(minY, s.sy);
    maxY = Math.max(maxY, s.sy);
  }
  const pad = Math.max(18, Math.min(w, h) * 0.035);
  const ppm = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxY - minY));
  const cx = w / 2 - ((minX + maxX) / 2) * ppm;
  const cy = h / 2 - ((minY + maxY) / 2) * ppm;

  return function project(x: number, y: number): Proj {
    const p = worldRaw(x, y);
    return {
      x: cx + p.rx * p.persp * ppm,
      y: cy + p.ry * p.persp * FORE * ppm,
      ry: p.ry,
      ppm: ppm * p.persp,
    };
  };
}

function poly(ctx: CanvasRenderingContext2D, project: (x: number, y: number) => Proj, pts: [number, number][], fill: string) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const p = project(x, y);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function strip(
  ctx: CanvasRenderingContext2D,
  project: (x: number, y: number) => Proj,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  fill: string,
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * width * 0.5;
  const ny = (dx / len) * width * 0.5;
  poly(
    ctx,
    project,
    [
      [x0 + nx, y0 + ny],
      [x1 + nx, y1 + ny],
      [x1 - nx, y1 - ny],
      [x0 - nx, y0 - ny],
    ],
    fill,
  );
}

function dashesY(
  ctx: CanvasRenderingContext2D,
  project: (x: number, y: number) => Proj,
  x: number,
  y0: number,
  y1: number,
) {
  const dir = Math.sign(y1 - y0) || 1;
  const dash = 3.1;
  const gap = 2.6;
  for (let y = y0; dir > 0 ? y < y1 - 0.2 : y > y1 + 0.2; y += dir * (dash + gap)) {
    const end = dir > 0 ? Math.min(y + dash, y1) : Math.max(y - dash, y1);
    strip(ctx, project, x, y, x, end, 0.14, PAINT);
  }
}

function dashesX(
  ctx: CanvasRenderingContext2D,
  project: (x: number, y: number) => Proj,
  y: number,
  x0: number,
  x1: number,
) {
  const dir = Math.sign(x1 - x0) || 1;
  const dash = 3.1;
  const gap = 2.6;
  for (let x = x0; dir > 0 ? x < x1 - 0.2 : x > x1 + 0.2; x += dir * (dash + gap)) {
    const end = dir > 0 ? Math.min(x + dash, x1) : Math.max(x - dash, x1);
    strip(ctx, project, x, y, end, y, 0.14, PAINT);
  }
}

let grain: HTMLCanvasElement | null = null;

function noise(): HTMLCanvasElement | null {
  if (grain) return grain;
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 160;
  const g = c.getContext("2d");
  if (!g) return null;
  const img = g.createImageData(160, 160);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 150 + Math.random() * 90;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 46;
  }
  g.putImageData(img, 0, 0);
  grain = c;
  return c;
}

function rectWorld(
  ctx: CanvasRenderingContext2D,
  project: (x: number, y: number) => Proj,
  x: number,
  y: number,
  w: number,
  d: number,
  fill: string,
) {
  poly(
    ctx,
    project,
    [
      [x, y],
      [x + w, y],
      [x + w, y + d],
      [x, y + d],
    ],
    fill,
  );
}

const BLOCKS: { x: number; y: number; w: number; d: number; floors: number; wall: string; roof: string }[] = [
  { x: -36, y: 12, w: 16, d: 14, floors: 5, wall: "#8d9396", roof: "#b7bcbe" },
  { x: -22, y: 28, w: 10, d: 12, floors: 2, wall: "#9a8f84", roof: "#c4b5a4" },
  { x: 13, y: 13, w: 18, d: 12, floors: 4, wall: "#a09284", roof: "#c4b5a4" },
  { x: 14, y: 30, w: 12, d: 10, floors: 2, wall: "#7d8790", roof: "#a3adb6" },
  { x: 13, y: -32, w: 16, d: 14, floors: 3, wall: "#6d767c", roof: "#8e989e" },
  { x: 32, y: -22, w: 11, d: 12, floors: 2, wall: "#8a847c", roof: "#b0a89e" },
  { x: -34, y: -30, w: 16, d: 13, floors: 6, wall: "#7d8790", roof: "#a3adb6" },
  { x: -20, y: -18, w: 8, d: 7, floors: 2, wall: "#94897e", roof: "#c2b4a6" },
];

const TREES: [number, number][] = [
  [-14, 16], [-16, 24], [-28, 16], [-40, 20], [-18, 36],
  [15, 16], [22, 18], [28, 14], [36, 22], [18, 34],
  [15, -16], [24, -18], [34, -16], [16, -36], [40, -28],
  [-14, -16], [-18, -22], [-30, -14], [-38, -24], [-16, -36],
];

function drawTree(ctx: CanvasRenderingContext2D, project: (x: number, y: number) => Proj, x: number, y: number) {
  const p = project(x, y);
  const r = Math.max(8, p.ppm * 2.15);
  ctx.fillStyle = "rgba(28, 34, 24, 0.28)";
  ctx.beginPath();
  ctx.ellipse(p.x + r * 0.15, p.y + r * 0.35, r * 0.85, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3a332c";
  ctx.fillRect(p.x - 1.1, p.y - r * 0.15, 2.2, r * 0.55);
  ctx.fillStyle = "#4e6438";
  ctx.beginPath();
  ctx.arc(p.x, p.y - r * 0.45, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#6a8448";
  ctx.beginPath();
  ctx.arc(p.x - r * 0.28, p.y - r * 0.7, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

function drawScenery(ctx: CanvasRenderingContext2D, project: (x: number, y: number) => Proj) {
  const items: { sy: number; paint: () => void }[] = [];
  for (const b of BLOCKS) {
    items.push({ sy: project(b.x + b.w / 2, b.y + b.d / 2).y, paint: () => drawBlock(ctx, project, b) });
  }
  for (const [x, y] of TREES) {
    items.push({ sy: project(x, y).y, paint: () => drawTree(ctx, project, x, y) });
  }
  items.sort((a, b) => a.sy - b.sy);
  for (const item of items) item.paint();
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  project: (x: number, y: number) => Proj,
  b: (typeof BLOCKS)[number],
) {
  const corners: [number, number][] = [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x + b.w, b.y + b.d],
    [b.x, b.y + b.d],
  ];
  const ground = corners.map(([x, y]) => project(x, y));
  const lift = b.floors * 3.15 * (ground[0].ppm / 6.2);
  const roof = ground.map((p) => ({ x: p.x, y: p.y - lift }));

  ctx.fillStyle = "rgba(30, 34, 28, 0.22)";
  ctx.beginPath();
  ground.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x + 5, p.y + 6) : ctx.lineTo(p.x + 5, p.y + 6)));
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    ctx.beginPath();
    ctx.moveTo(ground[i].x, ground[i].y);
    ctx.lineTo(ground[j].x, ground[j].y);
    ctx.lineTo(roof[j].x, roof[j].y);
    ctx.lineTo(roof[i].x, roof[i].y);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? b.wall : shade(b.wall, -18);
    ctx.fill();
  }
  ctx.beginPath();
  roof.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = b.roof;
  ctx.fill();

  let face = 0;
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const mx = (corners[i][0] + corners[j][0]) / 2;
    const my = (corners[i][1] + corners[j][1]) / 2;
    const d2 = mx * mx + my * my;
    if (d2 < best) {
      best = d2;
      face = i;
    }
  }
  const a = face;
  const c = (face + 1) % 4;
  ctx.fillStyle = "rgba(28, 36, 42, 0.55)";
  const cols = Math.max(2, Math.round((b.w + b.d) / 3.2));
  for (let k = 0; k < cols; k++) {
    const t = (k + 0.5) / cols;
    const gx = ground[a].x + (ground[c].x - ground[a].x) * t;
    const gy = ground[a].y + (ground[c].y - ground[a].y) * t;
    const rx = roof[a].x + (roof[c].x - roof[a].x) * t;
    const ry = roof[a].y + (roof[c].y - roof[a].y) * t;
    const wx = (rx - gx) * 0.08;
    const wy = (ry - gy) * 0.08;
    ctx.fillRect((gx + rx) / 2 - 2.2 + wx, (gy + ry) / 2 - 3.2 + wy, 4.2, 6.4);
  }
}

function shade(hex: string, delta: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + delta);
  const g = clamp(((n >> 8) & 255) + delta);
  const b = clamp((n & 255) + delta);
  return `rgb(${r} ${g} ${b})`;
}

function clamp(v: number) {
  return Math.max(0, Math.min(255, v));
}

function drawGround(ctx: CanvasRenderingContext2D, project: (x: number, y: number) => Proj) {
  ctx.fillStyle = GRASS_A;
  ctx.fillRect(-20, -20, ctx.canvas.width + 40, ctx.canvas.height + 40);
  rectWorld(ctx, project, -48, -8, 20, 28, GRASS_B);
  rectWorld(ctx, project, 22, -36, 26, 18, GRASS_B);

  const walk = HALF + 2.7;
  const far = 200;
  rectWorld(ctx, project, -walk, -far, walk * 2, far * 2, SIDEWALK);
  rectWorld(ctx, project, -far, -walk, far * 2, walk * 2, SIDEWALK);
  rectWorld(ctx, project, -HALF, -far, HALF * 2, far * 2, ASPHALT);
  rectWorld(ctx, project, -far, -HALF, far * 2, HALF * 2, ASPHALT);
  rectWorld(ctx, project, -HALF, -HALF, HALF * 2, HALF * 2, ASPHALT_IN);
  rectWorld(ctx, project, -BAY, -BAY, BAY * 2, BAY * 2, ASPHALT_IN);

  for (let k = 0; k < 4; k++) {
    const flare: [number, number][] = [
      [HALF, TAPER_FAR],
      [BAY, TAPER_NEAR],
      [BAY, -HALF],
      [HALF, -HALF],
    ].map(([x, y]) => rotPoint(x, y, k));
    poly(ctx, project, flare, ASPHALT);
  }

  const edgeOut = 200;
  const box = HALF;
  const pastWalk = HALF + 5.4;
  for (const x of [LANE, -LANE]) {
    dashesY(ctx, project, x, -edgeOut, STOP_Y - 0.6);
    dashesY(ctx, project, x, pastWalk, edgeOut);
  }
  for (const y of [LANE, -LANE]) {
    dashesX(ctx, project, y, -edgeOut, -box - 0.3);
    dashesX(ctx, project, y, pastWalk, edgeOut);
  }
  for (let k = 0; k < 4; k++) {
    for (const x of [LANE, HALF]) {
      const a = rotPoint(x, TAPER_NEAR + 0.2, k);
      const b = rotPoint(x, STOP_Y - 0.6, k);
      strip(ctx, project, a[0], a[1], b[0], b[1], 0.13, PAINT);
    }
  }

  for (const side of [-1, 1]) {
    strip(ctx, project, side * 0.18, -edgeOut, side * 0.18, -box, 0.14, YELLOW);
    strip(ctx, project, side * 0.18, box, side * 0.18, edgeOut, 0.14, YELLOW);
    strip(ctx, project, -edgeOut, side * 0.18, -box, side * 0.18, 0.14, YELLOW);
    strip(ctx, project, box, side * 0.18, edgeOut, side * 0.18, 0.14, YELLOW);
    strip(ctx, project, side * HALF, -edgeOut, side * HALF, TAPER_FAR, 0.16, PAINT);
    strip(ctx, project, side * HALF, -TAPER_FAR, side * HALF, edgeOut, 0.16, PAINT);
    strip(ctx, project, -edgeOut, side * HALF, TAPER_FAR, side * HALF, 0.16, PAINT);
    strip(ctx, project, -TAPER_FAR, side * HALF, edgeOut, side * HALF, 0.16, PAINT);
  }
  for (let k = 0; k < 4; k++) {
    const edge: [number, number][] = [
      [HALF, TAPER_FAR],
      [BAY, TAPER_NEAR],
      [BAY, -HALF],
    ].map(([x, y]) => rotPoint(x, y, k));
    for (let i = 0; i < edge.length - 1; i++) {
      strip(ctx, project, edge[i][0], edge[i][1], edge[i + 1][0], edge[i + 1][1], 0.16, PAINT);
    }
  }

  for (let k = 0; k < 4; k++) {
    const x0 = 0.3;
    const x1 = BAY - 0.45;
    for (const y of [CROSS_NEAR, CROSS_FAR]) {
      const corners: [number, number][] = [
        [x0, y - 0.16],
        [x1, y - 0.16],
        [x1, y + 0.16],
        [x0, y + 0.16],
      ].map(([x, yy]) => rotPoint(x, yy, k));
      poly(ctx, project, corners, PAINT);
    }
    const lx = bayX(2);
    const arrow: [number, number][] = [
      [lx, STOP_Y - 1.3],
      [lx - 0.55, STOP_Y - 2.5],
      [lx + 0.55, STOP_Y - 2.5],
    ].map(([x, y]) => rotPoint(x, y, k));
    poly(ctx, project, arrow, PAINT);
    const laneIn = 0.4;
    const laneOut = BAY - 0.35;
    const bar: [number, number][] = [
      [Math.min(laneIn, laneOut), STOP_Y - 0.18],
      [Math.max(laneIn, laneOut), STOP_Y - 0.18],
      [Math.max(laneIn, laneOut), STOP_Y + 0.18],
      [Math.min(laneIn, laneOut), STOP_Y + 0.18],
    ].map(([x, y]) => rotPoint(x, y, k));
    poly(ctx, project, bar, PAINT);
  }
}

function drawLeftArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - size, cy);
  ctx.lineTo(cx + size * 0.2, cy - size * 0.72);
  ctx.lineTo(cx + size * 0.2, cy - size * 0.28);
  ctx.lineTo(cx + size, cy - size * 0.28);
  ctx.lineTo(cx + size, cy + size * 0.28);
  ctx.lineTo(cx + size * 0.2, cy + size * 0.28);
  ctx.lineTo(cx + size * 0.2, cy + size * 0.72);
  ctx.closePath();
  ctx.fill();
}

function drawSignals(
  ctx: CanvasRenderingContext2D,
  project: (x: number, y: number) => Proj,
  heads: Record<Dir, Lamp>,
  lefts: Snapshot["lefts"],
  arrowOn: boolean,
) {
  const poles: { dir: Dir; x: number; y: number; sy: number }[] = [];
  for (const dir of ["N", "E", "S", "W"] as Dir[]) {
    const [x, y] = rotPoint(DRIVE * (BAY + 1.15), STOP_Y - 0.35, DIR_K[dir]);
    poles.push({ dir, x, y, sy: project(x, y).y });
  }
  poles.sort((a, b) => a.sy - b.sy);
  for (const pole of poles) {
    const p = project(pole.x, pole.y);
    const h = Math.max(34, p.ppm * 5.1);
    const bw = h * 0.34;
    const bh = h * 0.72;
    const top = p.y - h;
    ctx.strokeStyle = POLE;
    ctx.lineWidth = Math.max(2.5, p.ppm * 0.28);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, top + bh * 0.2);
    ctx.stroke();
    const bx = p.x - bw * 0.15;
    const by = top;
    ctx.fillStyle = SIGNAL;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 3);
    ctx.fill();
    ctx.strokeStyle = "#8a6a10";
    ctx.lineWidth = 1;
    ctx.stroke();
    const state = heads[pole.dir];
    const colors = ["#5a1818", "#6a5010", "#14381f"];
    const lit = ["#ff3b32", "#ffd23a", "#37e06a"];
    const which = state === "red" ? 0 : state === "yellow" ? 1 : 2;
    for (let i = 0; i < 3; i++) {
      const cy = by + bh * (0.22 + i * 0.28);
      const cx = bx + bw * 0.5;
      ctx.beginPath();
      ctx.fillStyle = i === which ? lit[i] : colors[i];
      ctx.arc(cx, cy, bw * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    const left = lefts[pole.dir];
    const aw = bw * 0.92;
    const ah = bw * 0.92;
    const ax = bx - aw - bw * 0.18;
    const ay = by + bh * 0.08;
    ctx.fillStyle = SIGNAL;
    ctx.beginPath();
    ctx.roundRect(ax, ay, aw, ah, 3);
    ctx.fill();
    ctx.strokeStyle = "#8a6a10";
    ctx.stroke();
    ctx.fillStyle = "#241c08";
    ctx.beginPath();
    ctx.roundRect(ax + aw * 0.12, ay + ah * 0.12, aw * 0.76, ah * 0.76, 2);
    ctx.fill();
    const arrowColor =
      left === "arrow" ? (arrowOn ? "#37e06a" : "#1c6b38") : left === "yellow" ? "#ffd23a" : "#6a2420";
    drawLeftArrow(ctx, ax + aw * 0.5, ay + ah * 0.5, aw * 0.26, arrowColor);
  }
}

function drawCars(ctx: CanvasRenderingContext2D, project: (x: number, y: number) => Proj, cars: Snapshot["cars"]) {
  const drawn = cars
    .map((car) => ({ car, p: project(car.x, car.y) }))
    .sort((a, b) => a.p.y - b.p.y);

  for (const { car, p } of drawn) {
    const nose = project(car.x + Math.cos(car.heading) * car.length * 0.5, car.y + Math.sin(car.heading) * car.length * 0.5);
    const side = project(
      car.x + Math.cos(car.heading + Math.PI / 2) * car.width * 0.5,
      car.y + Math.sin(car.heading + Math.PI / 2) * car.width * 0.5,
    );
    const ang = Math.atan2(nose.y - p.y, nose.x - p.x);
    const len = Math.max(10, Math.hypot(nose.x - p.x, nose.y - p.y) * 2);
    const wid = Math.max(6, Math.hypot(side.x - p.x, side.y - p.y) * 2);

    ctx.save();
    ctx.translate(p.x + len * 0.04, p.y + wid * 0.12);
    ctx.rotate(ang);
    ctx.fillStyle = "rgba(22, 24, 26, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 0, len * 0.46, wid * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    ctx.fillStyle = car.color;
    ctx.strokeStyle = "rgba(12, 14, 16, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-len / 2, -wid / 2, len, wid, Math.min(6, wid * 0.28));
    ctx.fill();
    ctx.stroke();

    if (car.kind === "truck") {
      ctx.fillStyle = shade(car.color, -12);
      ctx.beginPath();
      ctx.roundRect(-len * 0.46, -wid * 0.42, len * 0.58, wid * 0.84, 2);
      ctx.fill();
      ctx.fillStyle = car.roof;
      ctx.beginPath();
      ctx.roundRect(len * 0.16, -wid * 0.4, len * 0.28, wid * 0.8, 2);
      ctx.fill();
    } else {
      ctx.fillStyle = car.roof;
      ctx.beginPath();
      ctx.roundRect(-len * 0.22, -wid * 0.34, len * 0.46, wid * 0.68, Math.min(4, wid * 0.18));
      ctx.fill();
      ctx.fillStyle = "rgba(186, 214, 222, 0.92)";
      ctx.beginPath();
      ctx.roundRect(len * 0.16, -wid * 0.28, len * 0.14, wid * 0.56, 1.5);
      ctx.fill();
      ctx.fillStyle = "rgba(150, 176, 186, 0.7)";
      ctx.beginPath();
      ctx.roundRect(-len * 0.32, -wid * 0.24, len * 0.1, wid * 0.48, 1.5);
      ctx.fill();
    }

    ctx.fillStyle = "#c43732";
    ctx.fillRect(-len / 2 + 0.8, -wid * 0.36, Math.max(1.4, len * 0.045), wid * 0.16);
    ctx.fillRect(-len / 2 + 0.8, wid * 0.2, Math.max(1.4, len * 0.045), wid * 0.16);
    ctx.fillStyle = "rgba(255, 244, 210, 0.85)";
    ctx.fillRect(len / 2 - Math.max(1.6, len * 0.05), -wid * 0.32, Math.max(1.3, len * 0.035), wid * 0.12);
    ctx.fillRect(len / 2 - Math.max(1.6, len * 0.05), wid * 0.2, Math.max(1.3, len * 0.035), wid * 0.12);
    ctx.restore();
  }
}

function drawOsd(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const n = noise();
  if (n) {
    const pat = ctx.createPattern(n, "repeat");
    if (pat) {
      ctx.save();
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.max(w, h) * 0.72);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const u = Math.max(12, Math.min(18, w / 70));
  ctx.save();
  ctx.font = `500 ${u}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 5;
  ctx.fillStyle = "rgba(236, 236, 230, 0.92)";
  const pad = u * 0.9;
  ctx.fillText("CAM 04", pad, pad);
  ctx.font = `400 ${u * 0.78}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.fillStyle = "rgba(226, 224, 214, 0.8)";
  ctx.fillText("FRASER HWY  /  LANGLEY BYPASS", pad, pad + u * 1.15);

  const stamp = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .format(new Date())
    .replace(",", "");
  ctx.font = `500 ${u * 0.85}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.fillStyle = "rgba(236, 236, 230, 0.9)";
  ctx.fillText(stamp, pad, h - pad - u);

  const rec = "REC";
  const recW = ctx.measureText(rec).width;
  ctx.fillStyle = "#e23d32";
  ctx.beginPath();
  ctx.arc(w - pad - recW - u * 0.7, pad + u * 0.42, u * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(236, 236, 230, 0.92)";
  ctx.fillText(rec, w - pad - recW, pad);
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, w: number, h: number, snap: Snapshot) {
  const project = makeProject(w, h);
  drawGround(ctx, project);
  drawScenery(ctx, project);
  drawCars(ctx, project, snap.cars);
  drawSignals(ctx, project, snap.heads, snap.lefts, snap.arrowOn);
  drawOsd(ctx, w, h);
}
