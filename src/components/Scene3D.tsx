"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Billboard,
  Cloud,
  Clouds,
  OrbitControls,
  Sky,
  Text,
  useGLTF,
} from "@react-three/drei";
import {
  ComponentRef,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";

export interface AwosPoint {
  wd?: number | null;
  ws?: number | null;
  vis?: number | null;
  sky?: string | null;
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
}

const RUNWAY_ROTATION_DEG = -40;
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
  const wdMid = mid?.wd ?? 40;
  const wsMid = mid?.ws ?? 0;
  const wd04 = site04?.wd ?? wdMid;
  const ws04 = site04?.ws ?? wsMid;
  const wd22 = site22?.wd ?? wdMid;
  const ws22 = site22?.ws ?? wsMid;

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
  if (speed < 5) return "#74b9ff";
  if (speed < 10) return "#55efc4";
  if (speed < 15) return "#ffeaa7";
  if (speed < 20) return "#fab1a0";
  return "#ff7675";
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
  windDir?: number | null;
  label: string;
}) {
  const windValue = typeof windDir === "number" ? windDir : 0;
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

// ANGIN 3D PARTIKEL
function Wind3DParticles({
  site04,
  mid,
  site22,
}: {
  site04?: AwosPoint;
  mid?: AwosPoint;
  site22?: AwosPoint;
}) {
  const count = 1500;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  const particles = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * 400,
        baseY: 2 + Math.random() * 6,
        z: (Math.random() - 0.5) * 400,
        speedFactor: 0.6 + Math.random() * 0.6,
      })),
    [count],
  );

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const { dir: curDir, speed: curSpeed } = sampleWind(
        p.x,
        p.z,
        site04,
        mid,
        site22,
      );

      const toRad = THREE.MathUtils.degToRad(curDir + 180);
      const velocity = Math.max(curSpeed, 1) * 1.5 * p.speedFactor * delta;

      p.x += Math.sin(toRad) * velocity;
      p.z -= Math.cos(toRad) * velocity;

      if (Math.abs(p.x) > 200 || Math.abs(p.z) > 200) {
        p.x = (Math.random() - 0.5) * 400;
        p.z = (Math.random() - 0.5) * 400;
      }

      dummy.position.set(p.x, p.baseY, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, colorObj.set(getWindColor(curSpeed)));
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <sphereGeometry args={[0.5, 8, 8]} />
      <meshStandardMaterial transparent opacity={0.6} roughness={0.5} />
    </instancedMesh>
  );
}

// GENERATOR AWAN
function RealisticClouds({ skyString }: { skyString: string }) {
  const str = (skyString || "").toUpperCase();

  const cloudData = useMemo(() => {
    let count = 0;
    if (str.includes("OVC") || str.includes("VV")) count = 25;
    else if (str.includes("BKN")) count = 15;
    else if (str.includes("SCT")) count = 8;
    else if (str.includes("FEW")) count = 4;

    return Array.from({ length: count }, () => ({
      x: (Math.random() - 0.5) * 400,
      y: 50 + Math.random() * 20,
      z: (Math.random() - 0.5) * 400,
      op: 0.5 + Math.random() * 0.4,
    }));
  }, [str]);

  if (cloudData.length === 0) return null;

  return (
    <Clouds material={THREE.MeshLambertMaterial}>
      {cloudData.map((c, i) => (
        <Cloud
          key={i}
          position={[c.x, c.y, c.z]}
          opacity={c.op}
          speed={0.2}
          bounds={[25, 15, 25]}
          color={str.includes("OVC") ? "#7f8c8d" : "#ffffff"}
        />
      ))}
    </Clouds>
  );
}

