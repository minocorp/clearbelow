import type { PointerEvent } from "react";
import { compassLabel } from "@/lib/geometry";
import type { WindRoseSector } from "@/lib/types";

const OUTER = 82;
const INNER = 40;
const BEZEL = 86;
const BEARINGS = Array.from({ length: 16 }, (_, i) => i * 22.5);

function polar(deg: number, r: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * r, -Math.cos(a) * r];
}

const point = (deg: number, r: number) => polar(deg, r).map((n) => n.toFixed(2)).join(" ");

function wedge(centerDeg: number): string {
  const [from, to] = [centerDeg - 10.6, centerDeg + 10.6];
  return `M${point(from, INNER)}L${point(from, OUTER)}A${OUTER} ${OUTER} 0 0 1 ${point(to, OUTER)}L${point(to, INNER)}A${INNER} ${INNER} 0 0 0 ${point(from, INNER)}Z`;
}

interface WindRoseProps {
  sectors: WindRoseSector[];
  windDeg: number;
  onWind: (deg: number) => void;
}

/** Each sector is the direction the wind blows from. The vane points into the wind, its dashed tail downwind. */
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
      viewBox="-108 -108 216 216"
      role="img"
      aria-label={danger.length > 0 ? `Clashes when wind is from ${danger.join(", ")}` : "No wind direction causes a clash"}
      className="mx-auto block w-full max-w-[224px] cursor-grab touch-none select-none active:cursor-grabbing"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        turn(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && turn(e)}
    >
      <circle r="107" fill="transparent" />
      {sectors.map((s) => (
        <path key={s.sector_deg} d={wedge(s.sector_deg)} fill={s.clash_count > 0 ? "#ef4444" : "#10b981"} fillOpacity={s.clash_count > 0 ? 0.85 : 0.24}>
          <title>{`${s.sector_deg}° ${compassLabel(s.sector_deg)}: ${s.clash_count} clashes`}</title>
        </path>
      ))}
      <g fill="none" stroke="#465063">
        <circle r={BEZEL} />
        <circle r={INNER - 3} stroke="#333c4b" />
        <path d={BEARINGS.filter((deg) => deg % 45 !== 0).map((deg) => `M${point(deg, BEZEL)}L${point(deg, BEZEL + 4)}`).join("")} />
        <path d={BEARINGS.filter((deg) => deg % 45 === 0).map((deg) => `M${point(deg, BEZEL)}L${point(deg, BEZEL + 7)}`).join("")} stroke="#8b95a5" strokeWidth="1.5" />
      </g>
      {[0, 90, 180, 270].map((deg) => {
        const [x, y] = polar(deg, 101);
        return (
          <text key={deg} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="10" fontWeight="500" fill="#b6bfcc">
            {compassLabel(deg)}
          </text>
        );
      })}
      <g transform={`rotate(${windDeg})`}>
        <path d="M0 40V74M-4 69 0 75 4 69" fill="none" stroke="#06b6d4" strokeOpacity="0.6" strokeWidth="1.4" strokeDasharray="4 3" />
        <path d="M0 -84 5.5 -68 1.4 -70V18L6 24V36L0 31L-6 36V24L-1.4 18V-70L-5.5 -68Z" fill="#06b6d4" />
        <circle r="5" fill="#101319" stroke="#06b6d4" strokeWidth="2" />
      </g>
    </svg>
  );
}
