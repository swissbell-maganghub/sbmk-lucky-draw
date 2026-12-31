import { NextRequest } from "next/server";
import {
  buildFallbackSnapshotFromDisk,
  formatSseEvent,
  getStageReplaySnapshot,
  subscribeStage,
} from "@/lib/stage-hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 15_000;

export async function GET(req: NextRequest) {
  const encoder = new TextEncoder();
  const initialSnapshot = getStageReplaySnapshot() ?? (await buildFallbackSnapshotFromDisk());

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          doCleanup();
        }
      };

      const unsubscribe = subscribeStage((sseChunk) => {
        safeEnqueue(sseChunk);
      });

      const heartbeat = setInterval(() => {
        safeEnqueue(": ping\n\n");
      }, HEARTBEAT_MS);

      const doCleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        req.signal.removeEventListener("abort", doCleanup);
        try {
          controller.close();
        } catch {
          // stream already closed
        }
      };

      cleanup = doCleanup;
      req.signal.addEventListener("abort", doCleanup, { once: true });

      // Tell EventSource to reconnect quickly if Wi-Fi drops
      safeEnqueue("retry: 1500\n\n");
      if (initialSnapshot) {
        safeEnqueue(formatSseEvent(initialSnapshot));
      } else {
        safeEnqueue(": connected\n\n");
      }
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
