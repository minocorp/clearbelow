import { OrbitControls, OrthographicCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { type PlantSize, reducedMotion } from "./space";

export const PRESETS = {
  Iso: new THREE.Vector3(46, 38, 46),
  Top: new THREE.Vector3(0.01, 78, 0),
  Side: new THREE.Vector3(68, 14, 0.01),
};

export type Preset = keyof typeof PRESETS;

/** A new object is a new request to frame the plant, even when the preset is unchanged. */
export interface View {
  preset: Preset;
}

interface Pose {
  zoom: number;
  target: THREE.Vector3;
  offset: THREE.Spherical;
}

const NARROW_PX = 520;
const STAIR_REACH = 4.4;
const GLIDE_RATE = 6;

/** Zoom and target that centre the whole unit, stair tower and rooftop equipment included, in the container. */
function fitUnit(unit: PlantSize, preset: Preset, width: number, height: number): Pose {
  const back = PRESETS[preset].clone().normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
  const up = back.clone().cross(right);
  const [south, side] = [unit.depthM / 2 + STAIR_REACH, unit.widthM / 2 + 1];
  const top = unit.deckHeightsM[unit.deckHeightsM.length - 1] + 4.6;
  const across = new THREE.Box2();
  for (const x of [-unit.depthM / 2 - 1, south]) {
    for (const z of [-side, side]) {
      for (const y of [-0.8, top]) {
        const p = new THREE.Vector3(x, y, z);
        across.expandByPoint(new THREE.Vector2(p.dot(right), p.dot(up)));
      }
    }
  }
  const size = across.getSize(new THREE.Vector2());
  const centre = across.getCenter(new THREE.Vector2());
  const [padX, padY] = width < NARROW_PX ? [16, 72] : [184, 60];
  return {
    zoom: Math.min((width - padX) / size.x, (height - padY) / size.y),
    target: right.multiplyScalar(centre.x).addScaledVector(up, centre.y),
    offset: new THREE.Spherical().setFromVector3(PRESETS[preset]),
  };
}

function applyPose(camera: THREE.Camera, controls: OrbitControlsImpl, { zoom, target, offset }: Pose) {
  controls.target.copy(target);
  camera.position.setFromSpherical(offset).add(target);
  if (camera instanceof THREE.OrthographicCamera) {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
  controls.update();
}

/** Glides to a requested view, snaps on a new unit or container size, and yields as soon as the user takes the camera. */
export function CameraRig({ unit, view, onMoved }: { unit: PlantSize; view: View; onMoved: () => void }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const goal = useRef<Pose | null>(null);
  const framed = useRef<View | null>(null);
  const held = useRef(false);
  const size = useThree((state) => state.size);
  const camera = useThree((state) => state.camera);

  useLayoutEffect(() => {
    if (!controls.current) return;
    const pose = fitUnit(unit, view.preset, size.width, size.height);
    const requested = framed.current !== null && framed.current !== view;
    framed.current = view;
    controls.current.minZoom = Math.min(8, pose.zoom);
    if (requested && !reducedMotion) {
      goal.current = pose;
    } else {
      goal.current = null;
      applyPose(camera, controls.current, pose);
    }
  }, [unit, size.width, size.height, camera, view]);

  useFrame((_, delta) => {
    const pose = goal.current;
    if (!pose || !controls.current) return;
    const step = 1 - Math.exp(-Math.min(delta, 0.05) * GLIDE_RATE);
    const target = controls.current.target.clone().lerp(pose.target, step);
    const now = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.current.target));
    const turn = THREE.MathUtils.euclideanModulo(pose.offset.theta - now.theta + Math.PI, Math.PI * 2) - Math.PI;
    const tilt = pose.offset.phi - now.phi;
    const zoom = THREE.MathUtils.lerp(camera.zoom, pose.zoom, step);
    const arrived =
      Math.abs(turn) + Math.abs(tilt) < 0.002 && target.distanceTo(pose.target) < 0.02 && Math.abs(zoom - pose.zoom) < 0.02;
    if (arrived) goal.current = null;
    applyPose(camera, controls.current, arrived ? pose : {
      zoom,
      target,
      offset: new THREE.Spherical(pose.offset.radius, now.phi + tilt * step, now.theta + turn * step),
    });
  });

  return (
    <>
      <OrthographicCamera makeDefault position={PRESETS.Iso.toArray()} zoom={14} near={-100} far={300} />
      <OrbitControls
        ref={controls}
        enableDamping
        dampingFactor={0.08}
        maxZoom={28}
        maxPolarAngle={Math.PI / 2.15}
        onStart={() => {
          held.current = true;
          goal.current = null;
        }}
        onChange={() => held.current && onMoved()}
        onEnd={() => {
          held.current = false;
        }}
      />
    </>
  );
}
