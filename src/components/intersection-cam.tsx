import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowLeftRight, ArrowUpDown, Octagon } from "lucide-react";
import { drawScene } from "@/sim/draw";
import { createEngine, type Arrows, type Engine, type Heads, type Wants } from "@/sim/engine";
import type { Density, Dir, Lamp, Phase } from "@/sim/types";

const PHASES: { id: Phase; label: string; hint: string; icon: typeof ArrowUpDown }[] = [
  { id: "ns", label: "Fraser Hwy", hint: "North–south", icon: ArrowUpDown },
  { id: "ew", label: "Langley Bypass", hint: "East–west", icon: ArrowLeftRight },
  { id: "allred", label: "All red", hint: "Hold everyone", icon: Octagon },
];

const HEADS: { dir: Dir; label: string; hint: string }[] = [
  { dir: "N", label: "Northbound", hint: "Fraser Hwy" },
  { dir: "E", label: "Eastbound", hint: "Langley Bypass" },
  { dir: "S", label: "Southbound", hint: "Fraser Hwy" },
  { dir: "W", label: "Westbound", hint: "Langley Bypass" },
];

const DENSITIES: { id: Density; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "steady", label: "Steady" },
  { id: "heavy", label: "Heavy" },
];

const INITIAL_HEADS: Heads = { N: "green", S: "green", E: "red", W: "red" };
const INITIAL_WANTS: Wants = { N: "go", S: "go", E: "stop", W: "stop" };
const INITIAL_ARROWS: Arrows = { N: "off", E: "off", S: "off", W: "off" };

function statusLine(phase: Phase | "custom", heads: Heads): string {
  const amber = (Object.values(heads) as Lamp[]).some((lamp) => lamp === "yellow");
  if (amber) return phase === "custom" ? "Amber — manual change" : "Amber — clearing the box";
  if (phase === "ns") return "Fraser Hwy has green";
  if (phase === "ew") return "Langley Bypass has green";
  if (phase === "allred") return "All red";
  return "Manual signals";
}

