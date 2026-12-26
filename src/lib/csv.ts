import type { CsvPermitInput, HazardType } from "./types";

const VALID_HAZARDS = new Set<HazardType>([
  "IGNITION",
  "FLAMMABLE_OPEN",
  "CRANE_LIFT",
  "RADIOGRAPHY",
  "CONFINED_SPACE",
  "COLD_WORK",
  "SCAFFOLD",
]);

export const CSV_ROW_LIMIT = 50;

const REQUIRED_COLUMNS = ["ptw_code", "hazard_type", "x_m", "y_m", "radius_m", "z_bottom_m", "z_top_m", "start_at", "end_at"];
const NUMERIC_COLUMNS = [
  "x_m", "y_m", "radius_m", "z_bottom_m", "z_top_m", "plume_length_m", "plume_half_w0_m", "plume_half_w1_m",
];

function readLines(csvText: string): string[] {
  return csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
}

/**
 * Lists every reason a file must not be audited. parseTurnaroundCsv() fills gaps with
 * defaults, so a misspelled hazard or missing coordinate would otherwise pass as clear.
 */
export function inspectTurnaroundCsv(csvText: string): { rowCount: number; problems: string[] } {
  const lines = readLines(csvText);
  if (lines.length < 2) return { rowCount: 0, problems: ["The file has no permit rows."] };

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((name) => !headers.includes(name));
  if (missing.length > 0) {
    return { rowCount: lines.length - 1, problems: [`Missing columns: ${missing.join(", ")}`] };
  }

  const problems: string[] = [];
  lines.slice(1).forEach((line, i) => {
    const cols = line.split(",").map((c) => c.trim());
    const value = (name: string) => cols[headers.indexOf(name)] ?? "";
    const row = value("ptw_code") || `Row ${i + 1}`;
    if (cols.length !== headers.length) {
      problems.push(`${row}: ${cols.length} values for ${headers.length} columns`);
      return;
    }
    if (!VALID_HAZARDS.has(value("hazard_type").toUpperCase() as HazardType)) {
      problems.push(`${row}: unknown hazard type "${value("hazard_type")}"`);
    }
    for (const name of NUMERIC_COLUMNS) {
      const required = REQUIRED_COLUMNS.includes(name);
      if (headers.includes(name) && ((required && value(name) === "") || Number.isNaN(Number(value(name))))) {
        problems.push(`${row}: ${name} is not a number`);
      }
    }
    if (Number(value("z_top_m")) <= Number(value("z_bottom_m"))) {
      problems.push(`${row}: z_top_m must be above z_bottom_m`);
    }
    if (!(Date.parse(value("start_at")) < Date.parse(value("end_at")))) {
      problems.push(`${row}: start_at must be a time before end_at`);
    }
  });
  return { rowCount: lines.length - 1, problems };
}

export function parseTurnaroundCsv(csvText: string): CsvPermitInput[] {
  const lines = readLines(csvText);
  if (lines.length < 2) return [];

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name);

  const permits: CsvPermitInput[] = [];
  for (let i = 1; i < lines.length && permits.length < CSV_ROW_LIMIT; i++) {
    const cols = lines[i].split(",").map((c) => c.trim());
    const hazardRaw = (cols[idx("hazard_type")] || "COLD_WORK").toUpperCase() as HazardType;
    const hazard = VALID_HAZARDS.has(hazardRaw) ? hazardRaw : "COLD_WORK";
    const zBot = Number(cols[idx("z_bottom_m")] ?? 0);
    const zTop = Number(cols[idx("z_top_m")] ?? Math.max(zBot + 4.7, 4.7));

    permits.push({
      ptw_code: cols[idx("ptw_code")] || `CSV-${100 + i}`,
      title: cols[idx("title")] || `${hazard} Task #${i}`,
      contractor: cols[idx("contractor")] || "Turnaround Crew",
      hazard_type: hazard,
      deck_index: Number(cols[idx("deck_index")] ?? 0),
      x_m: Number(cols[idx("x_m")] ?? 10),
      y_m: Number(cols[idx("y_m")] ?? 10),
      radius_m: Number(cols[idx("radius_m")] ?? 2.5),
      z_bottom_m: zBot,
      z_top_m: zTop > zBot ? zTop : zBot + 4.7,
      plume_length_m: Number(cols[idx("plume_length_m")] ?? 0),
      plume_half_w0_m: Number(cols[idx("plume_half_w0_m")] ?? 1.2),
      plume_half_w1_m: Number(cols[idx("plume_half_w1_m")] ?? 4.0),
      start_at: cols[idx("start_at")] || "2027-01-10T08:00:00Z",
      end_at: cols[idx("end_at")] || "2027-01-10T11:00:00Z",
    });
  }
  return permits;
}

