"use client";

import { OrbitControls, OrthographicCamera } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Component, type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { HAZARD_COLOR } from "@/lib/hazards";
import type { ClashVisual, PermitVisual, PlantViewport3DProps } from "@/lib/types";
import { CLASH_RING, ClashMarker } from "./ClashMarker";
import { PermitHazard } from "./PermitHazard";
import { PlantStructure } from "./PlantStructure";
import { LabelLayer, LabelProjector, type SceneLabel } from "./SceneLabels";
import { isLive, type PlantSize, toScene } from "./space";

const VIEW_OFFSET = new THREE.Vector3(46, 38, 46);
const NARROW_PX = 520;
const STAIR_REACH = 4.4;

/** Zoom and target that centre the whole unit, stair tower and rack included, in the container. */
function fitUnit(unit: PlantSize, width: number, height: number) {
  const back = VIEW_OFFSET.clone().normalize();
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
  };
}

function CameraRig({ unit, resetCount }: { unit: PlantSize; resetCount: number }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const size = useThree((state) => state.size);
  const camera = useThree((state) => state.camera);

  useLayoutEffect(() => {
    const { zoom, target } = fitUnit(unit, size.width, size.height);
    camera.position.copy(target).add(VIEW_OFFSET);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    if (!controls.current) return;
    controls.current.minZoom = Math.min(8, zoom);
    controls.current.target.copy(target);
    controls.current.update();
  }, [unit, size.width, size.height, camera, resetCount]);

  return (
    <>
      <OrthographicCamera makeDefault position={VIEW_OFFSET.toArray()} zoom={14} near={-100} far={300} />
      <OrbitControls ref={controls} enableDamping dampingFactor={0.08} maxZoom={28} maxPolarAngle={Math.PI / 2.15} />
    </>
  );
}

function clashLabel(unit: PlantSize, clash: ClashVisual): SceneLabel {
  const { x, y, z } = clash.impactPoint;
  const [sx, sy, sz] = toScene(unit, x, y, z);
  return {
    id: `${clash.permitAId}${clash.permitBId}`,
    position: [sx + CLASH_RING * 0.8, sy, sz + CLASH_RING * 0.8],
    anchor: "top",
    node: (
      <div className="num rounded-[2px] border border-stop bg-[#1c0d10] px-2 py-1 text-[11px] leading-tight">
        <div className="font-semibold text-[#ff8080]">23P01 clash</div>
        <div>{clash.permitACode} / {clash.permitBCode}</div>
      </div>
    ),
  };
}

function deckLabel(unit: PlantSize, z: number, index: number): SceneLabel {
  return {
    id: `deck-${index}`,
    position: toScene(unit, 0, unit.depthM, z),
    anchor: "right",
    node: (
      <div className="num flex gap-2 text-[10px] text-muted max-sm:rounded-[2px] max-sm:bg-canvas/70 max-sm:px-1 sm:pr-2.5">
        <span className="text-ink max-sm:hidden">Deck {index}</span>
        <span>{z.toFixed(1)} m</span>
      </div>
    ),
  };
}

function permitLabel(unit: PlantSize, permit: PermitVisual, selected: boolean, onSelect: (id: string) => void): SceneLabel {
  const top = Math.max(permit.zTop, unit.deckHeightsM[permit.deckIndex]);
  return {
    id: permit.id,
    position: toScene(unit, permit.x, permit.y, top + 0.8),
    anchor: "bottom",
    node: (
      <button
        type="button"
        onClick={() => onSelect(permit.id)}
        className={`num pointer-events-auto flex items-center gap-1.5 rounded-[2px] border px-1.5 py-0.5 text-[10px] ${
          selected ? "border-ink bg-row text-ink" : "border-rule bg-canvas/90 text-[#c3cad6] hover:text-ink"
        }`}
      >
        <span className="size-1.5" style={{ background: HAZARD_COLOR[permit.hazardType] }} />
        {permit.ptwCode}
      </button>
    ),
  };
}

function Lighting() {
  return (
    <>
      <hemisphereLight args={["#b8d0eb", "#12161e", 0.65]} />
      <directionalLight
        position={[32, 48, 28]}
        intensity={2.1}
        color="#fff4e4"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={36}
        shadow-camera-bottom={-36}
        shadow-camera-far={130}
        shadow-bias={-0.0006}
      />
      <directionalLight position={[-28, 20, -24]} intensity={0.75} color="#7dd3fc" />
    </>
  );
}

function ViewportUnavailable() {
  return (
    <div className="grid h-full place-items-center p-6 text-center text-muted">
      <p className="max-w-[34ch]">
        The 3D view needs WebGL 2, which this browser has turned off. Permits, clash checks and wind controls still work.
      </p>
    </div>
  );
}

class ViewportBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <ViewportUnavailable /> : this.props.children;
  }
}

function supportsWebGL2(): boolean {
  const context = document.createElement("canvas").getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
}

export function PlantViewport3D(props: PlantViewport3DProps) {
  const { unit, windDeg, windSpeedKt, currentHour, permits, clashes, selectedPermitId, onSelectPermit, showGistBuffer } = props;
  const [webgl] = useState(supportsWebGL2);
  const [resetCount, setResetCount] = useState(0);
  const resetView = useCallback(() => setResetCount((n) => n + 1), []);
  const labelLayer = useRef<HTMLDivElement>(null);

  const live = useMemo(
    () => new Set(permits.filter((p) => isLive(p, currentHour)).map((p) => p.id)),
    [permits, currentHour]
  );
  const liveClashes = useMemo(
    () => clashes.filter((c) => live.has(c.permitAId) && live.has(c.permitBId)),
    [clashes, live]
  );
  const labels = useMemo(
    () => [
      ...liveClashes.map((c) => clashLabel(unit, c)),
      ...unit.deckHeightsM.map((z, i) => deckLabel(unit, z, i)),
      ...permits
        .filter((p) => live.has(p.id) || p.id === selectedPermitId)
        .map((p) => permitLabel(unit, p, p.id === selectedPermitId, onSelectPermit)),
    ],
    [unit, liveClashes, permits, live, selectedPermitId, onSelectPermit]
  );

  if (!webgl) return <ViewportUnavailable />;

  return (
    <ViewportBoundary>
      <div className="relative isolate h-full overflow-hidden [&_*]:touch-pan-y!" onDoubleClick={resetView}>
        <Canvas flat shadows="percentage" dpr={[1, 2]} gl={{ antialias: true, powerPreference: "high-performance" }}>
          <color attach="background" args={["#0a0c10"]} />
          <CameraRig unit={unit} resetCount={resetCount} />
          <Lighting />
          <PlantStructure unit={unit} />
          {permits.map((permit) => (
            <PermitHazard
              key={permit.id}
              unit={unit}
              permit={permit}
              live={live.has(permit.id)}
              selected={permit.id === selectedPermitId}
              showGistBuffer={showGistBuffer}
              windDeg={windDeg}
              windSpeedKt={windSpeedKt}
              onSelect={onSelectPermit}
            />
          ))}
          {liveClashes.map((c) => (
            <ClashMarker key={`${c.permitAId}${c.permitBId}`} unit={unit} clash={c} />
          ))}
          <LabelProjector labels={labels} layer={labelLayer} />
        </Canvas>
        <LabelLayer labels={labels} layer={labelLayer} />
        <button type="button" className="btn absolute top-3 right-3 z-10" onClick={resetView}>
          Reset view
        </button>
      </div>
    </ViewportBoundary>
  );
}
