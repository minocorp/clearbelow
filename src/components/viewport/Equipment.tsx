import * as THREE from "three";
import { type PlantSize, toScene, type Vec3 } from "./space";
import { BLEACH_TOWER, CATWALK, DUCT, EXCHANGER, RACK_HEIGHT, RACK_Y, VESSEL } from "./steel";

const SHELL = { color: "#7d8898", metalness: 0.35, roughness: 0.42 };
const FLANGE = { color: "#525d6e", roughness: 0.5 };
const GHOST = { transparent: true, opacity: 0.32, depthWrite: false };
const GRAPHITE = { color: "#59626f", metalness: 0.3, roughness: 0.36 };

function ProcessVessel({ unit }: { unit: PlantSize }) {
  const { radius, height } = VESSEL;
  const shell = height - radius * 1.4;
  return (
    <group position={toScene(unit, VESSEL.x, VESSEL.y, 0)}>
      <mesh position={[0, shell / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, shell, 40]} />
        <meshStandardMaterial {...SHELL} />
      </mesh>
      <mesh position={[0, shell, 0]} scale={[1, 0.6, 1]} castShadow>
        <sphereGeometry args={[radius, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial {...SHELL} />
      </mesh>
      {[0.5, 3.4, 8.1, 12.8, shell - 0.2].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[radius + 0.03, 0.09, 8, 40]} />
          <meshStandardMaterial {...FLANGE} />
        </mesh>
      ))}
      <mesh position={[0, height, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 1.4, 16]} />
        <meshStandardMaterial {...FLANGE} />
      </mesh>
    </group>
  );
}

function RackPipes({ unit }: { unit: PlantSize }) {
  const base = unit.deckHeightsM[unit.deckHeightsM.length - 1] + RACK_HEIGHT;
  return [0.45, 0.28, 0.36, 0.22].map((r, i) => (
    <mesh key={r} position={toScene(unit, 15, RACK_Y[0] + 0.6 + i * 0.8, base + 0.1 + r)} rotation-x={Math.PI / 2} castShadow>
      <cylinderGeometry args={[r, r, 29, 16]} />
      <meshStandardMaterial color="#8b96a6" metalness={0.3} roughness={0.45} />
    </mesh>
  ));
}

const ALONG_X = Math.PI / 2;

/**
 * One shell per upper deck, joined by the discharge manifold that ends at the flange crew's break point.
 * The lowest is ghosted so it does not hide the release drifting behind it.
 */
