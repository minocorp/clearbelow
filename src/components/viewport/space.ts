import type { PermitVisual, PlantViewport3DProps } from "@/lib/types";

export type Vec3 = [number, number, number];
export type PlantSize = PlantViewport3DProps["unit"];

/**
 * Plant metres (x east, y north, z up) to scene units, centred on the slab.
 * South is +X and west is +Z, so the default camera looks in from the south-west corner.
 */
export function toScene(unit: PlantSize, x: number, y: number, z: number): Vec3 {
  return [unit.depthM / 2 - y, z, unit.widthM / 2 - x];
}

/** Turns an object built along +X to point along a compass bearing. */
export function bearingToRotationY(bearingDeg: number): number {
  return Math.PI - (bearingDeg * Math.PI) / 180;
}

export function isLive(permit: PermitVisual, hour: number): boolean {
  return hour >= permit.startHour && hour < permit.endHour;
}

export const reducedMotion =
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
