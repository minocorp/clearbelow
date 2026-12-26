import { useFrame } from "@react-three/fiber";
import { type ReactNode, type RefObject, useMemo } from "react";
import * as THREE from "three";
import type { Vec3 } from "./space";

export interface SceneLabel {
  id: string;
  position: Vec3;
  /** Which side of the label touches the scene point. */
  anchor: "bottom" | "right" | "top";
  node: ReactNode;
}

const EDGE = 6;
const GAP = 3;

/** Plain DOM labels over the canvas. LabelProjector moves them, so no React work happens per frame. */
export function LabelLayer({ labels, layer }: { labels: SceneLabel[]; layer: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={layer} className="pointer-events-none absolute inset-0 overflow-hidden">
      {labels.map((label) => (
        <div key={label.id} className="invisible absolute top-0 left-0 w-max">{label.node}</div>
      ))}
    </div>
  );
}

/** Pins each label to its scene point, inside the viewport, below any earlier label it would cover. */
export function LabelProjector({ labels, layer }: { labels: SceneLabel[]; layer: RefObject<HTMLDivElement | null> }) {
  const point = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
    labels.forEach((label, i) => {
      const element = layer.current?.children[i];
      if (!(element instanceof HTMLElement)) return;
      const [w, h] = [element.offsetWidth, element.offsetHeight];
      point.set(...label.position).project(camera);
      const px = ((point.x + 1) / 2) * size.width - (label.anchor === "right" ? w : w / 2);
      const py = ((1 - point.y) / 2) * size.height - (label.anchor === "bottom" ? h : label.anchor === "right" ? h / 2 : 0);
      const x = THREE.MathUtils.clamp(px, EDGE, Math.max(EDGE, size.width - w - EDGE));
      let y = THREE.MathUtils.clamp(py, EDGE, Math.max(EDGE, size.height - h - EDGE));
      for (const other of placed.toSorted((a, b) => a.y - b.y)) {
        const covers = x < other.x + other.w && other.x < x + w && y < other.y + other.h + GAP && other.y < y + h + GAP;
        if (covers) y = other.y + other.h + GAP;
      }
      placed.push({ x, y, w, h });
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      element.style.visibility = "visible";
    });
  });
  return null;
}