// EFEK PETIR
function LightningFX({ ltx }: { ltx: string }) {
  const str = (ltx || "").toUpperCase();
  const lightRef = useRef<THREE.PointLight>(null);

  const pos = useMemo<[number, number, number]>(() => {
    let x = 0;
    let z = 0;
    const dist = 350;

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

    return [x, 60, z];
  }, [str]);

  useFrame(() => {
    if (lightRef.current) {
      lightRef.current.intensity = Math.random() > 0.95 ? 15000 : 0;
    }
  });

  if (!str.includes("LTG")) return null;

  return (
    <group position={pos}>
      <pointLight ref={lightRef} color="#a29bfe" distance={500} decay={2} />
      <Clouds material={THREE.MeshLambertMaterial}>
        <Cloud
          opacity={0.9}
          speed={0.1}
          bounds={[30, 20, 30]}
          color="#2d3436"
        />
      </Clouds>
    </group>
  );
}

export default function Scene3D({
  awosData,
  resetCameraTrigger,
  hour,
  droneMode = false,
}: SceneProps) {
  const isNight = hour >= 18 || hour < 6;
  const isMorning = hour >= 6 && hour < 10;
  const isAfternoon = hour >= 15 && hour < 18;

  let sunPos: [number, number, number] = [0, 50, 0];
  if (isNight) sunPos = [0, -50, 0];
  else if (isMorning) sunPos = [150, 20, 150];
  else if (isAfternoon) sunPos = [-150, 20, -150];

  const minVis = Math.min(
    awosData?.site04?.vis ?? 10000,
    awosData?.site22?.vis ?? 10000,
  );

  let fogDensity = isNight ? 0.001 : 0.0003;
  if (minVis < 1000) fogDensity = 0.015;

  const ltxData =
    awosData?.mid?.ltx ?? awosData?.site04?.ltx ?? awosData?.site22?.ltx ?? "";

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
        <fogExp2
          attach="fog"
          args={[
            isNight ? "#0f172a" : minVis < 3000 ? "#bdc3c7" : "#87CEEB",
            fogDensity,
          ]}
        />

        <ambientLight intensity={0.8} />
        <directionalLight
          position={isNight ? [-50, 60, -50] : sunPos}
          intensity={isNight ? 0.4 : isAfternoon || isMorning ? 0.8 : 1.2}
          color={isNight ? "#b0c4de" : "#ffffff"}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />

        <Wind3DParticles
          site04={awosData?.site04}
          mid={awosData?.mid}
          site22={awosData?.site22}
        />
        <RealisticClouds skyString={awosData?.site04?.sky ?? "FEW"} />
        <LightningFX ltx={ltxData} />

        {/* TANAH */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[3000, 3000]} />
          <meshStandardMaterial color="#558b2f" roughness={0.8} />
        </mesh>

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
            <planeGeometry args={[0.5, 205]} />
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

          {/* TAXIWAY */}
          <mesh position={[12, 0.04, -10]} receiveShadow>
            <boxGeometry args={[12, 0.08, 6]} />
            <meshStandardMaterial color="#37474f" />
          </mesh>
          <mesh position={[12, 0.04, -105]} receiveShadow>
            <boxGeometry args={[12, 0.08, 6]} />
            <meshStandardMaterial color="#37474f" />
          </mesh>
          <mesh position={[24, 0.04, -57.5]} receiveShadow>
            <boxGeometry args={[12, 0.08, 100]} />
            <meshStandardMaterial color="#455a64" />
          </mesh>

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
              position={[48, 0.1, 15]}
              scale={0.3}
              rotationZDeg={90}
              label="PERTAMINA"
              labelY={5}
              fontSize={1.2}
              outlineColor="red"
            />
            <BuildingModel
              url="/fire_station_apt_pranoto.glb"
              position={[32, 0.1, 15]}
              scale={0.3}
              rotationZDeg={-90}
              label="FIRE STATION"
              labelY={5}
              fontSize={1.2}
            />
          </Suspense>

          {/* DANAU */}
          <group position={[45, 0.1, -5]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[10, 25]} />
              <meshStandardMaterial
                color="#3498db"
                roughness={0.1}
                metalness={0.8}
              />
            </mesh>
            <Billboard position={[0, 2, 0]}>
              <Text
                fontSize={1.8}
                color="white"
                outlineWidth={0.2}
                outlineColor="black"
              >
                LAKE
              </Text>
            </Billboard>
          </group>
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
