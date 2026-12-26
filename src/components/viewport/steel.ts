import * as THREE from "three";
import { type PlantSize, toScene, type Vec3 } from "./space";

export const BAYS = 4;
export const RACK_HEIGHT = 3.4;
export const VESSEL = { x: 32, y: 28, radius: 1.7, height: 18.2 };
export const STAIR = { x: 31, length: 7, depth: 3.2 };

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

const RING_SIDES = 40;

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

  ring(unit: PlantSize, { x, y, radius }: Opening, z: number, width: number, height = width) {
    const rim = (i: number): Vec3 => {
      const angle = (i / RING_SIDES) * Math.PI * 2;
      return toScene(unit, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z);
    };
    for (let i = 0; i < RING_SIDES; i++) this.bar(rim(i), rim(i + 1), width, height);
  }
}

export interface Opening {
  x: number;
  y: number;
  radius: number;
}

/** Clear stretches of a straight joist at `offset` from the opening's centre line, from 0 to `length`. */
function aroundOpening(offset: number, centre: number, radius: number, length: number): Array<[number, number]> {
  if (Math.abs(offset) >= radius) return [[0, length]];
  const reach = Math.sqrt(radius ** 2 - offset ** 2);
  return [[0, centre - reach], [centre + reach, length]];
}

function addDeckFrame(frame: SteelFrame, unit: PlantSize, opening: Opening | null) {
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
      const [x, y] = [(w * i) / BAYS, (d * i) / BAYS];
      const alongY = opening ? aroundOpening(x - opening.x, opening.y, opening.radius, d) : [[0, d]];
      const alongX = opening ? aroundOpening(y - opening.y, opening.x, opening.radius, w) : [[0, w]];
      for (const [from, to] of alongY) frame.bar(at(x, from, beam), at(x, to, beam), 0.12, 0.2);
      for (const [from, to] of alongX) frame.bar(at(from, y, beam), at(to, y, beam), 0.12, 0.2);
    }
    if (opening) frame.ring(unit, opening, beam, 0.2, 0.3);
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
}

export const RACK_Y: [number, number] = [24.5, 28];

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