/**
 * Generates a realistic 50-permit Turnaround CSV containing 4 planted 4D clashes
 * (spark drop x flange, crane x crane, crane x flange, radiography x radiography).
 */
export function buildSampleTurnaroundCsv(): string {
  const header =
    "ptw_code,title,contractor,hazard_type,deck_index,x_m,y_m,radius_m,z_bottom_m,z_top_m,plume_length_m,plume_half_w0_m,plume_half_w1_m,start_at,end_at";
  const rows: string[] = [
    // Planted Clash 1: Deck 3 Ignition x Deck 1 Flange Plume (315 deg NW)
    "PTW-3001,Deck 3 Pipe Rack Arc Weld,Apex Mech,IGNITION,3,22,18,3,0,14.1,0,1.2,1.2,2027-01-10T13:00:00Z,2027-01-10T16:00:00Z",
    "PTW-3002,Deck 1 Light HC Flange Break,Vanguard Pipe,FLAMMABLE_OPEN,1,14,26,2,0,5.5,16,1.2,4.2,2027-01-10T12:30:00Z,2027-01-10T15:30:00Z",
    // Planted Clash 2: Symmetric Crane x Crane
    "PTW-3003,East Exchanger Bundle Lift,Titan Rigging,CRANE_LIFT,2,32,10,4,0,14.1,0,1.2,1.2,2027-01-10T08:00:00Z,2027-01-10T11:30:00Z",
    "PTW-3004,North Relief Stack Lift,Omega Crane,CRANE_LIFT,2,34,11,4,0,14.1,0,1.2,1.2,2027-01-10T10:00:00Z,2027-01-10T12:00:00Z",
    // Planted Clash 3: Symmetric Radiography x Radiography
    "PTW-3005,West Header Gamma NDT,NDT Global,RADIOGRAPHY,0,8,8,5,0,4.7,0,1.2,1.2,2027-01-10T16:00:00Z,2027-01-10T18:00:00Z",
    "PTW-3006,Sump Elbow Gamma NDT,Spectra NDT,RADIOGRAPHY,0,11,9,5,0,4.7,0,1.2,1.2,2027-01-10T16:30:00Z,2027-01-10T18:00:00Z",
    // Planted Clash 4: Confined Space x Overhead Ignition
    "PTW-3007,Tower Manway Vessel Entry,Rescue Crew,CONFINED_SPACE,0,28,28,3,0,4.7,0,1.2,1.2,2027-01-10T09:00:00Z,2027-01-10T12:00:00Z",
    "PTW-3008,Deck 2 Grating Torch Cut,WeldPro,IGNITION,2,28,28,2.5,0,9.4,0,1.2,1.2,2027-01-10T10:00:00Z,2027-01-10T12:30:00Z",
  ];

  const contractors = ["Plant Ops", "Kestrel Access", "InsulPro", "BoltTech", "Metro Valve"];
  for (let i = 9; i <= 50; i++) {
    const deck = i % 4;
    const x = 4 + ((i * 7) % 32);
    const y = 4 + ((i * 11) % 32);
    const zBot = +(deck * 4.7).toFixed(1);
    const zTop = +((deck + 1) * 4.7).toFixed(1);
    const startH = 6 + (i % 9);
    const endH = startH + 2;
    const hazard = i % 3 === 0 ? "SCAFFOLD" : "COLD_WORK";
    rows.push(
      `PTW-${3000 + i},Routine Bay ${deck}-${i % 16} Inspection,${contractors[i % contractors.length]},${hazard},${deck},${x},${y},2.0,${zBot},${zTop},0,1.2,1.2,2027-01-10T${String(startH).padStart(2, "0")}:00:00Z,2027-01-10T${String(endH).padStart(2, "0")}:00:00Z`
    );
  }
  return [header, ...rows].join("\n");
}
