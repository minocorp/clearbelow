import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { backendConfigured } from "@/lib/amplify";
import type { RaceAttemptResult } from "@/lib/types";

const RACE_WIND_DEG = 315;
const STATUS_TEXT: Record<number, string> = { 201: "Created", 409: "Conflict", 500: "Internal Server Error" };

const SUPERVISORS = [
  { role: "A", ptwCode: "PTW-2041", job: "Deck 3 hot work" },
  { role: "B", ptwCode: "PTW-2042", job: "Deck 1 flange break" },
] as const;

type Race = { state: "running" } | { state: "failed" } | { state: "done"; attempts: RaceAttemptResult[] };

async function approve(raceId: string, role: "A" | "B"): Promise<RaceAttemptResult> {
  const response = await fetch("/api/demo/race", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ raceId, role, windDeg: RACE_WIND_DEG }),
  });
  return response.json();
}

function outcome(attempts: RaceAttemptResult[]): string {
  const committed = attempts.filter((a) => a.committed);
  const refused = attempts.filter((a) => a.httpStatus === 409);
  if (committed.length === 1 && refused.length === 1) {
    return `PostgreSQL committed ${committed[0].ptwCode} and refused ${refused[0].ptwCode}. Whichever transaction lands first wins, so the result can swap on a re-run.`;
  }
  return "The race did not finish with one approval and one refusal. Run it again.";
}

function Attempt({ supervisor, attempt }: { supervisor: (typeof SUPERVISORS)[number]; attempt: RaceAttemptResult | undefined }) {
  const rows: Array<[string, string | number | undefined]> = attempt
    ? [
        ["Response time", `${attempt.durationMs.toFixed(1)} ms`],
        ["txid_current()", attempt.txid],
        ["sha256", attempt.auditHash],
        ["sqlstate", attempt.sqlstate],
        ["constraint", attempt.constraint],
        ["detail", attempt.detail],
      ]
    : [];
  return (
    <section className="min-w-0 p-4">
      <h3 className="font-semibold">Supervisor {supervisor.role}</h3>
      <p className="mt-0.5 text-muted"><span className="num">{supervisor.ptwCode}</span> {supervisor.job}</p>
      <p className={`num mt-4 text-[22px] leading-tight font-medium ${!attempt ? "text-muted" : attempt.committed ? "text-clear" : "text-stop"}`}>
        {attempt ? `${attempt.httpStatus} ${STATUS_TEXT[attempt.httpStatus] ?? ""}` : "Waiting"}
      </p>
      <dl className="mt-3 border-t border-rule sm:min-h-[210px]">
        {rows.filter(([, value]) => value !== undefined).map(([label, value]) => (
          <div key={label} className="grid grid-cols-[104px_1fr] gap-2 border-b border-rule py-1.5 text-[11.5px]">
            <dt className="num text-muted">{label}</dt>
            <dd className={`num min-w-0 break-all ${label === "detail" ? "max-h-24 overflow-y-auto text-muted" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ApprovalRace({ onRun }: { onRun: () => void }) {
  const [race, setRace] = useState<Race | null>(null);

  const run = async () => {
    onRun();
    setRace({ state: "running" });
    const raceId = crypto.randomUUID();
    try {
      const attempts = await Promise.all([approve(raceId, "A"), approve(raceId, "B")]);
      setRace((open) => open && { state: "done", attempts });
    } catch {
      setRace((open) => open && { state: "failed" });
    }
    await fetch(`/api/demo/race?raceId=${raceId}`, { method: "DELETE" }).catch(() => undefined);
  };

  const attempts = race?.state === "done" ? race.attempts : [];
  return (
    <section className="border-t border-rule px-4 pt-3 pb-4">
      <h2 className="text-[13px] font-semibold">Concurrent approval lock</h2>
      <p className="mt-1 text-[12px] text-muted">
        {backendConfigured
          ? "Two supervisors approve clashing permits at the same moment. The database accepts one."
          : "Needs the PostgreSQL backend, which this offline preview does not have."}
      </p>
      <button type="button" className="btn mt-3 w-full" disabled={!backendConfigured} onClick={run}>Run 2-supervisor race</button>
      {race && (
        <Sheet title="Concurrent approval lock" placement="center" onClose={() => setRace(null)}>
          <p className="border-b border-rule px-4 py-2.5 text-muted">
            Both requests leave this browser together. Alkylation Unit 4, wind from <span className="num">{RACE_WIND_DEG}° NW</span>.
          </p>
          <div className="grid divide-y divide-rule sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            {SUPERVISORS.map((s) => (
              <Attempt key={s.role} supervisor={s} attempt={attempts.find((a) => a.role === s.role)} />
            ))}
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-rule p-4">
            <p className="max-w-[64ch] flex-1 basis-64" aria-live="polite">
              {race.state === "running" && "Sending both approvals"}
              {race.state === "failed" && "The approval requests did not reach the server. Run the race again."}
              {race.state === "done" && outcome(race.attempts)}
            </p>
            <button type="button" className="btn" disabled={race.state === "running"} onClick={run}>Re-run race</button>
          </footer>
        </Sheet>
      )}
    </section>
  );
}
