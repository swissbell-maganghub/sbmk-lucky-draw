import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import type { OperatorPersistedState } from "@/lib/draw-sync";
import { readServerState, writeServerState } from "@/lib/server-state";

async function requireAuth(req: NextRequest): Promise<boolean> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);
  return Boolean(session);
}

export async function GET(req: NextRequest) {
  if (!(await requireAuth(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const state = await readServerState();
    return NextResponse.json({ state });
  } catch {
    return NextResponse.json({ error: "Failed to read server state." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!(await requireAuth(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = (await req.json()) as { state?: OperatorPersistedState };
    if (!body?.state || !Array.isArray(body.state.prizes) || !Array.isArray(body.state.rooms)) {
      return NextResponse.json({ error: "Invalid state payload." }, { status: 400 });
    }
    await writeServerState(body.state);
    return NextResponse.json({ ok: true, savedAt: Date.now() });
  } catch {
    return NextResponse.json({ error: "Failed to save state to server." }, { status: 500 });
  }
}
