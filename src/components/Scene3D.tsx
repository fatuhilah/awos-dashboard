"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Billboard,
  Cloud,
  Clouds,
  Line,
  OrbitControls,
  Sky,
  Text,
  useGLTF,
} from "@react-three/drei";
import {
  ComponentRef,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";

export interface AwosPoint {
  wd?: number | string | null;
  ws?: number | string | null;
  vis?: number | string | null;
  sky?: string | null;
  pw?: string | null;
  rain?: number | string | null;
  ltx?: string | null;
}

export interface AwosData {
  site04?: AwosPoint;
  mid?: AwosPoint;
  site22?: AwosPoint;
}

interface SceneProps {
  awosData?: AwosData | null;
  resetCameraTrigger: number;
  hour: number;
  droneMode?: boolean;
  metarString?: string | null;
}

// True heading RWY 04 = 044.4° (RWY 22 = 224.4°)
const RUNWAY_04_TRUE_DEG = 44.4;
const RUNWAY_ROTATION_DEG = -RUNWAY_04_TRUE_DEG;
const RUNWAY_ROTATION_Y = THREE.MathUtils.degToRad(RUNWAY_ROTATION_DEG);
const SIN_RWY = Math.sin(RUNWAY_ROTATION_Y);
const COS_RWY = Math.cos(RUNWAY_ROTATION_Y);
const COMPASS_DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const MOVEMENT_KEYS = new Set([
  "KeyW",
  "KeyS",
  "KeyA",
  "KeyD",
  "Space",
  "ShiftLeft",
]);

function toFiniteNum(val: unknown): number | null {
  if (val === null || val === undefined || val === "" || val === "-") {
    return null;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/** Interpolasi sudut terpendek pada lingkaran 0–360° */
function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

/** Hitung arah & kecepatan angin sesuai posisi terhadap sumbu runway */
function sampleWind(
  x: number,
  z: number,
  site04?: AwosPoint,
  mid?: AwosPoint,
  site22?: AwosPoint,
) {
  const wdMid = toFiniteNum(mid?.wd) ?? RUNWAY_04_TRUE_DEG;
  const wsMid = toFiniteNum(mid?.ws) ?? 0;
  const wd04 = toFiniteNum(site04?.wd) ?? wdMid;
  const ws04 = toFiniteNum(site04?.ws) ?? wsMid;
  const wd22 = toFiniteNum(site22?.wd) ?? wdMid;
  const ws22 = toFiniteNum(site22?.ws) ?? wsMid;

  // Proyeksi koordinat dunia ke sumbu lokal Z runway (04 = +Z, 22 = -Z)
  const localZ = x * SIN_RWY + z * COS_RWY;

  if (localZ > 0) {
    const f = Math.min(localZ / 110, 1);
    return {
      dir: lerpAngle(wdMid, wd04, f),
      speed: THREE.MathUtils.lerp(wsMid, ws04, f),
    };
  }

  const f = Math.min(-localZ / 110, 1);
  return {
    dir: lerpAngle(wdMid, wd22, f),
    speed: THREE.MathUtils.lerp(wsMid, ws22, f),
  };
}

function getWindColor(speed: number): string {
  if (speed < 5) return "#74b9ff"; // < 5 kt
  if (speed <= 10) return "#55efc4"; // 5 - 10 kt
  if (speed <= 15) return "#ffeaa7"; // 11 - 15 kt
  if (speed <= 20) return "#ff9f43"; // 16 - 20 kt
  if (speed <= 25) return "#ff5252"; // 21 - 25 kt
  return "#d946ef"; // > 25 kt
}

function fixGLB(scene: THREE.Group): THREE.Group {
  const clone = scene.clone(true);
  clone.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach((mat) => {
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.metalness = 0.1;
          mat.roughness = 0.8;
          mat.needsUpdate = true;
        }
      });
    }
  });
  return clone;
}

function CameraController({ resetTrigger }: { resetTrigger: number }) {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);

  useEffect(() => {
    camera.position.set(0, 80, 150);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [resetTrigger, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      enableZoom
      maxPolarAngle={Math.PI / 2 - 0.02}
      minDistance={10}
      maxDistance={800}
    />
  );
}

function CompassHUD() {
  const { camera } = useThree();
  const dirRef = useRef(new THREE.Vector3());
  const hudRef = useRef<HTMLElement | null>(null);
  const lastTextRef = useRef("");

  useEffect(() => {
    hudRef.current = document.getElementById("compass-hud");
  }, []);

  useFrame(() => {
    if (!hudRef.current) return;

    camera.getWorldDirection(dirRef.current);
    let angle =
      Math.atan2(dirRef.current.x, -dirRef.current.z) * (180 / Math.PI);
    if (angle < 0) angle += 360;

    const roundedAngle = Math.round(angle);
    const dirIndex = Math.round(angle / 45) % 8;
    const displayAngle = roundedAngle === 0 ? 360 : roundedAngle;
    const text = `Arah: ${displayAngle}° (${COMPASS_DIRECTIONS[dirIndex]})`;

    if (text !== lastTextRef.current) {
      hudRef.current.innerText = text;
      lastTextRef.current = text;
    }
  });

  return null;
}

/** Simpan status tombol di ref (tanpa re-render tiap ketikan) + state khusus isMoving */
function useKeyboard() {
  const keysRef = useRef<Record<string, boolean>>({});
  const [isMoving, setIsMoving] = useState(false);

  useEffect(() => {
    const syncMoving = () => {
      const moving = Array.from(MOVEMENT_KEYS).some(
        (code) => keysRef.current[code],
      );
      setIsMoving((prev) => (prev === moving ? prev : moving));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      keysRef.current[e.code] = true;
      if (MOVEMENT_KEYS.has(e.code)) syncMoving();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
      if (MOVEMENT_KEYS.has(e.code)) syncMoving();
    };

    const onBlur = () => {
      keysRef.current = {};
      setIsMoving(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  return { keysRef, isMoving };
}

function DroneInspector({ awosData }: { awosData?: AwosData | null }) {
  const droneRef = useRef<THREE.Group>(null);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { keysRef, isMoving } = useKeyboard();
  const { camera } = useThree();
  const { scene } = useGLTF("/drone.glb");
  const droneModel = useMemo(() => scene.clone(true), [scene]);

  // Pre-alokasi vektor agar tidak membuat objek baru setiap frame
  const prevPosRef = useRef(new THREE.Vector3(0, 10, 80));
  const cameraOffsetRef = useRef(new THREE.Vector3());
  const targetCameraPosRef = useRef(new THREE.Vector3());
  const displacementRef = useRef(new THREE.Vector3());

  useEffect(() => {
    camera.position.set(0, 15, 100);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 10, 80);
      controlsRef.current.update();
    }
  }, [camera]);

  useFrame((_, delta) => {
    const drone = droneRef.current;
    if (!drone) return;

    const keys = keysRef.current;
    const speed = 40 * delta;
    const rotSpeed = 2 * delta;

    if (keys["KeyW"]) drone.translateZ(-speed);
    if (keys["KeyS"]) drone.translateZ(speed);
    if (keys["KeyA"]) drone.rotation.y += rotSpeed;
    if (keys["KeyD"]) drone.rotation.y -= rotSpeed;
    if (keys["Space"]) drone.position.y += speed;
    if (keys["ShiftLeft"]) drone.position.y -= speed;

    // Dorongan angin berdasarkan posisi terhadap runway
    const { dir: curDir, speed: curSpeed } = sampleWind(
      drone.position.x,
      drone.position.z,
      awosData?.site04,
      awosData?.mid,
      awosData?.site22,
    );

    if (curSpeed > 5) {
      const toRad = THREE.MathUtils.degToRad(curDir + 180);
      const pushForce =
        curSpeed * 0.5 * delta +
        (Math.random() - 0.5) * (curSpeed * 0.1 * delta);
      drone.position.x += Math.sin(toRad) * pushForce;
      drone.position.z -= Math.cos(toRad) * pushForce;
    }

    // Batas area terbang
    drone.position.y = THREE.MathUtils.clamp(drone.position.y, 1, 200);
    drone.position.x = THREE.MathUtils.clamp(drone.position.x, -600, 600);
    drone.position.z = THREE.MathUtils.clamp(drone.position.z, -600, 600);

    const dronePos = drone.position;

    if (isMoving) {
      const droneRot = drone.rotation.y;
      cameraOffsetRef.current.set(
        Math.sin(droneRot) * 15,
        8,
        Math.cos(droneRot) * 15,
      );
      targetCameraPosRef.current.copy(dronePos).add(cameraOffsetRef.current);
      camera.position.lerp(targetCameraPosRef.current, 0.1);
      camera.lookAt(dronePos);

      if (controlsRef.current) {
        controlsRef.current.target.copy(dronePos);
      }
    } else {
      displacementRef.current.copy(dronePos).sub(prevPosRef.current);
      camera.position.add(displacementRef.current);

      if (controlsRef.current) {
        controlsRef.current.target.copy(dronePos);
        controlsRef.current.update();
      }
    }

    prevPosRef.current.copy(dronePos);
  });

  return (
    <>
      <group ref={droneRef} position={[0, 10, 80]}>
        <primitive object={droneModel} scale={4} />
      </group>
      <OrbitControls
        ref={controlsRef}
        enabled={!isMoving}
        enablePan={false}
        minDistance={5}
        maxDistance={80}
        maxPolarAngle={Math.PI / 2 - 0.02}
      />
    </>
  );
}

// KOMPONEN GENERIK BANGUNAN GLB
interface BuildingModelProps {
  url: string;
  position: [number, number, number];
  scale: number;
  rotationZDeg?: number;
  label: string;
  labelY: number;
  fontSize?: number;
  outlineColor?: string;
}

function BuildingModel({
  url,
  position,
  scale,
  rotationZDeg = 0,
  label,
  labelY,
  fontSize = 1.8,
  outlineColor = "black",
}: BuildingModelProps) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => fixGLB(scene), [scene]);

  return (
    <group position={position}>
      <primitive
        object={model}
        scale={scale}
        rotation={[-Math.PI / 2, 0, THREE.MathUtils.degToRad(rotationZDeg)]}
      />
      <Billboard position={[0, labelY, 0]}>
        <Text
          fontSize={fontSize}
          color="white"
          outlineWidth={0.2}
          outlineColor={outlineColor}
        >
          {label}
        </Text>
      </Billboard>
    </group>
  );
}

// TOWER AWOS
function AwosTower({
  position,
  windDir,
  label,
}: {
  position: [number, number, number];
  windDir?: number | string | null;
  label: string;
}) {
  const windValue = toFiniteNum(windDir) ?? 0;
  const vaneRotationY = THREE.MathUtils.degToRad(180 - windValue);
  const finalRotation = vaneRotationY - RUNWAY_ROTATION_Y;

  return (
    <group position={position}>
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.5, 0.4, 1.5]} />
        <meshStandardMaterial color="#888888" />
      </mesh>
      <mesh position={[0, 4.7, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.3, 9, 4]} />
        <meshStandardMaterial color="#cccccc" wireframe />
      </mesh>
      <mesh position={[0, 9.2, 0]}>
        <boxGeometry args={[1.2, 0.05, 0.05]} />
        <meshStandardMaterial color="#333333" />
      </mesh>
      <group position={[0, 9.5, 0]} rotation={[0, finalRotation, 0]}>
        <mesh position={[0, 0, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.1, 0.4, 8]} />
          <meshStandardMaterial color="#e74c3c" />
        </mesh>
        <mesh position={[0, 0, -0.3]}>
          <boxGeometry args={[0.02, 0.2, 0.4]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
      </group>
      <Billboard position={[0, 11, 0]}>
        <Text
          fontSize={2}
          color="#ffffff"
          anchorY="bottom"
          outlineWidth={0.2}
          outlineColor="#000000"
        >
          {label}
        </Text>
      </Billboard>
    </group>
  );
}

