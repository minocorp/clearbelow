import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { type PlantSize, toScene, type Vec3 } from "./space";

const BAYS = 4;
const RACK_HEIGHT = 3.4;
const VESSEL = { x: 32, y: 28, radius: 1.7, height: 18.2 };
const STAIR = { x: 31, length: 7, depth: 3.2 };

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

/** Accumulates straight steel members so the whole frame draws as one instanced mesh. */
class SteelFrame {
  readonly members: THREE.Matrix4[] = [];

  bar(from: Vec3, to: Vec3, width: number, height = width, offset: Vec3 = [0, 0, 0]) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const along = b.clone().sub(a);
    const length = along.length();
    along.normalize();
    const side = new THREE.Vector3().crossVectors(Math.abs(along.y) > 0.99 ? FORWARD : UP, along).normalize();
    const top = new THREE.Vector3().crossVectors(along, side);
    const centre = a.add(b).multiplyScalar(0.5).addScaledVector(side, offset[0]).addScaledVector(top, offset[1]);
    this.members.push(
      new THREE.Matrix4()
        .makeBasis(side, top, along)
        .scale(new THREE.Vector3(width, height, length))
        .setPosition(centre)
    );
  }

  /** Two flanges and a web: an I-beam when horizontal, an H-column when vertical. */
  section(from: Vec3, to: Vec3, size: number) {
    const flange = size * 0.2;
    this.bar(from, to, size, flange, [0, (size - flange) / 2, 0]);
    this.bar(from, to, size, flange, [0, (flange - size) / 2, 0]);
    this.bar(from, to, flange, size);
  }
}

function buildFrame(unit: PlantSize): THREE.Matrix4[] {
  const frame = new SteelFrame();
  const { widthM: w, depthM: d, deckHeightsM: decks } = unit;
  const top = decks[decks.length - 1];
  const at = (x: number, y: number, z: number) => toScene(unit, x, y, z);

  for (let i = 0; i <= BAYS; i++) {
    for (let j = 0; j <= BAYS; j++) {
      if (i % BAYS !== 0 && j % BAYS !== 0) continue;
      const [x, y] = [(w * i) / BAYS, (d * j) / BAYS];
      frame.section(at(x, y, 0), at(x, y, top), 0.5);
      frame.bar(at(x, y, 0), at(x, y, 0.16), 1.1);
    }
  }

  for (const z of decks.slice(1)) {
    const beam = z - 0.32;
    for (const y of [0, d]) frame.section(at(0, y, beam), at(w, y, beam), 0.55);
    for (const x of [0, w]) frame.section(at(x, 0, beam), at(x, d, beam), 0.55);
    for (let i = 1; i < BAYS; i++) {
      frame.bar(at((w * i) / BAYS, 0, beam), at((w * i) / BAYS, d, beam), 0.12, 0.2);
      frame.bar(at(0, (d * i) / BAYS, beam), at(w, (d * i) / BAYS, beam), 0.12, 0.2);
    }
    const corners: Array<[number, number]> = [[0, 0], [w, 0], [w, d], [0, d]];
    corners.forEach(([x0, y0], i) => {
      const [x1, y1] = corners[(i + 1) % 4];
      frame.bar(at(x0, y0, z + 1.1), at(x1, y1, z + 1.1), 0.05);
      for (let s = 0; s < 12; s++) {
        const [x, y] = [x0 + ((x1 - x0) * s) / 12, y0 + ((y1 - y0) * s) / 12];
        frame.bar(at(x, y, z), at(x, y, z + 1.1), 0.05);
      }
    });
  }

  addPipeRack(frame, unit);
  addStairTower(frame, unit);
  addVesselTrim(frame, unit);
  return frame.members;
}

const RACK_Y: [number, number] = [24.5, 28];

