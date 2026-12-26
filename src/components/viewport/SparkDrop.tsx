import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { reducedMotion } from "./space";

const SPARKS = 90;
const NOZZLE = 0.5;
const GRAVITY = 9.8;
const SCATTER_SECONDS = 0.45;

const prismShader = {
  vertexShader: `
    varying float vHeight;
    void main() {
      vHeight = uv.y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uStrength;
    varying float vHeight;
    void main() {
      gl_FragColor = vec4(uColor, uStrength * mix(0.16, 0.55, pow(vHeight, 1.6)));
      #include <colorspace_fragment>
    }`,
};

/** Hot-work spark column. `bottom` is the fire blanket when one is deployed, so sparks stop there. */
export function SparkDrop({ radius, top, bottom, selected }: { radius: number; top: number; bottom: number; selected: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const column = useRef<THREE.ShaderMaterial>(null);
  const drop = top - bottom;
  const uniforms = useMemo(() => ({ uColor: { value: new THREE.Color("#f59e0b") }, uStrength: { value: 1 } }), []);
  const sparks = useMemo(
    () =>
      Array.from({ length: SPARKS }, (_, i) => {
        const angle = i * 2.39996;
        const reach = Math.sqrt((i + 0.5) / SPARKS) * 0.92;
        return {
          x: Math.cos(angle) * reach,
          z: Math.sin(angle) * reach,
          phase: (Math.sin(i * 127.1) * 43758.5453) % 1 + 1,
          speed: 1.5 + ((i * 37) % 10) * 0.25,
          color: new THREE.Color(["#fff1c9", "#fcd34d", "#f59e0b"][i % 3]),
        };
      }),
    []
  );
  const scratch = useMemo(() => new THREE.Object3D(), []);

  useLayoutEffect(() => {
    sparks.forEach((spark, i) => mesh.current?.setColorAt(i, spark.color));
  }, [sparks]);

  useFrame(({ clock }) => {
    if (!mesh.current || !column.current) return;
    column.current.uniforms.uStrength.value = selected ? 1.35 : 1;
    const now = reducedMotion ? 1 : clock.elapsedTime;
    sparks.forEach((spark, i) => {
      const fall = (Math.sqrt(spark.speed ** 2 + 2 * GRAVITY * 0.35 * drop) - spark.speed) / (GRAVITY * 0.35);
      const t = (now + spark.phase * (fall + SCATTER_SECONDS)) % (fall + SCATTER_SECONDS);
      const falling = Math.min(t, fall);
      const depth = Math.min(spark.speed * falling + 0.5 * GRAVITY * 0.35 * falling ** 2, drop);
      const spread = NOZZLE + (radius - NOZZLE) * (depth / drop);
      const bounce = Math.max(0, t - fall);
      const scatter = 1 + bounce * 0.9;
      const hop = bounce * 2.4 - bounce ** 2 * 5.3;
      scratch.position.set(
        spark.x * spread * scatter,
        top - depth + Math.max(hop, 0) + 0.05,
        spark.z * spread * scatter
      );
      const size = bounce > 0 ? 0.15 * (1 - bounce / SCATTER_SECONDS) : 0.13;
      scratch.scale.set(size, bounce > 0 ? size : 0.42 + depth * 0.04, size);
      scratch.updateMatrix();
      mesh.current?.setMatrixAt(i, scratch.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <mesh position={[0, bottom + drop / 2, 0]} rotation-y={Math.PI / 4}>
        <cylinderGeometry args={[NOZZLE * Math.SQRT2, radius * Math.SQRT2, drop, 4, 1, true]} />
        <shaderMaterial ref={column} {...prismShader} uniforms={uniforms} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <instancedMesh ref={mesh} args={[undefined, undefined, SPARKS]} frustumCulled={false} raycast={() => null}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <pointLight position={[0, top + 0.6, 0]} color="#f59e0b" intensity={140} distance={14} />
      <pointLight position={[0, bottom + 1, 0]} color="#f59e0b" intensity={45} distance={10} />
    </group>
  );
}

export function FireBlanket({ radius, z }: { radius: number; z: number }) {
  const group = useRef<THREE.Group>(null);
  const size = radius * 2 + 1.6;
  useFrame((_, delta) => {
    if (!group.current) return;
    const next = reducedMotion ? 0 : THREE.MathUtils.damp(group.current.position.x, 0, 7, delta);
    group.current.position.x = next;
  });
  return (
    <group ref={group} position={[-9, z + 0.12, 0]}>
      <mesh renderOrder={5}>
        <boxGeometry args={[size, 0.14, size]} />
        <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.35} transparent opacity={0.82} roughness={0.8} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[(side * size) / 2, 0.08, 0]}>
            <boxGeometry args={[0.18, 0.34, size + 0.18]} />
            <meshStandardMaterial color="#a7f3d0" />
          </mesh>
          <mesh position={[0, 0.08, (side * size) / 2]}>
            <boxGeometry args={[size + 0.18, 0.34, 0.18]} />
            <meshStandardMaterial color="#a7f3d0" />
          </mesh>
        </group>
      ))}
    </group>
  );
}
