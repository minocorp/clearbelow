import type { PointerEvent } from "react";
import { compassLabel } from "@/lib/geometry";
import type { WindRoseSector } from "@/lib/types";

const OUTER = 84;
const INNER = 40;

function polar(deg: number, r: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * r, -Math.cos(a) * r];
}

function wedge(centerDeg: number): string {
  const [from, to] = [centerDeg - 10.6, centerDeg + 10.6];
  const p = (deg: number, r: number) => polar(deg, r).map((n) => n.toFixed(2)).join(" ");
  return `M${p(from, INNER)}L${p(from, OUTER)}A${OUTER} ${OUTER} 0 0 1 ${p(to, OUTER)}L${p(to, INNER)}A${INNER} ${INNER} 0 0 0 ${p(from, INNER)}Z`;
}

interface WindRoseProps {
  sectors: WindRoseSector[];
  windDeg: number;
  onWind: (deg: number) => void;
}

/** Each sector is the direction the wind blows from. The needle's long end points into the wind. */
export function WindRose({ sectors, windDeg, onWind }: WindRoseProps) {
  const turn = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - (box.left + box.width / 2);
    const y = event.clientY - (box.top + box.height / 2);
    onWind((Math.round((Math.atan2(x, -y) * 180) / Math.PI) + 360) % 360);
  };
  const danger = sectors.filter((s) => s.clash_count > 0).map((s) => compassLabel(s.sector_deg));

  return (
    <svg
      viewBox="-104 -104 208 208"
      role="img"
      aria-label={danger.length > 0 ? `Clashes when wind is from ${danger.join(", ")}` : "No wind direction causes a clash"}
      className="mx-auto block w-full max-w-[216px] cursor-grab touch-none select-none active:cursor-grabbing"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        turn(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && turn(e)}
    >
      <circle r="103" fill="transparent" />
      {sectors.map((s) => (
        <path key={s.sector_deg} d={wedge(s.sector_deg)} fill={s.clash_count > 0 ? "#ef4444" : "#10b981"} fillOpacity={s.clash_count > 0 ? 0.85 : 0.24}>
          <title>{`${s.sector_deg}° ${compassLabel(s.sector_deg)}: ${s.clash_count} clashes`}</title>
        </path>
      ))}
      {[0, 90, 180, 270].map((deg) => {
        const [x, y] = polar(deg, 95);
        return (
          <text key={deg} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="10" fill="#8b95a5">
            {compassLabel(deg)}
          </text>
        );
      })}
      <g transform={`rotate(${windDeg})`}>
        <path d="M0 -88 5.5 -72 1.4 -74V34H-1.4V-74L-5.5 -72Z" fill="#06b6d4" />
        <circle r="5" fill="#101319" stroke="#06b6d4" strokeWidth="2" />
      </g>
    </svg>
  );
}
