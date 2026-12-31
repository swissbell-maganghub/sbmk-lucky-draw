import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import type { StageViewState } from "@/lib/data";
import type { SyncedDrawState } from "@/lib/draw-sync";
import { publishStageSnapshot } from "@/lib/stage-hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_STAGE_STATES = new Set<StageViewState>(["standby", "showcase", "rolling", "winner"]);

async function requireAuth(req: NextRequest): Promise<boolean> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);
  return Boolean(session);
}

export async function POST(req: NextRequest) {
  if (!(await requireAuth(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { snapshot?: SyncedDrawState };
    const snapshot = body?.snapshot;
    if (!snapshot || typeof snapshot !== "object" || !ALLOWED_STAGE_STATES.has(snapshot.stageState)) {
      return NextResponse.json({ error: "Invalid stage snapshot payload." }, { status: 400 });
    }

    const result = publishStageSnapshot(snapshot);
    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ error: "Failed to publish stage event." }, { status: 500 });
  }
}