function addStairTower(frame: SteelFrame, rails: SteelFrame, unit: PlantSize) {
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
        rails.bar(at(fromX, y + side, fromZ + 1), at(toX, y + side, toZ + 1), rails === frame ? 0.06 : 0.16);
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

/** Far faces braced against sway so the near ones stay open to view, and a monorail over the exchangers for lifting their bundles. */
function addAccessBracing(frame: SteelFrame, unit: PlantSize) {
  const { widthM: w, depthM: d, deckHeightsM: decks } = unit;
  const top = decks[decks.length - 1];
  const at = (x: number, y: number, z: number) => toScene(unit, x, y, z);
  const [bayX, bayY] = [w / BAYS, d / BAYS];
  decks.slice(1).forEach((z, i) => {
    const below = decks[i];
    for (const x of [0, w - bayX]) {
      frame.bar(at(x, d, below), at(x + bayX, d, z - 0.6), 0.16);
      frame.bar(at(x + bayX, d, below), at(x, d, z - 0.6), 0.16);
    }
    for (const y of [0, d - bayY]) {
      frame.bar(at(w, y, below), at(w, y + bayY, z - 0.6), 0.16);
      frame.bar(at(w, y + bayY, below), at(w, y, z - 0.6), 0.16);
    }
  });
  const rail = top + 4.2;
  for (const x of [8, 26]) {
    for (const side of [-1, 1]) frame.section(at(x, EXCHANGER.y + side * 3.2, top), at(x, EXCHANGER.y + side * 0.5, rail), 0.3);
    frame.bar(at(x, EXCHANGER.y - 1.9, top + 2.1), at(x, EXCHANGER.y + 1.9, top + 2.1), 0.18);
  }
  frame.section(at(6.5, EXCHANGER.y, rail), at(27.5, EXCHANGER.y, rail), 0.45);
}

export const EXCHANGER = { x0: 13.4, x1: 21.4, y: 16.4, radius: 1.05, lift: 1.7 };

function addExchangerSaddles(frame: SteelFrame, unit: PlantSize) {
  const at = (x: number, y: number, z: number) => toScene(unit, x, y, z);
  const { x0, x1, y, radius, lift } = EXCHANGER;
  for (const deck of unit.deckHeightsM.slice(1)) {
    for (const x of [x0 + 1.9, x1 - 1.9]) {
      frame.bar(at(x, y - radius, deck + 0.4), at(x, y + radius, deck + 0.4), 0.36, 0.8);
      for (const side of [-1, 1]) {
        frame.bar(at(x, y + side * (radius - 0.15), deck + 0.4), at(x, y + side * (radius - 0.15), deck + lift - 0.2), 0.36, 0.3);
      }
    }
  }
}

const ROUTE: Array<[number, number]> = [[22, 36], [22, 6], [STAIR.x + 0.6, 6], [STAIR.x + 0.6, 0]];
const ROUTE_HALF_WIDTH = 0.8;

/** Painted walkway on the release deck, from the far crews to the only stair. Arrows point the way out. */
function buildEgressRoute(unit: PlantSize): SteelFrame {
  const paint = new SteelFrame();
  const z = unit.deckHeightsM[1] + 0.08;
  const at = (x: number, y: number) => toScene(unit, x, y, z);
  for (const side of [-ROUTE_HALF_WIDTH, ROUTE_HALF_WIDTH]) {
    const edge = ROUTE.map(([x, y], i): [number, number] => [x + side, i === 1 || i === 2 ? y + side : y]);
    edge.slice(1).forEach((to, i) => paint.bar(at(...edge[i]), at(...to), 0.2, 0.05));
  }
  ROUTE.slice(1).forEach(([x1, y1], i) => {
    const [x0, y0] = ROUTE[i];
    const length = Math.hypot(x1 - x0, y1 - y0);
    const [dx, dy] = [(x1 - x0) / length, (y1 - y0) / length];
    for (let along = 2; along < length - 1; along += 3) {
      const [tipX, tipY] = [x0 + dx * along, y0 + dy * along];
      for (const side of [-0.45, 0.45]) {
        paint.bar(at(tipX - dx * 0.55 - dy * side, tipY - dy * 0.55 + dx * side), at(tipX, tipY), 0.16, 0.05);
      }
    }
  });
  return paint;
}

function addLandingEdges(rails: SteelFrame, unit: PlantSize) {
  const at = (x: number, y: number, z: number) => toScene(unit, x, y, z);
  const outer = -0.5 - STAIR.depth;
  unit.deckHeightsM.slice(0, -1).forEach((z, i) => {
    const next = unit.deckHeightsM[i + 1];
    const mid = (z + next) / 2;
    const end = STAIR.x + STAIR.length;
    rails.bar(at(end - 1.2, -0.5, mid + 0.08), at(end - 1.2, outer, mid + 0.08), 0.16, 0.08);
    rails.bar(at(STAIR.x + 1.2, 0, next + 0.08), at(STAIR.x + 1.2, outer, next + 0.08), 0.16, 0.08);
    for (const x of [STAIR.x, STAIR.x + 1.2]) rails.bar(at(x, 0, next), at(x, 0, next + 2.1), 0.14);
    rails.bar(at(STAIR.x, 0, next + 2.1), at(STAIR.x + 1.2, 0, next + 2.1), 0.14);
    rails.bar(at(STAIR.x, outer, next + 1.1), at(end, outer, next + 1.1), 0.12);
  });
}

export const BLEACH_TOWER = { x: 24, y: 16, radius: 4.8, height: 16.8 };
export const CATWALK: Opening = { x: BLEACH_TOWER.x, y: BLEACH_TOWER.y, radius: 6.3 };
export const DUCT = { x0: 14, y: 24, bend: 3, radius: 0.8, z: 16.9 };

function addTowerAccess(frame: SteelFrame, unit: PlantSize) {
  const { x, y, radius } = BLEACH_TOWER;
  for (const z of unit.deckHeightsM.slice(1)) {
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const at = (r: number, up: number) => toScene(unit, x + Math.cos(angle) * r, y + Math.sin(angle) * r, z + up);
      frame.bar(at(radius, -0.9), at(CATWALK.radius, -0.15), 0.12);
      frame.bar(at(CATWALK.radius, 0), at(CATWALK.radius, 1.1), 0.05);
    }
    frame.ring(unit, CATWALK, z + 1.1, 0.06);
  }
}

function addDuctSupports(frame: SteelFrame, unit: PlantSize) {
  const at = (x: number, y: number, z: number) => toScene(unit, x, y, z);
  const deck = unit.deckHeightsM[unit.deckHeightsM.length - 1];
  const saddle = DUCT.z - DUCT.radius - 0.1;
  for (const x of [DUCT.x0 + 0.8, DUCT.x0 + 6]) {
    for (const side of [-1, 1]) frame.section(at(x, DUCT.y + side, deck), at(x, DUCT.y + side, saddle), 0.24);
    frame.bar(at(x, DUCT.y - 1.2, saddle), at(x, DUCT.y + 1.2, saddle), 0.24);
  }
}

export interface PlantSteel {
  steel: THREE.Matrix4[];
  safety: THREE.Matrix4[];
  route: THREE.Matrix4[];
}

export function buildSteel(unit: PlantSize): PlantSteel {
  const frame = new SteelFrame();
  const safety = new SteelFrame();
  switch (unit.variant) {
    case "polysilicon-hcl-flange":
      addDeckFrame(frame, unit, null);
      addAccessBracing(frame, unit);
      addExchangerSaddles(frame, unit);
      addStairTower(frame, safety, unit);
      addLandingEdges(safety, unit);
      return { steel: frame.members, safety: safety.members, route: buildEgressRoute(unit).members };
    case "paper-mill-confined-resin":
      addDeckFrame(frame, unit, CATWALK);
      addTowerAccess(frame, unit);
      addDuctSupports(frame, unit);
      addStairTower(frame, frame, unit);
      break;
    default:
      addDeckFrame(frame, unit, null);
      addPipeRack(frame, unit);
      addVesselTrim(frame, unit);
      addStairTower(frame, frame, unit);
  }
  return { steel: frame.members, safety: [], route: [] };
}
