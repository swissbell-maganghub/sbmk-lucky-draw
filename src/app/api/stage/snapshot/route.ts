import { NextResponse } from "next/server";
import {
  buildFallbackSnapshotFromDisk,
  getStageReplaySnapshot,
  getStageSubscriberCount,
} from "@/lib/stage-hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = getStageReplaySnapshot() ?? (await buildFallbackSnapshotFromDisk());
  const subscribers = getStageSubscriberCount();
  return NextResponse.json(
    { snapshot, subscribers },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}
