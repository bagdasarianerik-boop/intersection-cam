import type { Dir, Turn } from "./types";

export const LANE = 3.5;
export const HALF = LANE * 2;
export const BAY = LANE * 3;
export const TAPER_FAR = -50;
export const TAPER_NEAR = -32;
export const ROAD_END = 96;
/** +1 keeps lanes on the driver's right in the path frame. The camera mirrors X so that side stays on the right of the picture. */
export const DRIVE = 1;
export const CROSS_NEAR = HALF + 0.5;
export const CROSS_FAR = HALF + 3.6;
export const STOP_Y = -(CROSS_FAR + 1.6);

export const DIR_K: Record<Dir, number> = { N: 0, W: 1, S: 2, E: 3 };
export const DIRS: Dir[] = ["N", "E", "S", "W"];
export const OPPOSITE: Record<Dir, Dir> = { N: "S", S: "N", E: "W", W: "E" };

export function rotPoint(x: number, y: number, k: number): [number, number] {
  switch (k & 3) {
    case 0:
      return [x, y];
    case 1:
      return [-y, x];
    case 2:
      return [-x, -y];
    default:
      return [y, -x];
  }
}

export function laneX(lane: number): number {
  return DRIVE * (HALF - LANE * (lane + 0.5));
}

/** Two-lane road, away from the intersection. */
export function farX(lane: 0 | 1): number {
  return DRIVE * (HALF - LANE * (lane + 0.5));
}

/** Bay: 0 right through, 1 middle through, 2 leftmost left-turn pocket. Through lanes shift out so each has a receiving lane. */
export function bayX(lane: 0 | 1 | 2): number {
  return DRIVE * (BAY - LANE * (lane + 0.5));
}

type Pt = { x: number; y: number; heading: number; dist: number };

export type Path = {
  samples: Pt[];
  stopDist: number;
  length: number;
};

function withDist(raw: { x: number; y: number; heading: number }[]): Pt[] {
  const out: Pt[] = [];
  let d = 0;
  for (let i = 0; i < raw.length; i++) {
    if (i > 0) {
      d += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
    }
    out.push({ ...raw[i], dist: d });
  }
  return out;
}

function pushLine(
  raw: { x: number; y: number; heading: number }[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  heading: number,
) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 0.05) return;
  const n = Math.max(1, Math.round(len / 0.5));
  const start = raw.length === 0 ? 0 : 1;
  for (let i = start; i <= n; i++) {
    const t = i / n;
    raw.push({
      x: x0 + (x1 - x0) * t,
      y: y0 + (y1 - y0) * t,
      heading,
    });
  }
}

function approach(
  raw: { x: number; y: number; heading: number }[],
  xFar: number,
  xBay: number,
  yEnd: number,
) {
  pushLine(raw, xFar, -ROAD_END, xFar, TAPER_FAR, Math.PI / 2);
  pushLine(raw, xFar, TAPER_FAR, xBay, TAPER_NEAR, Math.PI / 2);
  if (yEnd > TAPER_NEAR + 0.1) pushLine(raw, xBay, TAPER_NEAR, xBay, yEnd, Math.PI / 2);
}

function buildLocal(lane: number, turn: Turn): { samples: Pt[]; stopDist: number } {
  const raw: { x: number; y: number; heading: number }[] = [];
  let stopMarkerY = STOP_Y;

  if (turn === "straight") {
    const through = (lane === 0 ? 0 : 1) as 0 | 1;
    const xFar = farX(through);
    const xBay = bayX(through);
    approach(raw, xFar, xBay, 16);
    pushLine(raw, xBay, 16, xFar, 34, Math.PI / 2);
    pushLine(raw, xFar, 34, xFar, ROAD_END + 10, Math.PI / 2);
  } else if (turn === "right") {
    const xBay = bayX(0);
    const R = 6.2;
    const cy = -xBay - R;
    const cx = xBay + R;
    approach(raw, farX(0), xBay, cy);
    if (cy < STOP_Y) stopMarkerY = cy;
    const n = Math.max(10, Math.round((R * Math.PI) / 2 / 0.42));
    for (let i = 1; i <= n; i++) {
      const a = Math.PI - (i / n) * (Math.PI / 2);
      raw.push({
        x: cx + R * Math.cos(a),
        y: cy + R * Math.sin(a),
        heading: a - Math.PI / 2,
      });
    }
    const end = raw[raw.length - 1];
    pushLine(raw, end.x, end.y, ROAD_END + 10, -xBay, 0);
  } else {
    const xBay = bayX(2);
    const R = 10;
    const cy = xBay - R;
    const cx = xBay - R;
    approach(raw, farX(1), xBay, cy);
    if (cy < STOP_Y) stopMarkerY = cy;
    const n = Math.max(12, Math.round((R * Math.PI) / 2 / 0.42));
    for (let i = 1; i <= n; i++) {
      const a = (i / n) * (Math.PI / 2);
      raw.push({
        x: cx + R * Math.cos(a),
        y: cy + R * Math.sin(a),
        heading: a + Math.PI / 2,
      });
    }
    const end = raw[raw.length - 1];
    pushLine(raw, end.x, end.y, -ROAD_END - 10, xBay, Math.PI);
  }

  const samples = withDist(raw);
  let stopDist = samples[samples.length - 1]?.dist ?? 0;
  for (const s of samples) {
    if (s.y >= stopMarkerY - 0.04) {
      stopDist = s.dist;
      break;
    }
  }
  return { samples, stopDist };
}

const cache = new Map<string, Path>();

export function pathFor(dir: Dir, lane: number, turn: Turn): Path {
  const key = `${dir}:${lane}:${turn}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const local = buildLocal(lane, turn);
  const k = DIR_K[dir];
  const samples = local.samples.map((s) => {
    const [x, y] = rotPoint(s.x, s.y, k);
    return { x, y, heading: s.heading + k * (Math.PI / 2), dist: s.dist };
  });
  const path: Path = {
    samples,
    stopDist: local.stopDist,
    length: samples[samples.length - 1]?.dist ?? 0,
  };
  cache.set(key, path);
  return path;
}

export function poseAt(path: Path, dist: number): { x: number; y: number; heading: number } {
  const s = path.samples;
  const last = s[s.length - 1];
  if (!last || dist <= 0) return s[0] ?? { x: 0, y: 0, heading: 0 };
  if (dist >= last.dist) return last;
  let lo = 0;
  let hi = s.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (s[mid].dist < dist) lo = mid;
    else hi = mid;
  }
  const a = s[lo];
  const b = s[hi];
  const t = (dist - a.dist) / (b.dist - a.dist || 1);
  let dh = b.heading - a.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    heading: a.heading + dh * t,
  };
}
