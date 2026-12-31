import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Dir, Lamp } from "@/sim/types";
import type { LeftLamp, Snapshot } from "@/sim/engine";

const base = import.meta.env.BASE_URL;
const ROAD = `${base}models/road_hd.glb`;
const BALL = `${base}models/signal-ball.glb`;
const LEFT = `${base}models/signal-left.glb`;

const CORNERS: { dir: Dir; rot: number; sx: number; sz: number }[] = [
  { dir: "N", rot: Math.PI, sx: 1, sz: 1 },
  { dir: "S", rot: 0, sx: -1, sz: -1 },
  { dir: "E", rot: -Math.PI / 2, sx: 1, sz: -1 },
  { dir: "W", rot: Math.PI / 2, sx: -1, sz: 1 },
];

function findGroup(root: THREE.Object3D, id: string) {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found || obj.children.length === 0) return;
    if (obj.name.replace(/\W/g, "").includes(id)) found = obj;
  });
  return found;
}

function paintHead(root: THREE.Object3D, lit: "red" | "yellow" | "green" | "off") {
  const glow = {
    red: new THREE.Color("#ff2a1c"),
    yellow: new THREE.Color("#ffb000"),
    green: new THREE.Color("#1ed760"),
    off: new THREE.Color("#000000"),
  }[lit];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const key = mesh.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const role: "red" | "yellow" | "green" | "off" | "body" = key.includes("off")
      ? "off"
      : key.includes("redon") || key.includes("redmask")
        ? "red"
        : key.includes("amberon") || key.includes("yellowmask")
          ? "yellow"
          : key.includes("greenon") || key.includes("greenmask")
            ? "green"
            : "body";
    if (role === "body") {
      if (key.includes("visor")) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = list.map((src) => {
        const mat = src.clone() as THREE.MeshStandardMaterial;
        if ("color" in mat && mat.color && mat.color.r < 0.08 && mat.color.g < 0.08 && mat.color.b < 0.08) {
          mat.color = new THREE.Color("#8b9198");
          if ("metalness" in mat) mat.metalness = 0.45;
          if ("roughness" in mat) mat.roughness = 0.42;
        }
        return mat;
      });
      mesh.material = next.length === 1 ? next[0]! : next;
      return;
    }
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = list.map((src) => {
      const mat = src.clone() as THREE.MeshStandardMaterial;
      const on = role === lit && lit !== "off";
      if ("emissive" in mat) {
        mat.emissive = on ? glow.clone() : new THREE.Color("#000000");
        mat.emissiveIntensity = on ? 4 : 0;
        mat.color = new THREE.Color(on ? "#2a2a2a" : "#101010");
      } else if ("color" in mat) {
        (mat as unknown as THREE.MeshBasicMaterial).color = on ? glow.clone() : new THREE.Color("#101010");
      }
      mat.toneMapped = false;
      return mat;
    });
    mesh.material = next.length === 1 ? next[0]! : next;
  });
}

function centered(node: THREE.Object3D, lit: "red" | "yellow" | "green" | "off", headH: number) {
  const wrap = new THREE.Group();
  const clone = node.clone(true);
  paintHead(clone, lit);
  wrap.add(clone);
  wrap.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrap);
  const center = box.getCenter(new THREE.Vector3());
  wrap.worldToLocal(center);
  clone.position.sub(center);
  const height = box.getSize(new THREE.Vector3()).y || 1;
  wrap.scale.setScalar(headH / height);
  return wrap;
}

function makePole(poleH: number) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: "#d5d8dc", metalness: 0.35, roughness: 0.45 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(poleH * 0.045, poleH * 0.055, poleH, 12), metal);
  shaft.position.y = poleH / 2;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(poleH * 0.045, poleH * 0.045, poleH * 0.03, 12), metal);
  cap.position.y = poleH;
  group.add(shaft, cap);
  return group;
}

function applyLamps(pole: THREE.Object3D, lamp: Lamp, left: LeftLamp, arrowOn: boolean) {
  const show = (name: string, on: boolean) => {
    const obj = pole.getObjectByName(name);
    if (obj) obj.visible = on;
  };
  show("ball-red", lamp === "red");
  show("ball-yellow", lamp === "yellow");
  show("ball-green", lamp === "green");
  show("left-red", left === "red");
  show("left-yellow", left === "yellow");
  show("left-green", left === "arrow" && arrowOn);
  show("left-off", left === "arrow" && !arrowOn);
}

