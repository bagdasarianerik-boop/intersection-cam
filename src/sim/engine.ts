import { DIRS, OPPOSITE, pathFor, poseAt } from "./paths";
import type { CarDraw, Density, Dir, Kind, Lamp, Phase, Turn } from "./types";

const STEP = 1 / 60;
const BRAKE = 5.4;
const ACCEL = 2.7;
const GAP = 2.15;

const DENSITY: Record<Density, { every: number; cap: number }> = {
  light: { every: 2.7, cap: 12 },
  steady: { every: 1.2, cap: 20 },
  heavy: { every: 0.58, cap: 34 },
};

const PAINTS: { body: string; roof: string }[] = [
  { body: "#f3f4f1", roof: "#d5d8d4" },
  { body: "#1e2126", roof: "#131518" },
  { body: "#3d4248", roof: "#2a2e33" },
  { body: "#8e9499", roof: "#747a7f" },
  { body: "#6e2422", roof: "#521614" },
  { body: "#1c3454", roof: "#13253d" },
  { body: "#c6b59a", roof: "#a89276" },
  { body: "#2c3330", roof: "#1c2320" },
  { body: "#d7dadf", roof: "#b4bac1" },
  { body: "#4a3428", roof: "#342318" },
];

type Car = {
  id: number;
  dir: Dir;
  lane: 0 | 1 | 2;
  turn: Turn;
  progress: number;
  speed: number;
  length: number;
  width: number;
  color: string;
  roof: string;
  kind: Kind;
  maxSpeed: number;
  committed: boolean;
  wait: number;
  x: number;
  y: number;
  heading: number;
};

export type Want = "go" | "stop";
export type LeftCall = "arrow" | "off";
export type LeftLamp = "arrow" | "yellow" | "red";
export type Heads = Record<Dir, Lamp>;
export type Wants = Record<Dir, Want>;
export type Arrows = Record<Dir, LeftCall>;
export type Lefts = Record<Dir, LeftLamp>;

export type Snapshot = {
  cars: CarDraw[];
  heads: Heads;
  wanted: Wants;
  arrows: Arrows;
  lefts: Lefts;
  arrowOn: boolean;
  phase: Phase | "custom";
  count: number;
};

function wantsFor(phase: Phase): Wants {
  if (phase === "ns") return { N: "go", S: "go", E: "stop", W: "stop" };
  if (phase === "ew") return { N: "stop", S: "stop", E: "go", W: "go" };
  return { N: "stop", S: "stop", E: "stop", W: "stop" };
}

function phaseOf(wanted: Wants): Phase | "custom" {
  const go = (d: Dir) => wanted[d] === "go";
  if (go("N") && go("S") && !go("E") && !go("W")) return "ns";
  if (go("E") && go("W") && !go("N") && !go("S")) return "ew";
  if (DIRS.every((d) => !go(d))) return "allred";
  return "custom";
}

function kindStats(kind: Kind): { length: number; width: number; maxSpeed: number } {
  if (kind === "truck") return { length: 7.3, width: 2.35, maxSpeed: 9.4 };
  if (kind === "van") return { length: 5.25, width: 2.0, maxSpeed: 10.8 };
  if (kind === "suv") return { length: 4.75, width: 1.92, maxSpeed: 11.6 };
  return { length: 4.4, width: 1.78, maxSpeed: 12.4 };
}

function pickKind(): Kind {
  const r = Math.random();
  if (r < 0.07) return "truck";
  if (r < 0.18) return "van";
  if (r < 0.46) return "suv";
  return "sedan";
}

function pickTurn(lane: number): Turn {
  if (lane === 2) return "left";
  if (lane === 0) return Math.random() < 0.28 ? "right" : "straight";
  return "straight";
}

