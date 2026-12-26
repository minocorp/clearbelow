import { NextResponse } from "next/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const RACE_WIND_DEG = 315;
const RATE_WINDOW_MS = 60_000;
const MAX_POSTS_PER_WINDOW = 24; // 12 concurrent 2-supervisor races / minute / IP
const hitsByIp = new Map<string, number[]>();

function isRateLimited(req: Request): boolean {
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = (forwarded?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
  const now = Date.now();
  const recent = (hitsByIp.get(ip) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= MAX_POSTS_PER_WINDOW) {
    hitsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  hitsByIp.set(ip, recent);
  if (hitsByIp.size > 500) {
    for (const [k, list] of hitsByIp) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) hitsByIp.delete(k);
    }
  }
  return false;
}

function getServiceClient() {
  const url = process.env.AMPLIFY_BACKEND_URL;
  if (!url) {
    throw new Error("AMPLIFY_BACKEND_URL is not configured on the server.");
  }
  return createClient(url, {
    awsCredentialsProvider: fromNodeProviderChain(),
  });
}

export async function POST(req: Request) {
  if (isRateLimited(req)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Wait a moment before running another concurrency race." },
      { status: 429 }
    );
  }

  const t0 = performance.now();
  let body: { raceId?: string; role?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const raceId = body.raceId ?? "";
  const role = body.role === "A" || body.role === "B" ? body.role : null;

  if (!UUID_RE.test(raceId) || !role) {
    return NextResponse.json({ error: "raceId (UUID) and role ('A' | 'B') are required" }, { status: 400 });
  }

  const admin = getServiceClient();
  const { data, error } = await admin.rpc("exec_demo_race_tx", {
    p_race_id: raceId,
    p_role: role,
    p_wind_deg: RACE_WIND_DEG,
  });

  const durationMs = Math.round((performance.now() - t0) * 10) / 10;

  if (error) {
    const isExclusion = error.code === "23P01" || error.code === "WRITE_CONFLICT";
    const constraint = isExclusion
      ? error.message?.includes("pct_sym_4d_excl")
        ? "pct_sym_4d_excl"
        : "pct_asym_4d_excl"
      : undefined;
    return NextResponse.json(
      {
        role,
        ptwCode: role === "A" ? "PTW-2041" : "PTW-2042",
        httpStatus: isExclusion ? 409 : 500,
        committed: false,
        durationMs,
        sqlstate: error.code || undefined,
        constraint,
        detail: error.details ?? error.message,
      },
      { status: isExclusion ? 409 : 500 }
    );
  }

  const row = Array.isArray(data) ? data[0] : data;
  return NextResponse.json(
    {
      role,
      ptwCode: row?.ptw_code ?? (role === "A" ? "PTW-2041" : "PTW-2042"),
      httpStatus: 201,
      committed: true,
      durationMs,
      txid: Number(row?.txid ?? 0),
      auditHash: row?.audit_hash ?? "",
    },
    { status: 201 }
  );
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const raceId = url.searchParams.get("raceId") ?? "";
  if (!UUID_RE.test(raceId)) {
    return NextResponse.json({ error: "Valid raceId UUID required" }, { status: 400 });
  }
  const admin = getServiceClient();
  await admin.rpc("cleanup_demo_race", { p_race_id: raceId });
  return NextResponse.json({ cleaned: true, raceId });
}
