"use client";

import { Canvas } from "@react-three/fiber";
import { Component, type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { HAZARD_COLOR } from "@/lib/hazards";
import type { ClashVisual, PermitVisual, PlantViewport3DProps } from "@/lib/types";
import { CameraRig, type Preset, type View } from "./CameraRig";
import { CLASH_RING, ClashMarker } from "./ClashMarker";
import { PermitHazard } from "./PermitHazard";
import { PlantStructure } from "./PlantStructure";
import { LabelLayer, LabelProjector, type SceneLabel } from "./SceneLabels";
import { isLive, type PlantSize, toScene } from "./space";
import { ViewToolbar } from "./ViewToolbar";

function clashLabel(unit: PlantSize, clash: ClashVisual): SceneLabel {
  const { x, y, z } = clash.impactPoint;
  const [sx, sy, sz] = toScene(unit, x, y, z);
  return {
    id: `${clash.permitAId}${clash.permitBId}`,
    position: [sx + CLASH_RING * 0.8, sy, sz + CLASH_RING * 0.8],
    anchor: "top",
    node: (
      <div
        className="num pointer-events-auto rounded-[2px] border border-stop bg-[#1c0d10] px-2 py-1 text-[11px] leading-tight"
        title="PostgreSQL 17 SQLSTATE 23P01: exclusion_violation on permit_conflict_tokens"
      >
        <div className="font-semibold text-[#ff8080]">PG17 23P01 clash</div>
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
      <div className="num flex gap-2 text-[10px] text-muted max-sm:-translate-x-1 max-sm:rounded-[2px] max-sm:bg-canvas/85 max-sm:px-1 sm:pr-2.5">
        <span className="text-ink max-sm:hidden">Deck {index}</span>
        <span>{z.toFixed(1)} m</span>
      </div>
    ),
  };
}

function permitLabel(unit: PlantSize, permit: PermitVisual, selected: boolean, onSelect: (id: string) => void): SceneLabel {
  const stopped = permit.status === "AUTO_SUSPENDED";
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
        } ${stopped ? "border-[#8a3036]!" : ""}`}
      >
        <span className="size-1.5" style={{ background: HAZARD_COLOR[permit.hazardType] }} />
        <span className={stopped ? "text-muted line-through" : ""}>{permit.ptwCode}</span>
        {stopped && <span className="text-[#ff8080]">Stop work</span>}
      </button>
    ),
  };
}

function isFocalPermit(permit: PermitVisual, live: boolean, selected: boolean): boolean {
  if (selected) return true;
  if (permit.status === "CLASH" || permit.status === "AUTO_SUSPENDED" || permit.status === "SHIELDED") return true;
  return live && permit.hazardType !== "COLD_WORK" && permit.hazardType !== "SCAFFOLD";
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
  const { unit, windDeg, windSpeedKt, currentHour, permits, clashes, selectedPermitId, onSelectPermit, showGistBuffer, onShowGistBuffer } = props;
  const [webgl] = useState(supportsWebGL2);
  const [view, setView] = useState<View>({ preset: "Iso" });
  const [moved, setMoved] = useState(false);
  const frame = useCallback((preset: Preset) => {
    setView({ preset });
    setMoved(false);
  }, []);
  const resetView = useCallback(() => frame("Iso"), [frame]);
  const markMoved = useCallback(() => setMoved(true), []);
  const labelLayer = useRef<HTMLDivElement>(null);

  const live = useMemo(
    () => new Set(permits.filter((p) => isLive(p, currentHour)).map((p) => p.id)),
    [permits, currentHour]
  );
  const liveClashes = useMemo(
    () => clashes.filter((c) => live.has(c.permitAId) && live.has(c.permitBId)),
    [clashes, live]
  );
  const showDeckLabels = view.preset !== "Top" || moved;
  const labels = useMemo(
    () => [
      ...liveClashes.map((c) => clashLabel(unit, c)),
      ...(showDeckLabels ? unit.deckHeightsM.map((z, i) => deckLabel(unit, z, i)) : []),
      ...permits
        .filter((p) => isFocalPermit(p, live.has(p.id), p.id === selectedPermitId))
        .map((p) => permitLabel(unit, p, p.id === selectedPermitId, onSelectPermit)),
    ],
    [unit, liveClashes, showDeckLabels, permits, live, selectedPermitId, onSelectPermit]
  );

  if (!webgl) return <ViewportUnavailable />;

  return (
    <ViewportBoundary>
      <div className="relative isolate h-full overflow-hidden [&_*]:touch-pan-y!" onDoubleClick={resetView}>
        <Canvas flat shadows="percentage" dpr={[1, 2]} gl={{ antialias: true, powerPreference: "high-performance" }}>
          <color attach="background" args={["#0a0c10"]} />
          <CameraRig unit={unit} view={view} onMoved={markMoved} />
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
        <ViewToolbar
          preset={moved ? null : view.preset}
          onPreset={frame}
          onReset={resetView}
          showGistBuffer={showGistBuffer}
          onShowGistBuffer={onShowGistBuffer}
        />
      </div>
    </ViewportBoundary>
  );
}
