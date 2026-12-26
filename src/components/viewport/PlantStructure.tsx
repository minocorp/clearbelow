import { useThree } from "@react-three/fiber";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Equipment } from "./Equipment";
import { type PlantSize, toScene } from "./space";
import { buildSteel, CATWALK, type Opening, STAIR } from "./steel";
import { canvasTexture, drawGrating, drawSlab } from "./textures";

const SAFETY_AMBER = "#d97706";

function Members({ members, renderOrder, children }: { members: THREE.Matrix4[]; renderOrder?: number; children: ReactNode }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    members.forEach((matrix, i) => mesh.current?.setMatrixAt(i, matrix));
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [members]);
  if (members.length === 0) return null;
  return (
    <instancedMesh
      key={members.length}
      ref={mesh}
      args={[undefined, undefined, members.length]}
      castShadow={renderOrder === undefined}
      receiveShadow
      frustumCulled={false}
      renderOrder={renderOrder}
    >
      <boxGeometry />
      {children}
    </instancedMesh>
  );
}

/** Deck outline in plan metres, with a round hole where a vessel passes through. */
function deckShape(unit: PlantSize, opening: Opening | null): THREE.ShapeGeometry {
  const [w, d] = [unit.widthM / 2, unit.depthM / 2];
  const shape = new THREE.Shape([[-d, -w], [d, -w], [d, w], [-d, w]].map(([x, y]) => new THREE.Vector2(x, y)));
  if (opening) {
    const [x, , z] = toScene(unit, opening.x, opening.y, 0);
    shape.holes.push(new THREE.Path().absarc(x, -z, opening.radius, 0, Math.PI * 2, true));
  }
  return new THREE.ShapeGeometry(shape, 40);
}

export function PlantStructure({ unit }: { unit: PlantSize }) {
  const { steel, safety, route } = useMemo(() => buildSteel(unit), [unit]);
  const deck = useMemo(() => deckShape(unit, unit.variant === "paper-mill-confined-resin" ? CATWALK : null), [unit]);
  const slab = useMemo(() => canvasTexture(2048, drawSlab), []);
  const grating = useMemo(() => {
    const texture = canvasTexture(128, drawGrating);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(0.5, 0.5);
    return texture;
  }, []);
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [gl, steel]);

  useEffect(() => () => deck.dispose(), [deck]);
  useEffect(() => () => slab.dispose(), [slab]);
  useEffect(() => () => grating.dispose(), [grating]);

  const [slabX, slabZ] = [unit.depthM + 2, unit.widthM + 2];
  return (
    <group>
      <mesh position={[0, -0.4, 0]} receiveShadow>
        <boxGeometry args={[slabX, 0.76, slabZ]} />
        <meshStandardMaterial color="#2a303a" roughness={0.95} />
      </mesh>
      <group rotation-y={Math.PI / 2}>
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[slabZ, slabX]} />
          <meshStandardMaterial map={slab} roughness={0.95} />
        </mesh>
      </group>
      <mesh position={toScene(unit, STAIR.x + STAIR.length / 2, -2.4, -0.4)} receiveShadow>
        <boxGeometry args={[STAIR.depth + 1.2, 0.76, STAIR.length + 1]} />
        <meshStandardMaterial color="#3a424e" roughness={0.95} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[0, 0.08, (side * slabZ) / 2]}>
            <boxGeometry args={[slabX, 0.2, 0.16]} />
            <meshStandardMaterial color="#5a6576" />
          </mesh>
          <mesh position={[(side * slabX) / 2, 0.08, 0]}>
            <boxGeometry args={[0.16, 0.2, slabZ]} />
            <meshStandardMaterial color="#5a6576" />
          </mesh>
        </group>
      ))}
      <Members members={steel}>
        <meshStandardMaterial color="#7f8b9d" metalness={0.15} roughness={0.6} />
      </Members>
      <Members members={safety}>
        <meshStandardMaterial color={SAFETY_AMBER} emissive={SAFETY_AMBER} emissiveIntensity={0.35} roughness={0.55} />
      </Members>
      <Members members={route} renderOrder={5}>
        <meshBasicMaterial color={SAFETY_AMBER} transparent />
      </Members>
      {unit.deckHeightsM.slice(1).map((z, i) => (
        <mesh key={z} geometry={deck} position={[0, z, 0]} rotation-x={-Math.PI / 2} renderOrder={i + 1}>
          <meshStandardMaterial map={grating} transparent opacity={0.24} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <Equipment unit={unit} />
    </group>
  );
}