// ANGIN 3D GAYA WINDY (WARNA SESUAI LEGENDA ANGIN)
function Wind3DParticles({
  site04,
  mid,
  site22,
}: {
  site04?: AwosPoint;
  mid?: AwosPoint;
  site22?: AwosPoint;
}) {
  const count = 1800;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const defaultColor = useMemo(() => new THREE.Color("#74b9ff"), []);

  // Geometri 2 bidang silang meruncing (kepala di -Z, ekor di +Z) agar terlihat dari atas & samping
  const streakGeometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const wHead = 0.5;
    const wTail = 0.16;

    const positions = new Float32Array([
      // Bidang Horizontal (XZ)
      -wTail,
      0,
      0.5,
      wTail,
      0,
      0.5,
      wHead,
      0,
      -0.5,
      -wHead,
      0,
      -0.5,
      // Bidang Vertikal (YZ)
      0,
      -wTail,
      0.5,
      0,
      wTail,
      0.5,
      0,
      wHead,
      -0.5,
      0,
      -wHead,
      -0.5,
    ]);

    const uvs = new Float32Array([
      0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0,
    ]);

    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    return geo;
  }, []);

  // Masker alpha murni putih agar warna instance 100% mengikuti hex getWindColor()
  const streakTexture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const gradX = ctx.createLinearGradient(0, 0, 128, 0);
    gradX.addColorStop(0.0, "rgba(255, 255, 255, 0.0)");
    gradX.addColorStop(0.5, "rgba(255, 255, 255, 0.38)");
    gradX.addColorStop(0.92, "rgba(255, 255, 255, 1.0)");
    gradX.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    ctx.fillStyle = gradX;
    ctx.fillRect(0, 0, 128, 32);

    ctx.globalCompositeOperation = "destination-in";
    const gradY = ctx.createLinearGradient(0, 0, 0, 32);
    gradY.addColorStop(0.0, "rgba(255, 255, 255, 0.0)");
    gradY.addColorStop(0.3, "rgba(255, 255, 255, 0.92)");
    gradY.addColorStop(0.5, "rgba(255, 255, 255, 1.0)");
    gradY.addColorStop(0.7, "rgba(255, 255, 255, 0.92)");
    gradY.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    ctx.fillStyle = gradY;
    ctx.fillRect(0, 0, 128, 32);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  const particles = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * 480,
        baseY: 1.8 + Math.random() * 8,
        z: (Math.random() - 0.5) * 480,
        speedFactor: 0.75 + Math.random() * 0.5,
        life: Math.random(),
        lifeSpeed: 0.22 + Math.random() * 0.2,
      })),
    [count],
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < count; i++) {
      mesh.setColorAt(i, defaultColor);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [count, defaultColor]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const dt = Math.min(delta, 0.05);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.life += dt * p.lifeSpeed;

      if (p.life >= 1 || Math.abs(p.x) > 250 || Math.abs(p.z) > 250) {
        p.x = (Math.random() - 0.5) * 480;
        p.z = (Math.random() - 0.5) * 480;
        p.baseY = 1.8 + Math.random() * 8;
        p.life = 0;
      }

      const { dir: curDir, speed: curSpeed } = sampleWind(
        p.x,
        p.z,
        site04,
        mid,
        site22,
      );

      const toRad = THREE.MathUtils.degToRad(curDir + 180);
      const velocity = Math.max(curSpeed, 1.5) * 2.2 * p.speedFactor * dt;

      p.x += Math.sin(toRad) * velocity;
      p.z -= Math.cos(toRad) * velocity;

      const fade = Math.sin(p.life * Math.PI);
      const streakLength =
        THREE.MathUtils.clamp(5 + curSpeed * 0.95, 5, 25) *
        (0.35 + 0.65 * fade);
      const thickness = (0.7 + Math.min(curSpeed, 20) * 0.025) * fade;

      dummy.position.set(p.x, p.baseY, p.z);
      dummy.rotation.set(0, -toRad, 0);
      dummy.scale.set(thickness, thickness, streakLength);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // 100% mengikuti warna legenda (< 5, 5 - 10, 11 - 15, 16 - 20, 21 - 25, > 25 kt)
      mesh.setColorAt(i, colorObj.set(getWindColor(curSpeed)));
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[streakGeometry, undefined, count]}
      frustumCulled={false}
    >
      <meshBasicMaterial
        map={streakTexture}
        transparent
        opacity={0.95}
        depthWrite={false}
        toneMapped={false}
        side={THREE.DoubleSide}
      />
    </instancedMesh>
  );
}