export function createEngine() {
  let id = 1;
  const cars: Car[] = [];
  let wanted: Wants = wantsFor("ns");
  let heads: Heads = { N: "green", S: "green", E: "red", W: "red" };
  let arrows: Arrows = { N: "off", E: "off", S: "off", W: "off" };
  let lefts: Lefts = { N: "red", E: "red", S: "red", W: "red" };
  const headT: Record<Dir, number> = { N: 0, E: 0, S: 0, W: 0 };
  const leftT: Record<Dir, number> = { N: 0, E: 0, S: 0, W: 0 };
  let density: Density = "steady";
  let spawnAcc = 0.4;
  let acc = 0;

  function place(dir: Dir, lane: 0 | 1 | 2, turn: Turn, progress: number, speed: number) {
    const kind = pickKind();
    const stats = kindStats(kind);
    const paint = PAINTS[Math.floor(Math.random() * PAINTS.length)];
    const pose = poseAt(pathFor(dir, lane, turn), progress);
    const car: Car = {
      id: id++,
      dir,
      lane,
      turn,
      progress,
      speed,
      length: stats.length,
      width: stats.width,
      maxSpeed: stats.maxSpeed,
      color: paint.body,
      roof: paint.roof,
      kind,
      committed: false,
      wait: 0,
      x: pose.x,
      y: pose.y,
      heading: pose.heading,
    };
    cars.push(car);
  }

  function seed() {
    const plan: { dir: Dir; lane: 0 | 1 | 2; turn: Turn; progress: number }[] = [
      { dir: "N", lane: 0, turn: "straight", progress: 58 },
      { dir: "N", lane: 0, turn: "straight", progress: 72 },
      { dir: "N", lane: 2, turn: "left", progress: 64 },
      { dir: "N", lane: 2, turn: "left", progress: 80 },
      { dir: "S", lane: 0, turn: "right", progress: 60 },
      { dir: "S", lane: 0, turn: "straight", progress: 74 },
      { dir: "S", lane: 2, turn: "left", progress: 66 },
      { dir: "E", lane: 0, turn: "straight", progress: 57 },
      { dir: "E", lane: 1, turn: "straight", progress: 71 },
      { dir: "E", lane: 2, turn: "left", progress: 63 },
      { dir: "W", lane: 0, turn: "right", progress: 55 },
      { dir: "W", lane: 2, turn: "left", progress: 68 },
      { dir: "W", lane: 2, turn: "left", progress: 82 },
    ];
    for (const p of plan) place(p.dir, p.lane, p.turn, p.progress, 11);
  }

  function stepSignal(dt: number) {
    for (const dir of DIRS) {
      if (wanted[dir] !== "stop") continue;
      if (heads[dir] === "green") {
        heads[dir] = "yellow";
        headT[dir] = 0;
        if (arrows[dir] === "arrow") arrows[dir] = "off";
      } else if (heads[dir] === "yellow") {
        headT[dir] += dt;
        if (headT[dir] >= 2.4) heads[dir] = "red";
      }
    }
    for (const dir of DIRS) {
      if (wanted[dir] !== "go" || heads[dir] === "green") continue;
      const cross = dir === "N" || dir === "S" ? (["E", "W"] as Dir[]) : (["N", "S"] as Dir[]);
      const blocked = cross.some((other) => wanted[other] === "stop" && (heads[other] !== "red" || occupies(other)));
      if (blocked) continue;
      heads[dir] = "green";
      headT[dir] = 0;
    }
    for (const dir of DIRS) {
      if (arrows[dir] === "arrow") {
        lefts[dir] = "arrow";
        leftT[dir] = 0;
        continue;
      }
      if (lefts[dir] === "arrow") {
        lefts[dir] = "yellow";
        leftT[dir] = 0;
      } else if (lefts[dir] === "yellow") {
        leftT[dir] += dt;
        if (leftT[dir] >= 2.4) lefts[dir] = "red";
      }
    }
  }

  function occupies(dir: Dir): boolean {
    for (const car of cars) {
      if (car.dir !== dir || car.speed < 0.4) continue;
      const into = car.progress - pathFor(car.dir, car.lane, car.turn).stopDist;
      if (into > -0.4 && into < 28) return true;
    }
    return false;
  }

  function oncomingThreat(car: Car): boolean {
    const opp = OPPOSITE[car.dir];
    for (const o of cars) {
      if (o.dir !== opp || o.turn !== "straight" || o.speed < 1.2) continue;
      const into = o.progress - pathFor(o.dir, o.lane, o.turn).stopDist;
      if (into > 14) continue;
      if (into > -1.5) return true;
      if (-into / o.speed < 4.2) return true;
    }
    return false;
  }

  function followLimit(car: Car): number {
    let limit = car.maxSpeed;
    const fx = Math.cos(car.heading);
    const fy = Math.sin(car.heading);
    for (const o of cars) {
      if (o.id === car.id) continue;
      const dx = o.x - car.x;
      const dy = o.y - car.y;
      const along = dx * fx + dy * fy;
      const side = dx * -fy + dy * fx;
      const sameWay = Math.cos(o.heading) * fx + Math.sin(o.heading) * fy > 0.72;
      if (!sameWay || along <= 0.15 || along > 24) continue;
      if (Math.abs(side) > (along < 9 ? 2.35 : 1.7)) continue;
      const gap = along - (car.length + o.length) * 0.5;
      if (gap < 1.1) {
        limit = 0;
        continue;
      }
      const safe = Math.sqrt(Math.max(0, gap - GAP) * 2 * BRAKE * 0.8);
      const close = gap < 8 ? Math.min(safe, o.speed + 0.35) : safe;
      limit = Math.min(limit, close);
    }
    return limit;
  }

  function queueProgress(car: Car): number {
    const path = pathFor(car.dir, car.lane, car.turn);
    let limit = path.stopDist - car.length * 0.5;
    for (const o of cars) {
      if (o.id === car.id || o.dir !== car.dir || o.lane !== car.lane) continue;
      if (o.progress <= car.progress) continue;
      if (o.progress > path.stopDist + 6) continue;
      const ahead = o.progress - o.length * 0.5 - GAP - car.length * 0.5;
      limit = Math.min(limit, ahead);
    }
    return limit;
  }

  function stopLimit(distToStop: number, speed: number, maxSpeed: number): number {
    if (distToStop <= 0.2) return 0;
    const need = (speed * speed) / (2 * BRAKE);
    if (distToStop < need + 1.35) return Math.min(maxSpeed, Math.max(0, distToStop * 0.9));
    return maxSpeed;
  }

  function stepCars(dt: number) {
    const desired = cars.map((car) => {
      const path = pathFor(car.dir, car.lane, car.turn);
      const front = car.progress + car.length * 0.5;
      const distToStop = path.stopDist - front;
      const head = heads[car.dir];
      const protectedGo = car.turn === "left" && lefts[car.dir] === "arrow";
      if (head === "red" && !protectedGo && car.progress < path.stopDist - 0.4) car.committed = false;
      const open = protectedGo || head === "green";
      const capProgress = queueProgress(car);
      const yielding = !protectedGo && car.turn === "left" && front < path.stopDist + 0.8 && oncomingThreat(car);

      if (!car.committed && distToStop > 0 && distToStop < 14 && head === "yellow" && car.speed > 2.2 && !yielding) {
        const need = (car.speed * car.speed) / (2 * BRAKE);
        if (need > distToStop - 0.3) car.committed = true;
      }
      if (!car.committed && open && !yielding && distToStop < 1.4) {
        car.committed = true;
      }

      let cap = car.maxSpeed;
      if (!car.committed) {
        const hold = !open || yielding;
        if (hold) {
          const room = capProgress - car.progress;
          cap = stopLimit(room, car.speed, car.maxSpeed);
        }
      }

      cap = Math.min(cap, followLimit(car));
      return { cap, capProgress };
    });

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const { cap, capProgress } = desired[i];
      if (car.speed < cap) car.speed = Math.min(cap, car.speed + ACCEL * dt);
      else car.speed = Math.max(cap, car.speed - BRAKE * dt);
      car.progress += car.speed * dt;

      const path = pathFor(car.dir, car.lane, car.turn);
      if (!car.committed && car.progress > capProgress) {
        car.progress = Math.max(0, capProgress);
        car.speed = 0;
      }
      const stillOpen = (car.turn === "left" && lefts[car.dir] === "arrow") || heads[car.dir] === "green";
      if (car.progress > path.stopDist + 1 && stillOpen) car.committed = true;

      const pose = poseAt(path, car.progress);
      car.x = pose.x;
      car.y = pose.y;
      car.heading = pose.heading;
    }

    for (let i = cars.length - 1; i >= 0; i--) {
      const car = cars[i];
      const path = pathFor(car.dir, car.lane, car.turn);
      if (car.progress >= path.length - 0.4) cars.splice(i, 1);
    }
  }

  function spawn(dt: number) {
    const cfg = DENSITY[density];
    spawnAcc += dt;
    if (spawnAcc < cfg.every || cars.length >= cfg.cap) return;
    spawnAcc = 0;
    const counts: Record<Dir, number> = { N: 0, E: 0, S: 0, W: 0 };
    for (const c of cars) counts[c.dir] += 1;
    let bestN = Infinity;
    for (const d of DIRS) bestN = Math.min(bestN, counts[d]);
    const ties = DIRS.filter((d) => counts[d] === bestN);
    const dir = Math.random() < 0.7 ? ties[Math.floor(Math.random() * ties.length)] : DIRS[Math.floor(Math.random() * 4)];
    const lanePrefer = Math.random() < 0.34 ? 2 : Math.random() < 0.5 ? 0 : 1;
    const lanes: (0 | 1 | 2)[] = [lanePrefer, 0, 1, 2];
    for (const lane of lanes) {
      const blocked = cars.some((c) => c.dir === dir && c.lane === lane && c.progress < 10);
      if (blocked) continue;
      const turn = pickTurn(lane);
      place(dir, lane, turn, Math.random() * 2, 4 + Math.random() * 3);
      return;
    }
  }

  seed();

  return {
    setPhase(next: Phase) {
      wanted = wantsFor(next);
      arrows = { N: "off", E: "off", S: "off", W: "off" };
    },
    toggleHead(dir: Dir) {
      wanted[dir] = wanted[dir] === "go" ? "stop" : "go";
    },
    toggleArrow(dir: Dir) {
      if (arrows[dir] === "arrow") {
        arrows[dir] = "off";
        return;
      }
      arrows[dir] = "arrow";
      wanted[OPPOSITE[dir]] = "stop";
    },
    setDensity(next: Density) {
      density = next;
    },
    tick(dt: number) {
      acc += Math.min(dt, 0.1);
      while (acc >= STEP) {
        stepSignal(STEP);
        stepCars(STEP);
        spawn(STEP);
        acc -= STEP;
      }
    },
    snapshot(): Snapshot {
      return {
        cars: cars.map((c) => ({
          x: c.x,
          y: c.y,
          heading: c.heading,
          length: c.length,
          width: c.width,
          color: c.color,
          roof: c.roof,
          kind: c.kind,
        })),
        heads: { ...heads },
        wanted: { ...wanted },
        arrows: { ...arrows },
        lefts: { ...lefts },
        arrowOn: Math.floor(Date.now() / 360) % 2 === 0,
        phase: phaseOf(wanted),
        count: cars.length,
      };
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