function addPipeRack(frame: SteelFrame, unit: PlantSize) {
  const base = unit.deckHeightsM[unit.deckHeightsM.length - 1];
  const at = (x: number, y: number, z: number) => toScene(unit, x, y, z);
  const [low, high] = [base + RACK_HEIGHT - 1.3, base + RACK_HEIGHT];
  const [start, end, step] = [1, 29, 4];
  for (const y of RACK_Y) {
    frame.bar(at(start, y, low), at(end, y, low), 0.18);
    frame.bar(at(start, y, high), at(end, y, high), 0.18);
    for (let x = start; x < end; x += step) {
      frame.bar(at(x, y, low), at(x + step / 2, y, high), 0.1);
      frame.bar(at(x + step / 2, y, high), at(x + step, y, low), 0.1);
    }
  }
  for (let x = start; x <= end; x += step * 1.75) {
    for (const y of RACK_Y) frame.section(at(x, y, base), at(x, y, high), 0.3);
    frame.bar(at(x, RACK_Y[0], high), at(x, RACK_Y[1], high), 0.2);
  }
}

function addStairTower(frame: SteelFrame, unit: PlantSize) {
  const at = (x: number, y: number, z: number) => toScene(unit, x, y, z);
  const { x: x0, length, depth } = STAIR;
  const x1 = x0 + length;
  const top = unit.deckHeightsM[unit.deckHeightsM.length - 1];
  for (const x of [x0, x1]) {
    for (const y of [-0.5, -0.5 - depth]) frame.section(at(x, y, 0), at(x, y, top + 1.1), 0.28);
  }
  for (const [z, next] of unit.deckHeightsM.slice(0, -1).map((z, i) => [z, unit.deckHeightsM[i + 1]])) {
    const mid = (z + next) / 2;
    const flights: Array<[number, number, number, number, number]> = [
      [x0 + 1.2, z, x1 - 1.2, mid, -1.3],
      [x1 - 1.2, mid, x0 + 1.2, next, -2.9],
    ];
    for (const [fromX, fromZ, toX, toZ, y] of flights) {
      for (const side of [-0.65, 0.65]) {
        frame.bar(at(fromX, y + side, fromZ), at(toX, y + side, toZ), 0.08, 0.26);
        frame.bar(at(fromX, y + side, fromZ + 1), at(toX, y + side, toZ + 1), 0.06);
      }
      for (let s = 0; s <= 10; s++) {
        const [x, step] = [fromX + ((toX - fromX) * s) / 10, fromZ + ((toZ - fromZ) * s) / 10];
        frame.bar(at(x, y - 0.65, step), at(x, y + 0.65, step), 0.34, 0.07);
      }
    }
    frame.bar(at(x1 - 0.6, -0.5, mid), at(x1 - 0.6, -0.5 - depth, mid), 1.2, 0.1);
    frame.bar(at(x0 + 0.6, 0, next), at(x0 + 0.6, -0.5 - depth, next), 1.2, 0.1);
    for (const x of [x0, x1]) frame.bar(at(x, -0.5, next), at(x, -0.5 - depth, next), 0.16);
    frame.bar(at(x0, -0.5 - depth, next), at(x1, -0.5 - depth, next), 0.16);
  }
}

