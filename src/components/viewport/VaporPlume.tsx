import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { bearingToRotationY, reducedMotion } from "./space";

const LAYERS = 10;

const plumeShader = {
  vertexShader: `
    attribute vec3 aFlow;
    varying vec3 vFlow;
    varying vec3 vLocal;
    void main() {
      vFlow = aFlow;
      vLocal = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 uClear;
    uniform vec3 uClash;
    uniform float uDanger;
    uniform float uTravel;
    uniform float uStrength;
    varying vec3 vFlow;
    varying vec3 vLocal;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float noise(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
        f.z);
    }
    float billow(vec3 p) {
      return noise(p) * 0.65 + noise(p * 2.4 + 4.7) * 0.35;
    }

    void main() {
      float along = vFlow.x;
      float across = vFlow.y;
      float height = vFlow.z;
      float n = billow(vec3(vLocal.x * 0.42 - uTravel, vLocal.y * 0.55, vLocal.z * 0.42));
      float density = smoothstep(0.3, 0.72, n);
      float edge = 1.0 - smoothstep(0.5, 1.0, abs(across) + (n - 0.5) * 0.5);
      float ends = smoothstep(0.0, 0.03, along) * (1.0 - smoothstep(0.78, 1.0, along + (n - 0.5) * 0.25));
      float settle = smoothstep(0.0, 0.5, along);
      float lift = (height - mix(0.86, 0.42, settle)) / mix(0.16, 0.6, settle);
      float alpha = density * edge * ends * exp(-lift * lift) * mix(0.75, 0.55, settle) * uStrength;
      vec3 color = mix(uClear, uClash, uDanger * smoothstep(0.25, 0.55, along));
      gl_FragColor = vec4(color * (0.85 + n * 0.75), alpha);
      #include <colorspace_fragment>
    }`,
};

interface VaporPlumeProps {
  length: number;
  startHalfWidth: number;
  endHalfWidth: number;
  bottom: number;
  top: number;
  windDeg: number;
  windSpeedKt: number;
  danger: boolean;
  selected: boolean;
}

/** Vapor carried downwind, drawn as stacked sheets filling the same trapezoid Postgres tests. */
export function VaporPlume(props: VaporPlumeProps) {
  const { length, startHalfWidth: w0, endHalfWidth: w1, bottom, top, windDeg, windSpeedKt, danger, selected } = props;

  const geometry = useMemo(() => {
    const positions: number[] = [];
    const flow: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < LAYERS; i++) {
      const height = i / (LAYERS - 1);
      const y = bottom + 0.08 + (top - bottom - 0.08) * height;
      for (const [along, half] of [[0, w0], [1, w1]]) {
        for (const side of [-1, 0, 1]) {
          positions.push(along * length, y, side * half);
          flow.push(along, side, height);
        }
      }
      const v = i * 6;
      for (const s of [v, v + 1]) index.push(s, s + 1, s + 3, s + 1, s + 4, s + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("aFlow", new THREE.Float32BufferAttribute(flow, 3));
    g.setIndex(index);
    return g;
  }, [length, w0, w1, bottom, top]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const outline = useMemo(() => {
    const y = bottom + 0.1;
    return new THREE.BufferGeometry().setFromPoints(
      [[0, -w0], [length, -w1], [length, w1], [0, w0], [0, -w0]].map(([x, z]) => new THREE.Vector3(x, y, z))
    );
  }, [length, w0, w1, bottom]);
  useEffect(() => () => outline.dispose(), [outline]);

  const uniforms = useMemo(
    () => ({
      uClear: { value: new THREE.Color("#06b6d4") },
      uClash: { value: new THREE.Color("#ef4444") },
      uDanger: { value: 0 },
      uTravel: { value: 0 },
      uStrength: { value: 1 },
    }),
    []
  );

  const material = useRef<THREE.ShaderMaterial>(null);
  useFrame((_, delta) => {
    if (!material.current) return;
    const { uniforms } = material.current;
    uniforms.uDanger.value = THREE.MathUtils.damp(uniforms.uDanger.value, danger ? 1 : 0, 6, delta);
    uniforms.uStrength.value = selected ? 1.3 : 1;
    if (!reducedMotion) uniforms.uTravel.value += delta * windSpeedKt * 0.07;
  });

  return (
    <group rotation-y={bearingToRotationY(windDeg + 180)}>
      <mesh geometry={geometry} renderOrder={6}>
        <shaderMaterial ref={material} {...plumeShader} uniforms={uniforms} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <lineLoop geometry={outline}>
        <lineBasicMaterial color={danger ? "#ef4444" : "#06b6d4"} transparent opacity={0.8} />
      </lineLoop>
    </group>
  );
}