export function RoadIntersection({ snapRef }: { snapRef: RefObject<Snapshot | null> }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#8fa36a");
    scene.fog = new THREE.Fog("#8fa36a", 140, 420);

    const camera = new THREE.PerspectiveCamera(46, 1, 0.05, 2000);
    camera.position.set(70, 48, 78);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 2, 0);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.48;

    scene.add(new THREE.HemisphereLight("#f4f1e6", "#66784c", 1.15));
    const sun = new THREE.DirectionalLight("#fff4dd", 1.6);
    sun.position.set(80, 140, 40);
    scene.add(sun);

    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800),
      new THREE.MeshStandardMaterial({ color: "#6d7d52", roughness: 1 }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.4;
    scene.add(grass);

    const poles = new Map<Dir, THREE.Object3D>();
    const loader = new GLTFLoader();
    let dead = false;

    Promise.all([loader.loadAsync(ROAD), loader.loadAsync(BALL), loader.loadAsync(LEFT)])
      .then(([roadGltf, ballGltf, leftGltf]) => {
        if (dead) return;
        const ns = roadGltf.scene;
        ns.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(ns);
        const center = box.getCenter(new THREE.Vector3());
        ns.position.sub(center);
        ns.updateMatrixWorld(true);
        const fitted = new THREE.Box3().setFromObject(ns);
        const roadW = Math.max(fitted.getSize(new THREE.Vector3()).x, 1);
        const roadY = fitted.max.y;
        const lane = roadW / 6;
        const poleH = lane * 2.15;
        const headH = lane * 0.85;
        const corner = roadW / 2 + lane * 0.55;

        const ew = ns.clone(true);
        ew.rotation.y = Math.PI / 2;
        scene.add(ns, ew);

        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(roadW * 1.02, 0.08, roadW * 1.02),
          new THREE.MeshStandardMaterial({ color: "#4a5056", roughness: 0.94 }),
        );
        pad.position.y = roadY + 0.03;
        scene.add(pad);

        grass.position.y = fitted.min.y - 0.08;
        scene.fog = new THREE.Fog("#8fa36a", roadW * 4, roadW * 18);
        camera.position.set(roadW * 1.2, roadW * 0.72, -roadW * 1.32);
        controls.target.set(0, poleH * 0.45, 0);
        controls.maxDistance = roadW * 14;
        controls.minDistance = roadW * 0.4;
        controls.update();

        const ballRed = findGroup(ballGltf.scene, "Cylinder299");
        const ballYellow = findGroup(ballGltf.scene, "Cylinder313");
        const ballGreen = findGroup(ballGltf.scene, "Cylinder315");
        const leftGreen = findGroup(leftGltf.scene, "Cylinder136");
        const leftYellow = findGroup(leftGltf.scene, "Cylinder241");
        const leftRed = findGroup(leftGltf.scene, "Cylinder247");
        const leftOff = findGroup(leftGltf.scene, "Cylinder255");
        if (!ballRed || !ballYellow || !ballGreen || !leftGreen || !leftYellow || !leftRed || !leftOff) {
          console.error("signal heads missing");
          return;
        }

        const mount = new THREE.Group();
        const parts: [string, THREE.Object3D, "red" | "yellow" | "green" | "off"][] = [
          ["ball-red", ballRed, "red"],
          ["ball-yellow", ballYellow, "yellow"],
          ["ball-green", ballGreen, "green"],
          ["left-green", leftGreen, "green"],
          ["left-yellow", leftYellow, "yellow"],
          ["left-red", leftRed, "red"],
          ["left-off", leftOff, "off"],
        ];
        for (const [name, node, lit] of parts) {
          const head = centered(node, lit, headH);
          head.name = name;
          const side = name.startsWith("left") ? -headH * 1.35 : 0;
          head.position.set(side, poleH + headH * 0.15, headH * 0.35);
          head.visible = false;
          mount.add(head);
        }

        for (const spec of CORNERS) {
          const pole = makePole(poleH);
          pole.add(mount.clone(true));
          pole.position.set(spec.sx * corner, 0, spec.sz * corner);
          pole.rotation.y = spec.rot;
          scene.add(pole);
          poles.set(spec.dir, pole);
        }
      })
      .catch((err) => console.error("intersection assets failed", err));

    const resize = () => {
      const w = Math.max(2, host.clientWidth);
      const h = Math.max(2, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    let frame = 0;
    const loop = () => {
      const snap = snapRef.current;
      if (snap && poles.size === 4) {
        for (const dir of ["N", "E", "S", "W"] as Dir[]) {
          const pole = poles.get(dir);
          if (pole) applyLamps(pole, snap.heads[dir], snap.lefts[dir], snap.arrowOn);
        }
      }
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [snapRef]);

  return <div ref={hostRef} className="h-full w-full" aria-label="3D intersection with signals" />;
}
