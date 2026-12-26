import type { HazardBox2D, PermitRow } from "./types";

export const SHIFT_DATE = "2027-01-10";
export const SHIFT_START = 6;
export const SHIFT_END = 19;

/**
 * Exact 1:1 mirror of PostgreSQL public.build_hazard_boxes() so the 3D viewport
 * renders the exact PG17 GiST exclusion buffer cells with 0% UI-vs-DB desync.
 */
export function buildHazardBoxes(
  x: number,
  y: number,
  radius: number,
  plumeLen: number,
  w0: number,
  w1: number,
  windDeg: number,
  cells = 8
): HazardBox2D[] {
  const eps = 1e-5;
  const rad = ((windDeg + 180) * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = Math.cos(rad);

  if (plumeLen <= 0) {
    const r = Math.max(radius - eps, 0.01);
    return [{ minX: x - r, minY: y - r, maxX: x + r, maxY: y + r }];
  }

  const out: HazardBox2D[] = [];
  for (let i = 1; i <= cells; i++) {
    const f = (i - 0.5) / cells;
    const cx = x + dx * plumeLen * f;
    const cy = y + dy * plumeLen * f;
    const half = Math.max(w0 + (w1 - w0) * f - eps, 0.1);
    out.push({
      minX: cx - half,
      minY: cy - half,
      maxX: cx + half,
      maxY: cy + half,
    });
  }
  return out;
}

export function parseWorkWindowHours(tstzrange: string): { startHour: number; endHour: number } {
  const matches = tstzrange.match(/\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})/g);
  if (!matches || matches.length < 2) {
    return { startHour: 12, endHour: 16 };
  }
  const toHour = (s: string) => {
    const parts = s.slice(-5).split(":");
    return Number(parts[0]) + Number(parts[1]) / 60;
  };
  return { startHour: toHour(matches[0]), endHour: toHour(matches[1]) };
}

export function compassLabel(deg: number): string {
  const dirs = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
  ];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export function formatHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function computeImpactPoint(
  permitA: PermitRow,
  permitB: PermitRow,
  zOverlapMin: number,
  zOverlapMax: number
): { x: number; y: number; z: number } {
  // Prefer the vertical ignition/crane column center when paired with a plume
  const anchor = permitA.plume_length_m > 0 ? permitB : permitA;
  return {
    x: anchor.x_m,
    y: anchor.y_m,
    z: (zOverlapMin + zOverlapMax) / 2,
  };
}