type ConvectiveSector =
  | "OTF"
  | "AREA"
  | "N"
  | "NE"
  | "E"
  | "SE"
  | "S"
  | "SW"
  | "W"
  | "NW";

interface ConvectiveCell {
  kind: "CB" | "TCU";
  sector: ConvectiveSector;
}

const SECTOR_VECTORS: Record<
  Exclude<ConvectiveSector, "OTF" | "AREA">,
  [number, number]
> = {
  N: [0, -1],
  NE: [0.707, -0.707],
  E: [1, 0],
  SE: [0.707, 0.707],
  S: [0, 1],
  SW: [-0.707, 0.707],
  W: [-1, 0],
  NW: [-0.707, -0.707],
};

// Helper ekstrak okta & tinggi cloud base (dalam feet) dari string AWOS
function parseAwosSky(skyStr: string) {
  const str = (skyStr || "").toUpperCase().trim();
  if (!str || /\b(NCD|CLR|SKC|CAVOK|NSC)\b/.test(str)) {
    return { cover: "CLEAR" as const, baseFeet: null as number | null };
  }

  let cover: "CLEAR" | "FEW" | "SCT" | "BKN" | "OVC" = "CLEAR";
  if (str.includes("OVC") || str.includes("VV")) cover = "OVC";
  else if (str.includes("BKN")) cover = "BKN";
  else if (str.includes("SCT")) cover = "SCT";
  else if (str.includes("FEW")) cover = "FEW";

  const heightMatch = str.match(/(?:FEW|SCT|BKN|OVC|VV)(\d{3})/);
  const baseFeet = heightMatch ? parseInt(heightMatch[1], 10) * 100 : null;

  return { cover, baseFeet };
}

// Parser CB / TCU dari sandi pokok METAR & bagian RMK (OTF, TO S, SW, AND N, IN AREA)
function parseMetarConvective(metarStr: string): ConvectiveCell[] {
  const clean = (metarStr || "").toUpperCase().replace(/=/g, "").trim();
  if (!clean) return [];

  const hasCb = /\bCB\b|(?:FEW|SCT|BKN|OVC)\d{3}CB\b/.test(clean);
  const hasTcu = /\bTCU\b|(?:FEW|SCT|BKN|OVC)\d{3}TCU\b/.test(clean);
  if (!hasCb && !hasTcu) return [];

  const kind: "CB" | "TCU" = hasCb ? "CB" : "TCU";
  const rmkMatch = clean.match(/\bRMK\b(.*)$/);
  const rmkText = rmkMatch ? rmkMatch[1] : "";

  if (rmkText) {
    // Ambil klausa setelah kata CB/TCU sampai ketemu kelompok sandi lain (MOV, SLP, T0..., Q...)
    const clauseMatch = rmkText.match(
      /\b(?:CB|TCU)\b([\s\S]*?)(?=\b(?:MOV|MOVG|MOVING|SLP\d{3}|T\d{8}|Q\d{4}|NOSIG|TEMPO|BECMG)\b|$)/,
    );
    // Jika RMK tidak menyebut CB/TCU sama sekali, jangan ambil arah dari remark lain
    if (!clauseMatch) return [{ kind, sector: "AREA" }];
    const clause = clauseMatch[1];

    const cells: ConvectiveCell[] = [];

    if (/\b(OTF|OVER\s+THE\s+FIELD|OVHD)\b/.test(clause)) {
      cells.push({ kind, sector: "OTF" });
    }

    if (/\b(IN\s+AREA|ALL\s+QUADRANTS|ALQDS)\b/.test(clause)) {
      cells.push({ kind, sector: "AREA" });
    }

    // Ekstrak semua arah mata angin (contoh: "TO S, SW, AND N" -> ["S", "SW", "N"])
    const dirMatches = clause.match(/\b(NE|NW|SE|SW|N|S|E|W)\b/g);
    if (dirMatches && dirMatches.length > 0) {
      const uniqueDirs = Array.from(new Set(dirMatches)) as Exclude<
        ConvectiveSector,
        "OTF" | "AREA"
      >[];
      uniqueDirs.forEach((dir) => cells.push({ kind, sector: dir }));
    }

    if (cells.length > 0) return cells;
  }

  // Fallback jika METAR melaporkan FEW018CB / SCT020TCU tanpa rincian arah di RMK
  return [{ kind, sector: "AREA" }];
}