function ExchangerBank({ unit }: { unit: PlantSize }) {
  const { x0, x1, y, radius, lift } = EXCHANGER;
  const manifoldX = 12;
  const centres = unit.deckHeightsM.slice(1).map((deck) => deck + lift);
  const foot = unit.deckHeightsM[1] + 0.6;
  const top = centres[centres.length - 1];
  return (
    <group>
      {centres.map((z, i) => (
        <group key={z}>
          <mesh position={toScene(unit, (x0 + x1) / 2, y, z)} rotation-x={ALONG_X} castShadow={i > 0} receiveShadow>
            <cylinderGeometry args={[radius, radius, x1 - x0, 40]} />
            <meshStandardMaterial {...GRAPHITE} {...(i === 0 && GHOST)} />
          </mesh>
          {[x0, x1].map((x, end) => (
            <mesh key={x} position={toScene(unit, x, y, z)} rotation-x={end === 0 ? ALONG_X : -ALONG_X} scale={[1, 0.45, 1]} castShadow={i > 0}>
              <sphereGeometry args={[radius, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial {...GRAPHITE} {...(i === 0 && GHOST)} />
            </mesh>
          ))}
          {[x0 + 0.1, x0 + 1, x1 - 1, x1 - 0.1].map((x) => (
            <mesh key={x} position={toScene(unit, x, y, z)} rotation-x={i === 0 ? 0 : ALONG_X} castShadow>
              {i === 0 ? (
                <torusGeometry args={[radius + 0.1, 0.1, 8, 40]} />
              ) : (
                <cylinderGeometry args={[radius + 0.22, radius + 0.22, 0.18, 40]} />
              )}
              <meshStandardMaterial color="#9aa5b5" metalness={0.35} roughness={0.4} />
            </mesh>
          ))}
          <mesh position={toScene(unit, (manifoldX + x0) / 2, y, z)} rotation-x={ALONG_X}>
            <cylinderGeometry args={[0.24, 0.24, x0 - manifoldX, 16]} />
            <meshStandardMaterial {...SHELL} />
          </mesh>
        </group>
      ))}
      <mesh position={toScene(unit, manifoldX, y, (foot + top) / 2)} castShadow>
        <cylinderGeometry args={[0.34, 0.34, top - foot + 0.6, 20]} />
        <meshStandardMaterial {...SHELL} />
      </mesh>
      {[foot + 0.5, ...centres.map((z) => z - 1)].map((z) => (
        <mesh key={z} position={toScene(unit, manifoldX, y, z)}>
          <cylinderGeometry args={[0.55, 0.55, 0.16, 20]} />
          <meshStandardMaterial {...FLANGE} />
        </mesh>
      ))}
    </group>
  );
}

const LOWER_COURSE = 6.4;

/** The lower course is ghosted so the relining crew inside the tower stays visible. */
function BleachTower({ unit }: { unit: PlantSize }) {
  const { x, y, radius, height } = BLEACH_TOWER;
  const seams = [0.12, LOWER_COURSE, 9.9, 13.3, height];
  return (
    <group position={toScene(unit, x, y, 0)}>
      <mesh position={[0, LOWER_COURSE / 2, 0]} renderOrder={4} raycast={() => null}>
        <cylinderGeometry args={[radius, radius, LOWER_COURSE, 72, 1, true]} />
        <meshStandardMaterial color="#9fb0c6" roughness={0.5} {...GHOST} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, (LOWER_COURSE + height) / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, height - LOWER_COURSE, 72]} />
        <meshStandardMaterial {...SHELL} />
      </mesh>
      <mesh position={[0, height, 0]} scale={[1, 0.36, 1]} castShadow>
        <sphereGeometry args={[radius, 72, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial {...SHELL} />
      </mesh>
      {seams.map((z) => (
        <mesh key={z} position={[0, z, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[radius + 0.04, 0.13, 8, 72]} />
          <meshStandardMaterial {...FLANGE} />
        </mesh>
      ))}
      <Manway radius={radius} />
      {unit.deckHeightsM.slice(1).map((z, i) => (
        <mesh key={z} position={[0, z + 0.02, 0]} rotation-x={-Math.PI / 2} renderOrder={i + 1}>
          <ringGeometry args={[radius + 0.05, CATWALK.radius, 72]} />
          <meshStandardMaterial color="#5f6b7d" transparent opacity={0.45} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

const MANWAY = { height: 1.7, collar: 0.95, bore: 0.68, bolts: 12 };

/** Bolted entry collar at the tower base, facing the default camera, with its hatch swung open. */
function Manway({ radius }: { radius: number }) {
  return (
    <group rotation-y={Math.PI / 4} position={[0, MANWAY.height, 0]}>
      <group position={[0, 0, radius]}>
        <mesh position={[0, 0, 0.2]} rotation-x={Math.PI / 2} castShadow>
          <cylinderGeometry args={[MANWAY.bore, MANWAY.bore, 0.7, 32, 1, true]} />
          <meshStandardMaterial {...SHELL} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0, 0.55]}>
          <ringGeometry args={[MANWAY.bore, MANWAY.collar, 40]} />
          <meshStandardMaterial color="#dbe2ec" emissive="#dbe2ec" emissiveIntensity={0.25} roughness={0.4} side={THREE.DoubleSide} />
        </mesh>
        {Array.from({ length: MANWAY.bolts }, (_, i) => {
          const angle = (i / MANWAY.bolts) * Math.PI * 2;
          const r = (MANWAY.bore + MANWAY.collar) / 2;
          return (
            <mesh key={i} position={[Math.cos(angle) * r, Math.sin(angle) * r, 0.6]}>
              <boxGeometry args={[0.1, 0.1, 0.12]} />
              <meshStandardMaterial color="#39414d" />
            </mesh>
          );
        })}
        <mesh position={[MANWAY.collar + 0.1, 0, 1.4]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[MANWAY.collar, MANWAY.collar, 0.12, 40]} />
          <meshStandardMaterial {...SHELL} />
        </mesh>
      </group>
    </group>
  );
}

function DuctTrunk({ unit }: { unit: PlantSize }) {
  const { x0, y, bend, radius, z } = DUCT;
  const { x: towerX, y: towerY } = BLEACH_TOWER;
  const inlet = y - bend;
  const metal = { color: "#97a2b2", metalness: 0.4, roughness: 0.38 };
  const joints: Array<{ position: Vec3; rotation: Vec3 }> = [
    ...[x0, x0 + 3.5, towerX - bend].map((x) => ({ position: toScene(unit, x, y, z), rotation: [ALONG_X, 0, 0] as Vec3 })),
    { position: toScene(unit, towerX, inlet, z), rotation: [0, 0, Math.PI / 2] },
  ];
  return (
    <group>
      <mesh position={toScene(unit, (x0 + towerX - bend) / 2, y, z)} rotation-x={ALONG_X} castShadow>
        <cylinderGeometry args={[radius, radius, towerX - bend - x0, 36]} />
        <meshStandardMaterial {...metal} />
      </mesh>
      <mesh position={toScene(unit, towerX - bend, y - bend, z)} rotation={[Math.PI / 2, 0, Math.PI]} castShadow>
        <torusGeometry args={[bend, radius, 24, 28, Math.PI / 2]} />
        <meshStandardMaterial {...metal} />
      </mesh>
      <mesh position={toScene(unit, towerX, (inlet + towerY) / 2, z)} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[radius, radius, inlet - towerY, 36]} />
        <meshStandardMaterial {...metal} />
      </mesh>
      {joints.map(({ position, rotation }) => (
        <mesh key={position.join()} position={position} rotation={rotation} castShadow>
          <cylinderGeometry args={[radius + 0.2, radius + 0.2, 0.2, 36]} />
          <meshStandardMaterial {...FLANGE} />
        </mesh>
      ))}
    </group>
  );
}

export function Equipment({ unit }: { unit: PlantSize }) {
  switch (unit.variant) {
    case "polysilicon-hcl-flange":
      return <ExchangerBank unit={unit} />;
    case "paper-mill-confined-resin":
      return (
        <>
          <BleachTower unit={unit} />
          <DuctTrunk unit={unit} />
        </>
      );
    default:
      return (
        <>
          <ProcessVessel unit={unit} />
          <RackPipes unit={unit} />
        </>
      );
  }
}
