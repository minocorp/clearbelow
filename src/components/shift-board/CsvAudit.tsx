import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { auditCsvBatch, backendConfigured } from "@/lib/amplify";
import { buildSampleTurnaroundCsv, CSV_ROW_LIMIT, inspectTurnaroundCsv, parseTurnaroundCsv } from "@/lib/csv";
import { compassLabel } from "@/lib/geometry";
import { RULE_LABEL } from "@/lib/hazards";
import type { CsvAuditFinding } from "@/lib/types";

const PROBLEMS_SHOWN = 8;

type Audit =
  | { state: "idle" }
  | { state: "running"; name: string }
  | { state: "rejected"; name: string; problems: string[] }
  | { state: "done"; name: string; checked: number; latencyMs: number; findings: CsvAuditFinding[] };

function Findings({ findings }: { findings: CsvAuditFinding[] }) {
  if (findings.length === 0) {
    return <p className="border-t border-rule px-4 py-4 text-clear">No permit in this file clashes with another.</p>;
  }
  return (
    <div className="overflow-x-auto border-t border-rule">
      <table className="w-full text-left text-[12px]">
        <thead className="text-[11px] text-muted">
          <tr className="border-b border-rule [&>th]:px-2 [&>th]:py-2 [&>th]:font-normal [&>th:first-child]:pl-4">
            <th>Clash</th>
            <th>Permits</th>
            <th className="text-right">Z overlap (m)</th>
            <th title="Exact 2D Separating Axis Theorem intersection between footprint and rotated wind plume">SAT core</th>
            <th title="8-cell box[] discretization enforced by PostgreSQL 17 EXCLUDE USING gist">GiST buffer</th>
          </tr>
        </thead>
        <tbody>
          {findings.map((f) => (
            <tr key={`${f.rule_id}${f.permit_a_code}${f.permit_b_code}`} className="border-b border-rule align-top [&>td]:px-2 [&>td]:py-2.5 [&>td:first-child]:pl-4">
              <td>
                <span className="block">{RULE_LABEL[f.rule_id] ?? f.rule_id}</span>
                <span className="num block text-[10.5px] text-muted">{f.rule_id}</span>
                <span className={`block text-[11px] ${f.severity === "CRITICAL" ? "text-stop" : "text-ignition"}`}>
                  {f.severity.charAt(0) + f.severity.slice(1).toLowerCase()}
                </span>
              </td>
              <td className="num whitespace-nowrap">{f.permit_a_code}<br />{f.permit_b_code}</td>
              <td className="num text-right whitespace-nowrap">{f.z_overlap_min.toFixed(1)}–{f.z_overlap_max.toFixed(1)}</td>
              <td className={f.sat_core_hit ? "text-stop" : "text-muted"}>{f.sat_core_hit ? "Hit" : "Miss"}</td>
              <td className={f.gist_buffer_hit ? "text-stop" : "text-muted"}>{f.gist_buffer_hit ? "Hit" : "Miss"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-3">
      <dd className="num text-[18px] leading-none font-medium">{value}</dd>
      <dt className="mt-1.5 text-[11px] text-muted">{label}</dt>
    </div>
  );
}

export function CsvAudit({ windDeg, onClose }: { windDeg: number; onClose: () => void }) {
  const [audit, setAudit] = useState<Audit>({ state: "idle" });

  const run = async (name: string, text: string) => {
    const { rowCount, problems } = inspectTurnaroundCsv(text);
    if (rowCount > CSV_ROW_LIMIT) {
      problems.unshift(`${rowCount} permits in the file. Split it into files of ${CSV_ROW_LIMIT} or fewer.`);
    }
    if (problems.length > 0) {
      setAudit({ state: "rejected", name, problems });
      return;
    }
    setAudit({ state: "running", name });
    try {
      const permits = parseTurnaroundCsv(text);
      const { findings, latencyMs } = await auditCsvBatch(windDeg, permits);
      setAudit({ state: "done", name, checked: permits.length, latencyMs, findings });
    } catch (error) {
      setAudit({ state: "rejected", name, problems: [error instanceof Error ? error.message : "The audit did not complete."] });
    }
  };

  const downloadSample = () => {
    const blob = new Blob([buildSampleTurnaroundCsv()], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "clearbelow-50-permits-sample.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Sheet title="Batch permit CSV audit" placement="right" onClose={onClose}>
      <div className="space-y-3 p-4">
        <p className="max-w-[58ch] text-muted">
          Checks every pair of permits (up to {CSV_ROW_LIMIT} rows) for overlap in space, elevation and time, with wind from{" "}
          <span className="num text-ink">{windDeg}° {compassLabel(windDeg)}</span>.
        </p>
        {backendConfigured ? (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" onClick={() => run("50-permit turnaround sample", buildSampleTurnaroundCsv())}>
                Load 50-permit sample
              </button>
              <label className="btn focus-within:outline-2 focus-within:outline-ink">
                Upload CSV file
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) await run(file.name, await file.text());
                  }}
                />
              </label>
              <button type="button" className="btn" onClick={downloadSample}>
                Download sample CSV
              </button>
            </div>
            <p className="num text-[10.5px] leading-relaxed text-muted">
              Columns: ptw_code, title, contractor, hazard_type, deck_index, x_m, y_m, radius_m, z_bottom_m, z_top_m, plume_length_m, plume_half_w0_m, plume_half_w1_m, start_at, end_at
            </p>
          </>
        ) : (
          <p>The audit runs in PostgreSQL. This offline preview has no backend.</p>
        )}
      </div>
      <div aria-live="polite">
        {audit.state === "running" && <p className="border-t border-rule px-4 py-4 text-muted">Auditing {audit.name}</p>}
        {audit.state === "rejected" && (
          <div className="border-t border-rule px-4 py-4">
            <p className="font-semibold text-[#ff8080]">{audit.name} was not audited</p>
            <ul className="num mt-2 space-y-1 text-[12px]">
              {audit.problems.slice(0, PROBLEMS_SHOWN).map((problem) => <li key={problem}>{problem}</li>)}
            </ul>
            {audit.problems.length > PROBLEMS_SHOWN && (
              <p className="mt-2 text-muted">{audit.problems.length - PROBLEMS_SHOWN} more problems in this file</p>
            )}
          </div>
        )}
        {audit.state === "done" && (
          <>
            <p className="border-t border-rule px-4 py-2.5 font-semibold">{audit.name}</p>
            <dl className="grid grid-cols-3 divide-x divide-rule border-t border-rule">
              <Fact label="Permits checked" value={String(audit.checked)} />
              <Fact label="4D clashes" value={String(audit.findings.length)} />
              <Fact label="Audit round trip" value={`${audit.latencyMs.toFixed(1)} ms`} />
            </dl>
            <Findings findings={audit.findings} />
          </>
        )}
      </div>
    </Sheet>
  );
}
