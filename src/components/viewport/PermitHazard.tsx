import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { HAZARD_COLOR, hasExclusionBuffer } from "@/lib/hazards";
import type { PermitVisual } from "@/lib/types";
import { FireBlanket, SparkDrop } from "./SparkDrop";
import { type PlantSize, reducedMotion, toScene, type Vec3 } from "./space";
import { VaporPlume } from "./VaporPlume";

interface PermitHazardProps {
  unit: PlantSize;
  permit: PermitVisual;
  live: boolean;
  selected: boolean;
  showGistBuffer: boolean;
  windDeg: number;
  windSpeedKt: number;
  onSelect: (id: string) => void;
}

const BOX_EDGES = [
  [0, 1], [1, 3], [3, 2], [2, 0],
  [4, 5], [5, 7], [7, 6], [6, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/** The exclusion cells Postgres stores for this permit: box footprint by elevation range. */
function GistBuffer({ unit, permit, selected }: { unit: PlantSize; permit: PermitVisual; selected: boolean }) {
  const { gistBoxes, fireBlanketZ, zBottom, zTop } = permit;
  const geometry = useMemo(() => {
    const points: Vec3[] = [];
    for (const box of gistBoxes) {
      const corners = [fireBlanketZ ?? zBottom, zTop].flatMap((z) =>
        [box.minY, box.maxY].flatMap((y) => [box.minX, box.maxX].map((x) => toScene(unit, x, y, z)))
      );
      for (const [a, b] of BOX_EDGES) points.push(corners[a], corners[b]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points.flat(), 3));
    return g;
  }, [unit, gistBoxes, fireBlanketZ, zBottom, zTop]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry} renderOrder={8} raycast={() => null}>
      <lineBasicMaterial
        color={permit.status === "CLASH" ? "#ef4444" : HAZARD_COLOR[permit.hazardType]}
        transparent
        opacity={selected ? 0.85 : 0.42}
        depthWrite={false}
      />
    </lineSegments>
  );
}

function CraneLift({ permit, deckZ, selected }: { permit: PermitVisual; deckZ: number; selected: boolean }) {
  const load = useRef<THREE.Group>(null);
  const { radius, zBottom, zTop } = permit;
  const mast = radius + 0.9;
  const jib = zTop + 2.6;
  const color = HAZARD_COLOR.CRANE_LIFT;
  useFrame(({ clock }) => {
    if (load.current && !reducedMotion) load.current.rotation.z = Math.sin(clock.elapsedTime * 0.9) * 0.05;
  });
  return (
    <group>
      <mesh position={[0, (zBottom + zTop) / 2, 0]}>
        <cylinderGeometry args={[radius, radius, zTop - zBottom, 48, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={selected ? 0.24 : 0.15} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {[zBottom + 0.12, zTop].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[radius, 0.06, 6, 64]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
      <mesh position={[-mast, (deckZ + jib) / 2, 0]}>
        <boxGeometry args={[0.5, jib - deckZ, 0.5]} />
        <meshStandardMaterial color="#a4aec0" roughness={0.5} />
      </mesh>
      <mesh position={[0.6 - mast / 2, jib, 0]}>
        <boxGeometry args={[mast + 2.6, 0.38, 0.38]} />
        <meshStandardMaterial color="#a4aec0" roughness={0.5} />
      </mesh>
      <mesh position={[-mast - 1.1, jib, 0]}>
        <boxGeometry args={[1.1, 0.8, 0.9]} />
        <meshStandardMaterial color="#525d6e" roughness={0.6} />
      </mesh>
      <group ref={load} position={[0, jib, 0]}>
        <mesh position={[0, -2.6, 0]}>
          <cylinderGeometry args={[0.05, 0.05, 5.2, 6]} />
          <meshBasicMaterial color="#cbd5e1" />
        </mesh>
        <mesh position={[0, -5.8, 0]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.65, 0.65, 3.4, 20]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.45} />
        </mesh>
      </group>
      <mesh position={[0, zBottom + 0.14, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[radius * 0.6, radius * 0.68, 32, 1, Math.PI * 0.8, Math.PI * 0.4]} />
        <meshBasicMaterial color={color} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function ScaffoldTower({ permit }: { permit: PermitVisual }) {
  const { radius, zBottom, zTop } = permit;
  const geometry = useMemo(() => {
    const points: number[] = [];
    const r = radius * 0.85;
    const corners = [[-r, -r], [r, -r], [r, r], [-r, r]];
    const lifts = Math.round((zTop - zBottom) / 1.9);
    corners.forEach(([x, z], i) => {
      const [nx, nz] = corners[(i + 1) % 4];
      points.push(x, zBottom, z, x, zTop, z);
      for (let l = 0; l <= lifts; l++) {
        const y = zBottom + ((zTop - zBottom) * l) / lifts;
        points.push(x, y, z, nx, y, nz);
        if (l < lifts) points.push(x, y, z, nx, y + (zTop - zBottom) / lifts, nz);
      }
    });
    return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  }, [radius, zBottom, zTop]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={HAZARD_COLOR.SCAFFOLD} />
    </lineSegments>
  );
}

function ExclusionPerimeter({ permit, selected }: { permit: PermitVisual; selected: boolean }) {
  const { radius, zBottom, zTop } = permit;
  const color = HAZARD_COLOR[permit.hazardType];
  return (
    <group>
      <mesh position={[0, (zBottom + zTop) / 2, 0]}>
        <cylinderGeometry args={[radius, radius, zTop - zBottom, 40, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={selected ? 0.14 : 0.07} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, zBottom + 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.55, 0.55, 1.8, 20]} />
        <meshStandardMaterial color={color} roughness={0.6} />
      </mesh>
    </group>
  );
}

function StopMark({ radius, z }: { radius: number; z: number }) {
  return [Math.PI / 4, -Math.PI / 4].map((angle) => (
    <mesh key={angle} position={[0, z, 0]} rotation-y={angle} renderOrder={7}>
      <boxGeometry args={[radius * 1.86, 0.04, 0.24]} />
      <meshBasicMaterial color="#ef4444" transparent opacity={0.8} />
    </mesh>
  ));
}

function hazardBody({ permit, unit, selected, windDeg, windSpeedKt }: PermitHazardProps): ReactNode {
  const deckZ = unit.deckHeightsM[permit.deckIndex];
  switch (permit.hazardType) {
    case "IGNITION":
      return (
        <SparkDrop radius={permit.radius} top={permit.zTop} bottom={permit.fireBlanketZ ?? permit.zBottom} selected={selected} />
      );
    case "FLAMMABLE_OPEN":
      return (
        <>
          <mesh position={[0, deckZ + 0.45, 0]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.4, 0.4, 2.4, 20]} />
            <meshStandardMaterial color="#8b96a6" roughness={0.45} />
          </mesh>
          <mesh position={[0, deckZ + 0.45, 0]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.75, 0.75, 0.3, 20]} />
            <meshStandardMaterial color="#06b6d4" emissive="#06b6d4" emissiveIntensity={0.5} />
          </mesh>
          <VaporPlume
            length={permit.plumeLength}
            startHalfWidth={permit.plumeW0}
            endHalfWidth={permit.plumeW1}
            bottom={permit.zBottom}
            top={permit.zTop}
            windDeg={windDeg}
            windSpeedKt={windSpeedKt}
            danger={permit.status === "CLASH"}
            selected={selected}
          />
        </>
      );
    case "CRANE_LIFT":
      return <CraneLift permit={permit} deckZ={deckZ} selected={selected} />;
    case "SCAFFOLD":
      return <ScaffoldTower permit={permit} />;
    default:
      return <ExclusionPerimeter permit={permit} selected={selected} />;
  }
}

export function PermitHazard(props: PermitHazardProps) {
  const { unit, permit, live, selected, showGistBuffer, onSelect } = props;
  const stopped = permit.status === "AUTO_SUSPENDED";
  const working = live && !stopped;
  const color = stopped ? "#7f3b40" : HAZARD_COLOR[permit.hazardType];
  const deckZ = unit.deckHeightsM[permit.deckIndex];
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 4) return;
    event.stopPropagation();
    onSelect(permit.id);
  };

  return (
    <group>
      <group position={toScene(unit, permit.x, permit.y, 0)} onClick={select}>
        <mesh position={[0, deckZ + 0.14, 0]} rotation-x={-Math.PI / 2} renderOrder={7}>
          <ringGeometry args={[permit.radius * 0.93, permit.radius, 56]} />
          <meshBasicMaterial color={selected ? "#e8edf5" : color} transparent opacity={selected ? 1 : live ? 0.85 : 0.3} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, deckZ + 0.13, 0]} rotation-x={-Math.PI / 2} renderOrder={7}>
          <circleGeometry args={[permit.radius, 40]} />
          <meshBasicMaterial color={color} transparent opacity={selected ? 0.2 : 0.06} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        {working && hazardBody(props)}
        {live && stopped && <StopMark radius={permit.radius} z={deckZ + 0.16} />}
        {permit.fireBlanketZ !== null && <FireBlanket radius={permit.radius} z={permit.fireBlanketZ} />}
      </group>
      {showGistBuffer && !stopped && hasExclusionBuffer(permit.hazardType) && (live || selected) && (
        <GistBuffer unit={unit} permit={permit} selected={selected} />
      )}
    </group>
  );
}
