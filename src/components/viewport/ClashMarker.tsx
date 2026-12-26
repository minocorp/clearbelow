import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import type { ClashVisual } from "@/lib/types";
import { type PlantSize, reducedMotion, toScene } from "./space";

export const CLASH_RING = 3.4;

export function ClashMarker({ unit, clash }: { unit: PlantSize; clash: ClashVisual }) {
  const pulse = useRef<THREE.Mesh>(null);
  const { x, y, z } = clash.impactPoint;

  useFrame(({ clock }) => {
    if (!pulse.current || reducedMotion) return;
    const t = (clock.elapsedTime * 0.7) % 1;
    pulse.current.scale.setScalar(1 + t * 0.7);
    (pulse.current.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
  });

  return (
    <group position={toScene(unit, x, y, z)}>
      <mesh rotation-x={Math.PI / 2} renderOrder={10}>
        <torusGeometry args={[CLASH_RING, 0.13, 8, 72]} />
        <meshBasicMaterial color="#ef4444" transparent depthTest={false} />
      </mesh>
      <mesh ref={pulse} rotation-x={Math.PI / 2} renderOrder={10}>
        <torusGeometry args={[CLASH_RING, 0.07, 6, 72]} />
        <meshBasicMaterial color="#ef4444" transparent depthTest={false} />
      </mesh>
      <pointLight color="#ef4444" intensity={220} distance={16} />
    </group>
  );
}