function addVesselTrim(frame: SteelFrame, unit: PlantSize) {
  const at = (x: number, y: number, z: number) => toScene(unit, x, y, z);
  const y = VESSEL.y - VESSEL.radius - 0.35;
  for (const x of [VESSEL.x - 0.25, VESSEL.x + 0.25]) frame.bar(at(x, y, 0.4), at(x, y, VESSEL.height), 0.07);
  for (let z = 0.8; z < VESSEL.height; z += 0.6) {
    frame.bar(at(VESSEL.x - 0.25, y, z), at(VESSEL.x + 0.25, y, z), 0.05);
  }
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Concrete slab with the bay grid, bay names and a north mark etched into it. */
function drawSlab(ctx: CanvasRenderingContext2D, size: number) {
  const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-plex-mono") || "monospace";
  const edge = size / 42;
  const bay = (size - edge * 2) / BAYS;
  ctx.fillStyle = "#5b636f";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.05)";
    ctx.fillRect((i * 7919) % size, (i * 104729) % size, 3, 3);
  }
  ctx.strokeStyle = "#8b95a5";
  ctx.lineWidth = size / 700;
  for (let i = 0; i <= BAYS; i++) {
    const p = edge + bay * i;
    ctx.beginPath();
    ctx.moveTo(p, edge);
    ctx.lineTo(p, size - edge);
    ctx.moveTo(edge, p);
    ctx.lineTo(size - edge, p);
    ctx.stroke();
  }
  ctx.fillStyle = "#b6bfcc";
  ctx.font = `500 ${size / 20}px ${mono}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let col = 0; col < BAYS; col++) {
    for (let row = 0; row < BAYS; row++) {
      ctx.fillText(`${"ABCD"[col]}${row + 1}`, edge + bay * (col + 0.5), edge + bay * (BAYS - row - 0.5));
    }
  }
  const [nx, ny] = [size - edge * 2.6, edge * 5.4];
  ctx.beginPath();
  ctx.moveTo(nx, ny - edge * 3);
  ctx.lineTo(nx + edge * 0.8, ny - edge);
  ctx.lineTo(nx - edge * 0.8, ny - edge);
  ctx.fill();
  ctx.fillText("N", nx, ny);
}

function drawGrating(ctx: CanvasRenderingContext2D, size: number) {
  ctx.fillStyle = "#1a212b";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#66738a";
  for (let i = 0; i < 4; i++) ctx.fillRect(0, (size * i) / 4, size, size / 28);
  ctx.fillRect(0, 0, size / 20, size);
}

function Steel({ members }: { members: THREE.Matrix4[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    members.forEach((matrix, i) => mesh.current?.setMatrixAt(i, matrix));
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [members]);
  return (
    <instancedMesh
      key={members.length}
      ref={mesh}
      args={[undefined, undefined, members.length]}
      castShadow
      receiveShadow
      frustumCulled={false}
    >
      <boxGeometry />
      <meshStandardMaterial color="#7f8b9d" metalness={0.15} roughness={0.6} />
    </instancedMesh>
  );
}

function ProcessVessel({ unit }: { unit: PlantSize }) {
  const { radius, height } = VESSEL;
  const shell = height - radius * 1.4;
  return (
    <group position={toScene(unit, VESSEL.x, VESSEL.y, 0)}>
      <mesh position={[0, shell / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, shell, 40]} />
        <meshStandardMaterial color="#7d8898" metalness={0.35} roughness={0.42} />
      </mesh>
      <mesh position={[0, shell, 0]} scale={[1, 0.6, 1]} castShadow>
        <sphereGeometry args={[radius, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#7d8898" metalness={0.35} roughness={0.42} />
      </mesh>
      {[0.5, 3.4, 8.1, 12.8, shell - 0.2].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[radius + 0.03, 0.09, 8, 40]} />
          <meshStandardMaterial color="#525d6e" roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, height, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 1.4, 16]} />
        <meshStandardMaterial color="#525d6e" roughness={0.5} />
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

export function PlantStructure({ unit }: { unit: PlantSize }) {
  const members = useMemo(() => buildFrame(unit), [unit]);
  const slab = useMemo(() => canvasTexture(2048, drawSlab), []);
  const grating = useMemo(() => {
    const texture = canvasTexture(128, drawGrating);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(unit.depthM / 2, unit.widthM / 2);
    return texture;
  }, [unit.widthM, unit.depthM]);
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [gl, members]);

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
      <Steel members={members} />
      {unit.deckHeightsM.slice(1).map((z, i) => (
        <mesh key={z} position={[0, z, 0]} rotation-x={-Math.PI / 2} renderOrder={i + 1}>
          <planeGeometry args={[unit.depthM, unit.widthM]} />
          <meshStandardMaterial map={grating} transparent opacity={0.24} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <ProcessVessel unit={unit} />
      <RackPipes unit={unit} />
    </group>
  );
}