// GENERATOR AWAN REALISTIS (LAPISAN AWOS + SEL KONVEKTIF CB/TCU DARI METAR RMK)
function RealisticClouds({
  skyString,
  metarString = "",
  isNight = false,
  windDirDeg = 44.4,
  windSpeedKt = 5,
}: {
  skyString: string;
  metarString?: string;
  isNight?: boolean;
  windDirDeg?: number;
  windSpeedKt?: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const { cover, baseFeet } = useMemo(
    () => parseAwosSky(skyString),
    [skyString],
  );
  const convectiveCells = useMemo(
    () => parseMetarConvective(metarString),
    [metarString],
  );

  const isOvercast = cover === "OVC";
  const isBroken = cover === "BKN";
  const isScattered = cover === "SCT";
  const isFew = cover === "FEW";

  const cloudData = useMemo(() => {
    const defaultBase = isOvercast ? 48 : isBroken ? 54 : 60;
    const baseAltitude =
      baseFeet !== null
        ? THREE.MathUtils.clamp(42 + (baseFeet / 1000) * 8, 46, 92)
        : defaultBase;

    // 1. Lapisan Awan Umum dari Sensor AWOS
    let count = 0;
    if (isOvercast) count = 26;
    else if (isBroken) count = 18;
    else if (isScattered) count = 10;
    else if (isFew) count = 5;

    const regularClouds = Array.from({ length: count }, (_, idx) => {
      const angle =
        (idx / Math.max(count, 1)) * Math.PI * 2 + Math.random() * 0.8;
      const radius = 35 + Math.random() * 210;
      const x = Math.cos(angle) * radius + (Math.random() - 0.5) * 80;
      const z = Math.sin(angle) * radius + (Math.random() - 0.5) * 80;
      const y = baseAltitude + Math.random() * 18;

      const widthX = 28 + Math.random() * 22;
      const heightY = 12 + Math.random() * 8;
      const depthZ = 28 + Math.random() * 22;

      const opacity = isOvercast
        ? 0.78 + Math.random() * 0.18
        : 0.52 + Math.random() * 0.3;
      const volume = 12 + Math.random() * 6;
      const segments = isOvercast ? 20 : 16;

      let color = "#ffffff";
      if (isNight) {
        color = isOvercast ? "#334155" : "#475569";
      } else if (isOvercast) {
        color = idx % 3 === 0 ? "#94a3b8" : "#cbd5e1";
      } else if (isBroken && idx % 4 === 0) {
        color = "#f1f5f9";
      }

      return {
        x,
        y,
        z,
        bounds: [widthX, heightY, depthZ] as [number, number, number],
        opacity,
        volume,
        segments,
        color,
      };
    });

    // 2. Gugusan Awan Konvektif Menjulang Tinggi (CB / TCU) berdasarkan METAR RMK
    const convectiveClouds: typeof regularClouds = [];

    const addConvectiveTower = (cx: number, cz: number, kind: "CB" | "TCU") => {
      // Tingkat 1: Dasar awan lebar & gelap
      convectiveClouds.push({
        x: cx,
        y: baseAltitude + 4,
        z: cz,
        bounds: [62, 18, 62],
        opacity: 0.9,
        volume: 24,
        segments: 18,
        color: isNight ? "#1e293b" : "#64748b",
      });

      // Tingkat 2: Badan tengah menara konvektif
      convectiveClouds.push({
        x: cx + 6,
        y: baseAltitude + 26,
        z: cz - 5,
        bounds: [50, 28, 50],
        opacity: 0.88,
        volume: 22,
        segments: 16,
        color: isNight ? "#334155" : "#94a3b8",
      });

      // Tingkat 3: Puncak kembang kol menjulang (TCU & CB)
      convectiveClouds.push({
        x: cx - 4,
        y: baseAltitude + 48,
        z: cz + 3,
        bounds: [46, 22, 46],
        opacity: 0.86,
        volume: 20,
        segments: 16,
        color: isNight ? "#475569" : "#cbd5e1",
      });

      // Tingkat 4: Puncak Anvil melebar tinggi (khusus CB)
      if (kind === "CB") {
        convectiveClouds.push({
          x: cx - 10,
          y: baseAltitude + 66,
          z: cz + 8,
          bounds: [84, 16, 76],
          opacity: 0.84,
          volume: 26,
          segments: 16,
          color: isNight ? "#64748b" : "#e2e8f0",
        });
      }
    };

    convectiveCells.forEach((cell, i) => {
      if (cell.sector === "OTF") {
        // Tepat di atas runway / aerodrome
        addConvectiveTower(0, 0, cell.kind);
      } else if (cell.sector === "AREA") {
        // Tersebar di 4 kuadran sekitar bandara
        const areaAngles = [0.6, 2.2, 3.8, 5.3];
        areaAngles.forEach((ang, idx) => {
          const dist = 235 + idx * 15;
          addConvectiveTower(
            Math.cos(ang) * dist,
            Math.sin(ang) * dist,
            cell.kind,
          );
        });
      } else {
        // Arah mata angin spesifik dari RMK (S, SW, N, dll.)
        const [vx, vz] = SECTOR_VECTORS[cell.sector];
        const dist = 265 + (i % 2) * 20;
        addConvectiveTower(vx * dist, vz * dist, cell.kind);
      }
    });

    return { regularClouds, convectiveClouds };
  }, [
    isOvercast,
    isBroken,
    isScattered,
    isFew,
    isNight,
    baseFeet,
    convectiveCells,
  ]);

  const { regularClouds, convectiveClouds } = cloudData;

  // Hanya awan lapisan umum yang bergeser perlahan searah angin permukaan
  useFrame((_, delta) => {
    const grp = groupRef.current;
    if (!grp || regularClouds.length === 0) return;

    const dt = Math.min(delta, 0.05);
    const toRad = THREE.MathUtils.degToRad(windDirDeg + 180);
    const driftSpeed = THREE.MathUtils.clamp(windSpeedKt, 1, 30) * 0.14 * dt;

    grp.position.x += Math.sin(toRad) * driftSpeed;
    grp.position.z -= Math.cos(toRad) * driftSpeed;

    if (Math.abs(grp.position.x) > 140 || Math.abs(grp.position.z) > 140) {
      grp.position.x = 0;
      grp.position.z = 0;
    }
  });

  if (regularClouds.length === 0 && convectiveClouds.length === 0) return null;

  return (
    <>
      {/* Lapisan awan umum dari AWOS (bergerak mengikuti angin) */}
      {regularClouds.length > 0 && (
        <group ref={groupRef}>
          <Clouds material={THREE.MeshBasicMaterial}>
            {regularClouds.map((c, i) => (
              <Cloud
                key={`reg-${i}`}
                seed={i + 1}
                position={[c.x, c.y, c.z]}
                opacity={c.opacity}
                speed={0.15}
                volume={c.volume}
                segments={c.segments}
                bounds={c.bounds}
                color={c.color}
              />
            ))}
          </Clouds>
        </group>
      )}

      {/* Sel CB / TCU dari METAR RMK (tetap terkunci di sektor arahnya) */}
      {convectiveClouds.length > 0 && (
        <Clouds material={THREE.MeshBasicMaterial}>
          {convectiveClouds.map((c, i) => (
            <Cloud
              key={`cb-${i}`}
              seed={100 + i}
              position={[c.x, c.y, c.z]}
              opacity={c.opacity}
              speed={0.08}
              volume={c.volume}
              segments={c.segments}
              bounds={c.bounds}
              color={c.color}
            />
          ))}
        </Clouds>
      )}
    </>
  );
}

// EFEK PETIR & SEL AWAN BADAI (CB)
function LightningFX({
  ltx,
  isNight = false,
}: {
  ltx: string;
  isNight?: boolean;
}) {
  const str = (ltx || "").toUpperCase();
  const lightRef = useRef<THREE.PointLight>(null);
  const boltGroupRef = useRef<THREE.Group>(null);
  const flashTimerRef = useRef(0);

  const pos = useMemo<[number, number, number]>(() => {
    let x = 0;
    let z = 0;
    const dist = 320;

    if (/\bNE\b/.test(str)) {
      x = dist;
      z = -dist;
    } else if (/\bNW\b/.test(str)) {
      x = -dist;
      z = -dist;
    } else if (/\bSE\b/.test(str)) {
      x = dist;
      z = dist;
    } else if (/\bSW\b/.test(str)) {
      x = -dist;
      z = dist;
    } else if (/\bN\b/.test(str)) {
      z = -dist;
    } else if (/\bS\b/.test(str)) {
      z = dist;
    } else if (/\bE\b/.test(str)) {
      x = dist;
    } else if (/\bW\b/.test(str)) {
      x = -dist;
    }

    return [x, 78, z];
  }, [str]);

  // Geometri garis sambaran petir zig-zag dari dasar awan menuju tanah
  const boltPaths = useMemo(() => {
    const createJaggedBolt = (offsetX: number, offsetZ: number) => {
      const pts: THREE.Vector3[] = [];
      const steps = 9;
      let curX = offsetX;
      let curZ = offsetZ;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = -10 - t * 68; // dari dasar awan sampai mendekati permukaan tanah
        if (i > 0) {
          curX += (Math.random() - 0.5) * 14;
          curZ += (Math.random() - 0.5) * 14;
        }
        pts.push(new THREE.Vector3(curX, y, curZ));
      }
      return pts;
    };

    return [createJaggedBolt(-8, 4), createJaggedBolt(12, -6)];
  }, []);

  useFrame((_, delta) => {
    const light = lightRef.current;
    const boltGroup = boltGroupRef.current;
    if (!light || !boltGroup) return;

    if (flashTimerRef.current > 0) {
      flashTimerRef.current -= delta;
      // Efek kedip ganda khas petir alami
      const flicker = Math.random() > 0.25 ? 1 : 0.15;
      light.intensity = 35000 * flicker;
      boltGroup.visible = flicker > 0.5;
    } else {
      light.intensity = 0;
      boltGroup.visible = false;
      // Picu sambaran acak tiap beberapa detik
      if (Math.random() < delta * 0.45) {
        flashTimerRef.current = 0.18 + Math.random() * 0.22;
      }
    }
  });

  if (!str.includes("LTG")) return null;

  return (
    <group position={pos}>
      {/* Cahaya kilatan di dalam awan */}
      <pointLight
        ref={lightRef}
        position={[0, -5, 0]}
        color="#c4b5fd"
        distance={650}
        decay={1.6}
      />

      {/* Sambaran kilat zig-zag */}
      <group ref={boltGroupRef} visible={false}>
        {boltPaths.map((pts, idx) => (
          <Line
            key={idx}
            points={pts}
            color="#e0e7ff"
            lineWidth={idx === 0 ? 3 : 2}
            toneMapped={false}
          />
        ))}
      </group>

      {/* Menara Cumulonimbus gelap khas badai petir */}
      <Clouds material={THREE.MeshBasicMaterial}>
        {/* Dasar awan hujan (paling gelap & pekat) */}
        <Cloud
          seed={11}
          position={[0, -8, 0]}
          opacity={0.96}
          speed={0.08}
          volume={26}
          segments={18}
          bounds={[65, 18, 65]}
          color={isNight ? "#0f172a" : "#1e293b"}
        />
        {/* Badan tengah menara konvektif */}
        <Cloud
          seed={22}
          position={[8, 14, -6]}
          opacity={0.94}
          speed={0.08}
          volume={24}
          segments={16}
          bounds={[55, 28, 55]}
          color={isNight ? "#1e293b" : "#334155"}
        />
        {/* Puncak menara */}
        <Cloud
          seed={33}
          position={[-6, 36, 4]}
          opacity={0.9}
          speed={0.06}
          volume={22}
          segments={16}
          bounds={[50, 22, 50]}
          color={isNight ? "#273449" : "#475569"}
        />
        {/* Puncak Anvil (tetap lebih gelap dari awan cuaca normal) */}
        <Cloud
          seed={44}
          position={[-12, 54, 8]}
          opacity={0.88}
          speed={0.05}
          volume={28}
          segments={16}
          bounds={[85, 16, 78]}
          color={isNight ? "#334155" : "#64748b"}
        />
      </Clouds>
    </group>
  );
}