export function IntersectionCam() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [density, setDensity] = useState<Density>("steady");
  const [phase, setPhaseState] = useState<Phase | "custom">("ns");
  const [heads, setHeads] = useState<Heads>(INITIAL_HEADS);
  const [wanted, setWanted] = useState<Wants>(INITIAL_WANTS);
  const [arrows, setArrows] = useState<Arrows>(INITIAL_ARROWS);
  const flashDelay = useRef<Partial<Record<Dir, string>>>({});
  const [count, setCount] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = createEngine();
    engineRef.current = engine;
    let frame = 0;
    let last = performance.now();
    let prev = "";

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      engine.tick(dt);
      const snap = engine.snapshot();
      const parent = canvas.parentElement;
      if (parent) {
        const rect = parent.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(2, Math.floor(rect.width * dpr));
        const h = Math.max(2, Math.floor(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) drawScene(ctx, w, h, snap);
      }
      const key = `${snap.phase}:${snap.count}:${HEADS.map((h) => snap.heads[h.dir] + snap.wanted[h.dir] + snap.arrows[h.dir]).join("")}`;
      if (key !== prev) {
        prev = key;
        setPhaseState(snap.phase);
        setHeads(snap.heads);
        setWanted(snap.wanted);
        setArrows(snap.arrows);
        setCount(snap.count);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const next = e.key === "1" ? "ns" : e.key === "2" ? "ew" : e.key === "3" ? "allred" : null;
      if (!next) return;
      engineRef.current?.setPhase(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const choosePhase = (next: Phase) => {
    engineRef.current?.setPhase(next);
  };
  const toggleHead = (dir: Dir) => {
    engineRef.current?.toggleHead(dir);
  };
  const chooseDensity = (next: Density) => {
    engineRef.current?.setDensity(next);
    setDensity(next);
  };
  const toggleArrow = (dir: Dir) => {
    flashDelay.current[dir] = `${-(Date.now() % 720)}ms`;
    engineRef.current?.toggleArrow(dir);
  };

  const live = statusLine(phase, heads);

  return (
    <main className="flex h-dvh min-h-0 flex-col bg-bg text-fg lg:flex-row">
      <section className="flex min-h-0 flex-1 flex-col p-3 sm:p-4">
        <div className="relative min-h-[52dvh] flex-1 overflow-hidden rounded-lg border border-line bg-bg lg:min-h-0">
          <canvas ref={canvasRef} className="block h-full w-full" aria-label="Overhead traffic camera of the intersection" />
        </div>
        <p className="mt-2 font-mono text-xs tracking-wide text-muted">OVERHEAD · DAYLIGHT · MANUAL SIGNAL</p>
      </section>

      <aside className="max-h-[42dvh] shrink-0 overflow-y-auto border-t border-line bg-surface lg:h-dvh lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l">
        <div className="flex flex-col gap-6 p-4">
          <header>
            <p className="font-mono text-xs tracking-widest text-amber">CAM 04</p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">Intersection Cam</h1>
            <p className="mt-1 text-sm text-muted">Fraser Hwy and Langley Bypass</p>
          </header>

          <section className="flex flex-col gap-2">
            <h2 className="font-mono text-xs tracking-widest text-muted">PHASE</h2>
            <div className="grid gap-2">
              {PHASES.map((item) => {
                const Icon = item.icon;
                const on = phase === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => choosePhase(item.id)}
                    className={
                      "flex min-h-11 items-center gap-3 rounded-md border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber " +
                      (on
                        ? "border-amber bg-amber text-on-accent"
                        : "border-line bg-bg text-fg hover:bg-surface-2")
                    }
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-medium">{item.label}</span>
                      <span className={on ? "text-xs text-on-accent" : "text-xs text-muted"}>{item.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-sm text-fg" aria-live="polite">
              {live}
            </p>
            <p className="text-xs text-muted">Keys 1, 2, and 3 switch the phase. Yellow clears before the next green.</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-mono text-xs tracking-widest text-muted">EACH LIGHT</h2>
            <div className="grid gap-2">
              {HEADS.map((item) => {
                const lamp = heads[item.dir];
                const called = wanted[item.dir] === "go";
                const arrow = arrows[item.dir] === "arrow";
                return (
                  <div key={item.dir} className="flex gap-2">
                    <button
                      type="button"
                      aria-pressed={called}
                      onClick={() => toggleHead(item.dir)}
                      className={
                        "flex min-h-11 flex-1 items-center gap-2 rounded-md border px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber " +
                        (called ? "border-go bg-bg text-fg" : "border-line bg-bg text-fg hover:bg-surface-2")
                      }
                    >
                      <LampDot lamp={lamp} />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-medium">{item.label}</span>
                        <span className="text-xs text-muted">{item.hint}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={arrow}
                      aria-label={`${item.label} protected left`}
                      onClick={() => toggleArrow(item.dir)}
                      className={
                        "flex min-h-11 min-w-11 items-center justify-center rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber " +
                        (arrow
                          ? "arrow-live"
                          : "border-line bg-bg text-fg hover:bg-surface-2")
                      }
                      style={arrow ? { animationDelay: flashDelay.current[item.dir] } : undefined}
                    >
                      <ArrowLeft className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted">Arrow is a protected left. Solid green yields to oncoming traffic.</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-mono text-xs tracking-widest text-muted">TRAFFIC</h2>
            <div className="grid grid-cols-3 gap-2">
              {DENSITIES.map((item) => {
                const on = density === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => chooseDensity(item.id)}
                    className={
                      "min-h-11 rounded-md border px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber " +
                      (on
                        ? "border-amber bg-amber text-on-accent"
                        : "border-line bg-bg text-fg hover:bg-surface-2")
                    }
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <p className="text-sm text-muted">{count} vehicles in the scene</p>
          </section>
        </div>
      </aside>
    </main>
  );
}

function LampDot({ lamp }: { lamp: Lamp }) {
  const tone = lamp === "green" ? "bg-go" : lamp === "yellow" ? "bg-amber" : "bg-stop";
  return <span className={"inline-block size-2.5 shrink-0 rounded-full " + tone} aria-hidden="true" />;
}