// TANAH DENGAN TEKSTUR RUMPUT PROSEDURAL SEAMLESS
function GrassGround() {
  const { gl } = useThree();

  const { grassMap, grassBump } = useMemo(() => {
    if (typeof document === "undefined") {
      return { grassMap: null, grassBump: null };
    }

    const size = 512;

    // 1. Color Map Rumput Bandara (Seamless / Tileable)
    const cCanvas = document.createElement("canvas");
    cCanvas.width = size;
    cCanvas.height = size;
    const cCtx = cCanvas.getContext("2d");

    // 2. Bump Map Serat Rumput
    const bCanvas = document.createElement("canvas");
    bCanvas.width = size;
    bCanvas.height = size;
    const bCtx = bCanvas.getContext("2d");

    if (cCtx && bCtx) {
      cCtx.fillStyle = "#4d8028";
      cCtx.fillRect(0, 0, size, size);

      bCtx.fillStyle = "#808080";
      bCtx.fillRect(0, 0, size, size);

      // Bercak variasi rona rumput organik (digambar wrap-around agar sambungan mulus)
      const patchColors = [
        "rgba(96, 150, 52, 0.18)",
        "rgba(62, 107, 30, 0.18)",
        "rgba(112, 164, 62, 0.14)",
        "rgba(75, 122, 38, 0.16)",
      ];

      for (let i = 0; i < 160; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = 18 + Math.random() * 46;
        const col = patchColors[i % patchColors.length];

        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            const cx = x + ox;
            const cy = y + oy;
            if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) {
              continue;
            }
            const grad = cCtx.createRadialGradient(cx, cy, 2, cx, cy, r);
            grad.addColorStop(0, col);
            grad.addColorStop(1, "rgba(77, 128, 40, 0)");
            cCtx.fillStyle = grad;
            cCtx.beginPath();
            cCtx.arc(cx, cy, r, 0, Math.PI * 2);
            cCtx.fill();
          }
        }
      }

      // Helai-helai rumput halus pada Color Map & Bump Map
      const bladePalette = [
        "#5d9634",
        "#457422",
        "#68a33d",
        "#3c661d",
        "#73ad47",
      ];

      for (let i = 0; i < 9000; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const dx = (Math.random() - 0.5) * 3.2;
        const dy = -2.2 - Math.random() * 4.5;

        cCtx.strokeStyle = bladePalette[i % bladePalette.length];
        cCtx.lineWidth = 1;
        cCtx.beginPath();
        cCtx.moveTo(x, y);
        cCtx.lineTo(x + dx, y + dy);
        cCtx.stroke();

        bCtx.strokeStyle =
          i % 2 === 0 ? "rgba(235,235,235,0.4)" : "rgba(45,45,45,0.4)";
        bCtx.lineWidth = 1;
        bCtx.beginPath();
        bCtx.moveTo(x, y);
        bCtx.lineTo(x + dx, y + dy);
        bCtx.stroke();
      }
    }

    const maxAnisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());

    const colorTex = new THREE.CanvasTexture(cCanvas);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.wrapS = THREE.RepeatWrapping;
    colorTex.wrapT = THREE.RepeatWrapping;
    colorTex.repeat.set(110, 110);
    colorTex.anisotropy = maxAnisotropy;
    colorTex.needsUpdate = true;

    const bumpTex = new THREE.CanvasTexture(bCanvas);
    bumpTex.wrapS = THREE.RepeatWrapping;
    bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(110, 110);
    bumpTex.anisotropy = maxAnisotropy;
    bumpTex.needsUpdate = true;

    return { grassMap: colorTex, grassBump: bumpTex };
  }, [gl]);

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[3000, 3000]} />
      <meshStandardMaterial
        map={grassMap}
        bumpMap={grassBump}
        bumpScale={0.12}
        color={grassMap ? "#ffffff" : "#558b2f"}
        roughness={0.88}
        metalness={0.02}
      />
    </mesh>
  );
}

// DANAU ORGANIK DENGAN TEPIAN & RIAK AIR
function RealisticLake({
  position,
  label = "DANAU",
}: {
  position: [number, number, number];
  label?: string;
}) {
  const bumpTexRef = useRef<THREE.CanvasTexture | null>(null);

  // Bentuk kurva organik (menggantikan lingkaran kaku)
  const lakeGeometry = useMemo(() => {
    const pts = [
      new THREE.Vector2(0, 11.5),
      new THREE.Vector2(6.5, 9.5),
      new THREE.Vector2(10.5, 4.0),
      new THREE.Vector2(9.0, -3.5),
      new THREE.Vector2(11.0, -9.0),
      new THREE.Vector2(4.5, -12.5),
      new THREE.Vector2(-3.5, -11.0),
      new THREE.Vector2(-9.5, -6.5),
      new THREE.Vector2(-8.0, 0.5),
      new THREE.Vector2(-10.5, 6.5),
      new THREE.Vector2(-5.5, 10.8),
    ];

    const shape = new THREE.Shape();
    shape.moveTo(pts[0].x, pts[0].y);
    shape.splineThru([...pts.slice(1), pts[0]]);

    return new THREE.ShapeGeometry(shape, 36);
  }, []);

  // Tekstur riak air prosedural (ringan, tanpa asset eksternal)
  const rippleTexture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 90; i++) {
      const x = Math.random() * 128;
      const y = Math.random() * 128;
      const w = 10 + Math.random() * 22;
      const alpha = 0.12 + Math.random() * 0.2;
      ctx.strokeStyle =
        i % 2 === 0
          ? `rgba(255, 255, 255, ${alpha})`
          : `rgba(40, 40, 40, ${alpha})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + w * 0.5, y + 2.5, x + w, y);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.18, 0.18);
    bumpTexRef.current = tex;
    return tex;
  }, []);

  // Animasi pergerakan riak air perlahan
  useFrame((_, delta) => {
    if (bumpTexRef.current) {
      bumpTexRef.current.offset.x =
        (bumpTexRef.current.offset.x + delta * 0.03) % 1;
      bumpTexRef.current.offset.y =
        (bumpTexRef.current.offset.y + delta * 0.018) % 1;
    }
  });

  return (
    <group position={position}>
      {/* Lapisan 1: Tepian tanah / tanggul danau */}
      <mesh
        geometry={lakeGeometry}
        position={[0, 0.06, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[1.12, 1.1, 1]}
        receiveShadow
      >
        <meshStandardMaterial color="#8c7a65" roughness={0.95} />
      </mesh>

      {/* Lapisan 2: Air dangkal di pinggir + pantulan riak */}
      <mesh
        geometry={lakeGeometry}
        position={[0, 0.11, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          color="#2980b9"
          roughness={0.18}
          metalness={0.65}
          bumpMap={rippleTexture}
          bumpScale={0.15}
        />
      </mesh>

      {/* Lapisan 3: Inti air dalam di bagian tengah */}
      <mesh
        geometry={lakeGeometry}
        position={[0, 0.15, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[0.68, 0.68, 1]}
      >
        <meshStandardMaterial
          color="#164e63"
          transparent
          opacity={0.65}
          roughness={0.12}
          metalness={0.75}
          bumpMap={rippleTexture}
          bumpScale={0.1}
        />
      </mesh>

      <Billboard position={[0, 2.5, 0]}>
        <Text
          fontSize={1.8}
          color="white"
          outlineWidth={0.2}
          outlineColor="black"
        >
          {label}
        </Text>
      </Billboard>
    </group>
  );
}

// TAXIWAY, PARALLEL TWY, APRON & PAPI SESUAI PETA AIP WALS
function TaxiwayAndApronAIP() {
  const { taxiwayGeo, apronGeo, mainCenterPts, stubPts } = useMemo(() => {
    // Konversi koordinat grup runway (x, z) ke bidang 2D Shape (x, -z)
    const pt = (x: number, z: number) => new THREE.Vector2(x, -z);

    // 1. Poligon Utama: TWY A rata di ujung RWY 22 (z = -112.5 / y = 112.5)
    const outer = new THREE.Shape();
    outer.moveTo(5.0, 112.5); // Rata persis dengan ujung aspal RWY 22
    outer.lineTo(18.5, 112.5);
    // Tikungan luar TWY A menuju Apron (miring sesuai AIP)
    outer.quadraticCurveTo(22.2, 112.5, 23.5, 108.5);
    outer.lineTo(33.5, 98.5);
    outer.lineTo(33.5, 68.0);
    // Transisi APRON kembali ke Parallel TWY
    outer.lineTo(23.5, 68.0);
    outer.quadraticCurveTo(22.0, 68.0, 22.0, 66.5);
    // Cabang menuju Hangar Apron (di antara Tower & BMKG/MET)
    outer.lineTo(22.0, 40.5);
    outer.quadraticCurveTo(22.0, 39.5, 23.0, 39.5);
    outer.lineTo(33.0, 39.5);
    outer.lineTo(33.0, 36.5);
    outer.lineTo(23.0, 36.5);
    outer.quadraticCurveTo(22.0, 36.5, 22.0, 35.5);
    // Lanjut Parallel TWY ke tikungan luar TWY B
    outer.lineTo(22.0, 11.5);
    outer.quadraticCurveTo(22.0, 8.0, 18.5, 8.0);
    outer.lineTo(9.5, 8.0);
    outer.quadraticCurveTo(6.0, 8.0, 5.0, 5.0);
    outer.lineTo(5.0, 112.5);

    // Pulau rumput di antara Runway dan Parallel TWY
    const grassHole = new THREE.Path();
    grassHole.moveTo(6.05, 102.5); // Fillet dalam di belakang angka 22
    grassHole.lineTo(6.05, 15.2);
    grassHole.quadraticCurveTo(6.05, 12.4, 8.8, 12.4);
    grassHole.lineTo(16.2, 12.4);
    grassHole.quadraticCurveTo(18.0, 12.4, 18.0, 14.2);
    grassHole.lineTo(18.0, 104.0);
    grassHole.quadraticCurveTo(18.0, 106.5, 15.5, 106.5);
    grassHole.lineTo(8.8, 106.5);
    grassHole.quadraticCurveTo(6.05, 106.5, 6.05, 102.5);
    outer.holes.push(grassHole);

    // 2. Pelataran Beton APRON
    const apronShape = new THREE.Shape();
    apronShape.moveTo(21.5, 101.0);
    apronShape.lineTo(33.5, 98.5);
    apronShape.lineTo(33.5, 68.0);
    apronShape.lineTo(21.5, 68.0);
    apronShape.closePath();

    // 3. Garis Kuning Taxiway Centerline (masuk dari ujung threshold, tidak menabrak angka 22)
    const mainCenterPts: THREE.Vector3[] = [];
    const pushCurve = (
      target: THREE.Vector3[],
      p0: [number, number],
      p1: [number, number],
      p2: [number, number],
      steps = 10,
    ) => {
      const c = new THREE.QuadraticBezierCurve(pt(...p0), pt(...p1), pt(...p2));
      c.getPoints(steps).forEach((v) =>
        target.push(new THREE.Vector3(v.x, 0.09, -v.y)),
      );
    };

    pushCurve(mainCenterPts, [0, -103.5], [0, -109.5], [6.5, -109.5], 8);
    pushCurve(mainCenterPts, [6.5, -109.5], [20, -109.5], [20, -103.5], 10);
    mainCenterPts.push(new THREE.Vector3(20, 0.09, -14.5));
    pushCurve(mainCenterPts, [20, -14.5], [20, -10.2], [15, -10.2], 10);
    pushCurve(mainCenterPts, [15, -10.2], [0, -10.2], [0, -5.5], 8);

    // Garis cabang ke konektor Hangar Apron
    const stubPts: THREE.Vector3[] = [];
    pushCurve(stubPts, [20, -41.5], [20, -38], [23.5, -38], 8);
    stubPts.push(new THREE.Vector3(33, 0.09, -38));

    return {
      taxiwayGeo: new THREE.ShapeGeometry(outer, 28),
      apronGeo: new THREE.ShapeGeometry(apronShape, 8),
      mainCenterPts,
      stubPts,
    };
  }, []);

  return (
    <group>
      {/* Aspal Taxiway A, Parallel TWY & Taxiway B */}
      <mesh
        geometry={taxiwayGeo}
        position={[0, 0.06, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <meshStandardMaterial color="#37474f" roughness={0.85} />
      </mesh>

      {/* Pelataran Apron Utama */}
      <mesh
        geometry={apronGeo}
        position={[0, 0.07, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <meshStandardMaterial color="#546e7a" roughness={0.78} />
      </mesh>

      {/* Marka Parkir Pesawat (Stand Lines) di Apron */}
      {[-92, -83, -74].map((zPos) => (
        <mesh
          key={zPos}
          position={[27.5, 0.085, zPos]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[8.5, 0.25]} />
          <meshBasicMaterial color="#facc15" />
        </mesh>
      ))}

      {/* Marka Kuning Centerline Taxiway */}
      <Line points={mainCenterPts} color="#facc15" lineWidth={2} />
      <Line points={stubPts} color="#facc15" lineWidth={2} />

      {/* Blast Pad / Stopway Ujung THR RWY 22 */}
      <mesh position={[0, 0.045, -116.5]} receiveShadow>
        <boxGeometry args={[12, 0.09, 8]} />
        <meshStandardMaterial color="#2c3539" roughness={0.9} />
      </mesh>

      {/* 4 Lampu PAPI di Sisi Tenggara RWY 22 (2 Putih, 2 Merah) */}
      <group position={[9.2, 0.25, -84]}>
        {[0, 1.1, 2.2, 3.3].map((dx, idx) => (
          <mesh key={idx} position={[dx, 0, 0]}>
            <sphereGeometry args={[0.28, 10, 10]} />
            <meshBasicMaterial
              color={idx < 2 ? "#ffffff" : "#ef4444"}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Label Permukaan sesuai AIP: A, B, PARALLEL TWY, APRON */}
      <Text
        position={[25.5, 0.12, -109]}
        rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
        fontSize={2.4}
        color="#facc15"
      >
        A
      </Text>
      <Text
        position={[24.5, 0.12, -9.5]}
        rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
        fontSize={2.4}
        color="#facc15"
      >
        B
      </Text>
      <Text
        position={[28.5, 0.12, -83]}
        rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
        fontSize={2.6}
        color="#e2e8f0"
      >
        APRON
      </Text>
      <Text
        position={[15.5, 0.12, -52]}
        rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
        fontSize={1.8}
        color="#cbd5e1"
      >
        PARALLEL TWY
      </Text>
    </group>
  );
}

// BULAN SAAT MALAM (18:00 - 05:59 WITA)
function NightMoon({
  position,
  lowVisibility = false,
}: {
  position: [number, number, number];
  lowVisibility?: boolean;
}) {
  // Tekstur permukaan bulan (kawah halus) & halo cahaya tanpa file eksternal
  const { moonTex, glowTex } = useMemo(() => {
    if (typeof document === "undefined") {
      return { moonTex: null, glowTex: null };
    }

    // 1. Tekstur permukaan bulan
    const mCanvas = document.createElement("canvas");
    mCanvas.width = 256;
    mCanvas.height = 256;
    const mCtx = mCanvas.getContext("2d");
    if (mCtx) {
      const baseGrad = mCtx.createRadialGradient(110, 100, 20, 128, 128, 128);
      baseGrad.addColorStop(0, "#fffdf5");
      baseGrad.addColorStop(0.7, "#e2e8f0");
      baseGrad.addColorStop(1, "#cbd5e1");
      mCtx.fillStyle = baseGrad;
      mCtx.fillRect(0, 0, 256, 256);

      // Bercak maria / kawah bulan
      const craters = [
        { x: 90, y: 85, r: 34, a: 0.14 },
        { x: 155, y: 110, r: 42, a: 0.12 },
        { x: 120, y: 160, r: 28, a: 0.13 },
        { x: 70, y: 150, r: 20, a: 0.1 },
        { x: 175, y: 65, r: 18, a: 0.1 },
        { x: 140, y: 195, r: 15, a: 0.09 },
      ];
      for (const c of craters) {
        const cg = mCtx.createRadialGradient(c.x, c.y, 2, c.x, c.y, c.r);
        cg.addColorStop(0, `rgba(100, 116, 139, ${c.a})`);
        cg.addColorStop(1, "rgba(100, 116, 139, 0)");
        mCtx.fillStyle = cg;
        mCtx.beginPath();
        mCtx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        mCtx.fill();
      }
    }

    // 2. Tekstur halo pendaran cahaya bulan
    const gCanvas = document.createElement("canvas");
    gCanvas.width = 256;
    gCanvas.height = 256;
    const gCtx = gCanvas.getContext("2d");
    if (gCtx) {
      const glow = gCtx.createRadialGradient(128, 128, 16, 128, 128, 128);
      glow.addColorStop(0.0, "rgba(224, 242, 254, 0.85)");
      glow.addColorStop(0.28, "rgba(186, 230, 253, 0.32)");
      glow.addColorStop(0.65, "rgba(147, 197, 253, 0.08)");
      glow.addColorStop(1.0, "rgba(147, 197, 253, 0.0)");
      gCtx.fillStyle = glow;
      gCtx.fillRect(0, 0, 256, 256);
    }

    return {
      moonTex: new THREE.CanvasTexture(mCanvas),
      glowTex: new THREE.CanvasTexture(gCanvas),
    };
  }, []);

  // Redupkan sedikit jika visibilitas bandara sedang berkabut tebal (< 3000 m)
  const opacityScale = lowVisibility ? 0.35 : 1;

  return (
    <group position={position}>
      {/* Bola Bulan */}
      <mesh>
        <sphereGeometry args={[16, 32, 32]} />
        <meshBasicMaterial
          map={moonTex}
          color="#f8fafc"
          fog={false}
          toneMapped={false}
          transparent
          opacity={0.95 * opacityScale}
        />
      </mesh>

      {/* Halo Cahaya Bulan (selalu menghadap kamera) */}
      <Billboard>
        <mesh>
          <planeGeometry args={[95, 95]} />
          <meshBasicMaterial
            map={glowTex}
            transparent
            opacity={0.75 * opacityScale}
            depthWrite={false}
            fog={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </Billboard>
    </group>
  );
}

// EFEK HUJAN DINAMIS (BERDASARKAN KODE PW & SENSOR RAIN)
function RainFX({
  awosData,
  isNight = false,
}: {
  awosData?: AwosData | null;
  isNight?: boolean;
}) {
  const maxDrops = 2600;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const dirVec = useMemo(() => new THREE.Vector3(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  // Deteksi status & intensitas hujan murni dari kode PW (RWY 04 & RWY 22)
  const { isRaining, intensity } = useMemo(() => {
    const tokens = [awosData?.site04?.pw, awosData?.site22?.pw]
      .filter(Boolean)
      .flatMap((s) => String(s).toUpperCase().trim().split(/\s+/));

    // Abaikan kode vicinity (VC...) dan recent (RE...)
    const activeRainTokens = tokens.filter(
      (t) => !/^(VC|RE)/.test(t) && /^[+-]?(SH|TS)?(RA|DZ|RASN|DZRA)$/.test(t),
    );

    if (activeRainTokens.length === 0) {
      return { isRaining: false, intensity: 0 };
    }

    // 1 = Ringan (-RA, -SHRA, DZ), 2 = Sedang (RA, SHRA, TSRA, +DZ), 3 = Lebat (+RA, +SHRA, +TSRA)
    let level = 1;
    const hasHeavy = activeRainTokens.some(
      (t) => t.startsWith("+") && !t.includes("DZ"),
    );
    const hasModerate = activeRainTokens.some(
      (t) => (!t.startsWith("-") && !t.includes("DZ")) || t === "+DZ",
    );

    if (hasHeavy) {
      level = 3;
    } else if (hasModerate) {
      level = 2;
    }

    return { isRaining: true, intensity: level };
  }, [awosData]);

  const drops = useMemo(
    () =>
      Array.from({ length: maxDrops }, () => ({
        x: (Math.random() - 0.5) * 380,
        y: Math.random() * 85,
        z: (Math.random() - 0.5) * 380,
        fallSpeed: 55 + Math.random() * 25,
      })),
    [maxDrops],
  );

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh || !isRaining) return;

    const dt = Math.min(delta, 0.05);
    const activeCount =
      intensity === 3 ? maxDrops : intensity === 2 ? 1600 : 850;
    mesh.count = activeCount;

    // Ambil angin permukaan untuk kemiringan hujan
    const refWind = sampleWind(
      0,
      0,
      awosData?.site04,
      awosData?.mid,
      awosData?.site22,
    );
    const toRad = THREE.MathUtils.degToRad(refWind.dir + 180);
    const windPush = Math.min(refWind.speed, 35) * 1.15;
    const vx = Math.sin(toRad) * windPush;
    const vz = -Math.cos(toRad) * windPush;

    for (let i = 0; i < activeCount; i++) {
      const d = drops[i];
      const vy = -d.fallSpeed * (intensity === 3 ? 1.2 : 1);

      d.x += vx * dt;
      d.y += vy * dt;
      d.z += vz * dt;

      if (d.y < 0 || Math.abs(d.x) > 195 || Math.abs(d.z) > 195) {
        d.x = (Math.random() - 0.5) * 380;
        d.y = 65 + Math.random() * 25;
        d.z = (Math.random() - 0.5) * 380;
      }

      // Arahkan kemiringan garis tetesan sesuai vektor jatuh + angin
      dirVec.set(vx, vy, vz).normalize();
      quat.setFromUnitVectors(upVec, dirVec);

      dummy.position.set(d.x, d.y, d.z);
      dummy.quaternion.copy(quat);
      const streakScaleY =
        intensity === 3 ? 1.35 : intensity === 2 ? 1.05 : 0.8;
      dummy.scale.set(1, streakScaleY, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  if (!isRaining) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, maxDrops]}
      frustumCulled={false}
    >
      <cylinderGeometry args={[0.04, 0.04, 2.2, 4]} />
      <meshBasicMaterial
        color={isNight ? "#93c5fd" : "#e0f2fe"}
        transparent
        opacity={isNight ? 0.55 : 0.48}
        depthWrite={false}
      />
    </instancedMesh>
  );
}

export default function Scene3D({
  awosData,
  resetCameraTrigger,
  hour,
  droneMode = false,
  metarString,
}: SceneProps) {
  const isNight = hour >= 18 || hour < 6;
  const isMorning = hour >= 6 && hour < 10;
  const isAfternoon = hour >= 15 && hour < 18;

  let sunPos: [number, number, number] = [0, 50, 0];
  if (isNight) sunPos = [0, -50, 0];
  else if (isMorning) sunPos = [150, 20, 150];
  else if (isAfternoon) sunPos = [-150, 20, -150];

  // Posisi dinamis bulan sepanjang malam (18:00 Timur -> 00:00 Atas -> 06:00 Barat)
  const nightProgress = hour >= 18 ? (hour - 18) / 12 : (hour + 6) / 12;
  const moonAngle = nightProgress * Math.PI;
  const moonPos: [number, number, number] = [
    Math.cos(moonAngle) * 380,
    Math.max(75, Math.sin(moonAngle) * 260),
    -220,
  ];

  const minVis = Math.min(
    toFiniteNum(awosData?.site04?.vis) ?? 10000,
    toFiniteNum(awosData?.site22?.vis) ?? 10000,
  );

  let fogDensity = isNight ? 0.001 : 0.0003;
  if (minVis < 1000) fogDensity = 0.015;

  const ltxData =
    awosData?.mid?.ltx ?? awosData?.site04?.ltx ?? awosData?.site22?.ltx ?? "";

  const skyString = awosData?.site04?.sky || awosData?.site22?.sky || "FEW";
  const refWind = sampleWind(
    0,
    0,
    awosData?.site04,
    awosData?.mid,
    awosData?.site22,
  );

  return (
    <div className="absolute inset-0 z-0">
      <Canvas shadows camera={{ position: [0, 80, 150], fov: 50 }}>
        {!droneMode && <CameraController resetTrigger={resetCameraTrigger} />}
        {droneMode && (
          <Suspense fallback={null}>
            <DroneInspector awosData={awosData} />
          </Suspense>
        )}

        <CompassHUD />

        <Sky
          sunPosition={sunPos}
          turbidity={minVis < 3000 ? 15 : 2}
          rayleigh={isNight ? 0.1 : 2}
        />
        {isNight && (
          <NightMoon position={moonPos} lowVisibility={minVis < 3000} />
        )}
        <fogExp2
          attach="fog"
          args={[
            isNight ? "#0f172a" : minVis < 3000 ? "#bdc3c7" : "#87CEEB",
            fogDensity,
          ]}
        />

        <ambientLight intensity={isNight ? 0.45 : 0.8} />
        <directionalLight
          position={
            isNight
              ? [moonPos[0] * 0.35, moonPos[1] * 0.45, moonPos[2] * 0.35]
              : sunPos
          }
          intensity={isNight ? 0.55 : isAfternoon || isMorning ? 0.8 : 1.2}
          color={isNight ? "#bfdbfe" : "#ffffff"}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />

        <Wind3DParticles
          site04={awosData?.site04}
          mid={awosData?.mid}
          site22={awosData?.site22}
        />
        <RealisticClouds
          skyString={skyString}
          metarString={metarString ?? ""}
          isNight={isNight}
          windDirDeg={refWind.dir}
          windSpeedKt={refWind.speed}
        />
        <RainFX awosData={awosData} isNight={isNight} />
        <LightningFX ltx={ltxData} isNight={isNight} />

        {/* TANAH BERTEKSTUR RUMPUT */}
        <GrassGround />

        <group rotation={[0, RUNWAY_ROTATION_Y, 0]}>
          {/* GUNUNG 300m di NW */}
          <group position={[-300, 0, 0]}>
            <mesh position={[0, 15, -120]}>
              <coneGeometry args={[120, 30, 32]} />
              <meshStandardMaterial color="#2e5a1c" />
            </mesh>
            <mesh position={[20, 15, 0]}>
              <coneGeometry args={[140, 30, 32]} />
              <meshStandardMaterial color="#386b24" />
            </mesh>
            <mesh position={[-10, 15, 120]}>
              <coneGeometry args={[100, 30, 32]} />
              <meshStandardMaterial color="#254b17" />
            </mesh>
          </group>

          {/* RUNWAY */}
          <mesh position={[0, 0.05, 0]} receiveShadow>
            <boxGeometry args={[12, 0.1, 225]} />
            <meshStandardMaterial color="#212121" />
          </mesh>
          <mesh position={[0, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.5, 182]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <Text
            position={[0, 0.12, 98]}
            rotation={[-Math.PI / 2, 0, Math.PI]}
            fontSize={6}
            color="#ffffff"
          >
            04
          </Text>
          <Text
            position={[0, 0.12, -98]}
            rotation={[-Math.PI / 2, 0, 0]}
            fontSize={6}
            color="#ffffff"
          >
            22
          </Text>

          {isNight && (
            <group>
              {Array.from({ length: 20 }).map((_, i) => (
                <mesh key={`L${i}`} position={[6.5, 0.2, -100 + i * 10]}>
                  <sphereGeometry args={[0.4]} />
                  <meshBasicMaterial color="#ffc107" />
                </mesh>
              ))}
              {Array.from({ length: 20 }).map((_, i) => (
                <mesh key={`R${i}`} position={[-6.5, 0.2, -100 + i * 10]}>
                  <sphereGeometry args={[0.4]} />
                  <meshBasicMaterial color="#ffc107" />
                </mesh>
              ))}
            </group>
          )}

          {/* SENSOR AWOS */}
          <AwosTower
            position={[-16, 0, -95]}
            windDir={awosData?.site22?.wd}
            label="AWOS 22"
          />
          <AwosTower
            position={[16, 0, 0]}
            windDir={awosData?.mid?.wd}
            label="AWOS MID"
          />
          <AwosTower
            position={[16, 0, 95]}
            windDir={awosData?.site04?.wd}
            label="AWOS 04"
          />

          {/* TAXIWAY & APRON SESUAI AIP */}
          <TaxiwayAndApronAIP />

          {/* CUSTOM GLB MODELS */}
          <Suspense fallback={null}>
            <BuildingModel
              url="/terminal_bandara_apt_pranoto.glb"
              position={[40, -0.1, -90]}
              scale={0.4}
              rotationZDeg={-90}
              label="TERMINAL"
              labelY={10}
              fontSize={2}
            />
            <BuildingModel
              url="/tower_atc_model.glb"
              position={[40, 0, -45]}
              scale={1.1}
              rotationZDeg={0}
              label="TOWER"
              labelY={14}
              fontSize={1.8}
            />
            <BuildingModel
              url="/kantor_bmkg_apt_pranoto.glb"
              position={[40, 0.1, -30]}
              scale={0.4}
              rotationZDeg={90}
              label="BMKG"
              labelY={5}
              fontSize={1.8}
            />
            <BuildingModel
              url="/pertamina_apt_pranoto.glb"
              position={[48, 0.1, 17]}
              scale={0.3}
              rotationZDeg={90}
              label="PERTAMINA"
              labelY={5}
              fontSize={1.2}
              outlineColor="red"
            />
            <BuildingModel
              url="/fire_station_apt_pranoto.glb"
              position={[32, 0.1, 17]}
              scale={0.3}
              rotationZDeg={-90}
              label="FIRE STATION"
              labelY={5}
              fontSize={1.2}
            />
          </Suspense>

          {/* DANAU */}
          <RealisticLake position={[45, 0, -5]} label="LAKE" />
        </group>
      </Canvas>
    </div>
  );
}

// Pre-load all GLB models
useGLTF.preload("/drone.glb");
useGLTF.preload("/terminal_bandara_apt_pranoto.glb");
useGLTF.preload("/tower_atc_model.glb");
useGLTF.preload("/kantor_bmkg_apt_pranoto.glb");
useGLTF.preload("/pertamina_apt_pranoto.glb");
useGLTF.preload("/fire_station_apt_pranoto.glb");
