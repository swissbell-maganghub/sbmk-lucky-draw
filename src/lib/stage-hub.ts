import type { SyncedDrawState } from "./draw-sync";
import { isRoomEligibleForDraw, recomputeRoomStatuses } from "./room-rules";
import { DEFAULT_EXCLUDED_ROOMS } from "./data";
import { readServerState } from "./server-state";

type StageListener = (sseChunk: string) => void;

interface StageHubState {
  latestSnapshot: SyncedDrawState | null;
  serverSeq: number;
  latestPublisherId: string | null;
  latestPublisherSeq: number;
  subscribers: Set<StageListener>;
}

const globalForStageHub = globalThis as typeof globalThis & {
  __beyondStageHub?: StageHubState;
};

function getHub(): StageHubState {
  if (!globalForStageHub.__beyondStageHub) {
    globalForStageHub.__beyondStageHub = {
      latestSnapshot: null,
      serverSeq: 0,
      latestPublisherId: null,
      latestPublisherSeq: 0,
      subscribers: new Set<StageListener>(),
    };
  }
  return globalForStageHub.__beyondStageHub;
}

export function getStageSubscriberCount(): number {
  return getHub().subscribers.size;
}

export function subscribeStage(listener: StageListener): () => void {
  const hub = getHub();
  hub.subscribers.add(listener);
  return () => {
    hub.subscribers.delete(listener);
  };
}

export function getStageReplaySnapshot(): SyncedDrawState | null {
  const snap = getHub().latestSnapshot;
  if (!snap) return null;
  return { ...snap, lastAction: undefined };
}

export function formatSseEvent(snapshot: SyncedDrawState): string {
  return `data: ${JSON.stringify(snapshot)}\n\n`;
}

export function publishStageSnapshot(incoming: SyncedDrawState): {
  accepted: boolean;
  seq: number;
  subscribers: number;
} {
  const hub = getHub();

  const incomingPubId = incoming.publisherId || null;
  const incomingPubSeq = typeof incoming.seq === "number" ? incoming.seq : 0;

  // Reject stale out-of-order packets from the same operator tab
  if (
    incomingPubId &&
    hub.latestPublisherId === incomingPubId &&
    incomingPubSeq > 0 &&
    incomingPubSeq <= hub.latestPublisherSeq &&
    incoming.lastAction !== "RESET"
  ) {
    return {
      accepted: false,
      seq: hub.serverSeq,
      subscribers: hub.subscribers.size,
    };
  }

  hub.serverSeq += 1;
  if (incomingPubId) {
    hub.latestPublisherId = incomingPubId;
    hub.latestPublisherSeq = incomingPubSeq;
  }

  const LIGHT_ACTIONS = new Set([
    "GET_READY",
    "COUNTDOWN",
    "ROLL_START",
    "DECEL_START",
    "LOCK_CHAR",
    "SUSPENSE",
    "AUDIO",
  ]);
  const prevPrize = hub.latestSnapshot?.selectedPrize;
  const nextPrize = incoming.selectedPrize;
  const shouldKeepPrevImage =
    Boolean(incoming.lastAction && LIGHT_ACTIONS.has(incoming.lastAction)) &&
    Boolean(nextPrize) &&
    Boolean(prevPrize) &&
    nextPrize?.id === prevPrize?.id &&
    nextPrize?.image === undefined &&
    prevPrize?.image !== undefined;

  const storedSnapshot: SyncedDrawState = {
    ...incoming,
    seq: hub.serverSeq,
    selectedPrize: shouldKeepPrevImage && nextPrize
      ? { ...nextPrize, image: prevPrize?.image }
      : nextPrize,
  };

  hub.latestSnapshot = storedSnapshot;

  // Send compact live frame (do not re-inflate omitted base64 images on draw events)
  const wireSnapshot: SyncedDrawState = {
    ...incoming,
    seq: hub.serverSeq,
  };
  const sseChunk = formatSseEvent(wireSnapshot);

  hub.subscribers.forEach((listener) => {
    try {
      listener(sseChunk);
    } catch {
      hub.subscribers.delete(listener);
    }
  });

  return {
    accepted: true,
    seq: hub.serverSeq,
    subscribers: hub.subscribers.size,
  };
}

export async function buildFallbackSnapshotFromDisk(): Promise<SyncedDrawState | null> {
  const hub = getHub();
  if (hub.latestSnapshot) return getStageReplaySnapshot();

  try {
    const saved = await readServerState();
    if (!saved) return null;

    const rules = Array.isArray(saved.exclusionRules) ? saved.exclusionRules : DEFAULT_EXCLUDED_ROOMS;
    const winners = Array.isArray(saved.winners) ? saved.winners : [];
    const prizes = Array.isArray(saved.prizes) ? saved.prizes : [];
    const rawRooms = Array.isArray(saved.rooms) ? saved.rooms : [];
    const rooms = recomputeRoomStatuses(rawRooms, rules, winners);

    const eligibleCount = rooms.filter((r) => isRoomEligibleForDraw(r, rules, winners)).length;
    const excludedCount = rooms.filter((r) => r.status === "EXCLUDED").length;
    const wonCount = rooms.filter((r) => r.status === "WON").length;
    const totalRemainingPrizes = prizes.reduce((acc, p) => acc + p.remaining, 0);
    const selectedPrize = prizes.find((p) => p.id === saved.selectedPrizeId) || prizes[0] || null;
    const safeStage = saved.stageState === "rolling" ? "standby" : saved.stageState || "standby";

    const fallback: SyncedDrawState = {
      stageState: safeStage,
      drawPhase: safeStage === "winner" ? "winner" : "idle",
      countdownValue: null,
      selectedPrize,
      eligibleCount,
      excludedCount,
      wonCount,
      totalRemainingPrizes,
      isRolling: false,
      isDecelerating: false,
      rollingRoomNo: "0000",
      lockedCount: 0,
      rollProgress: 18,
      pendingWinner: saved.stageState === "rolling" ? null : saved.pendingWinner ?? null,
      winnerConfirmed: saved.stageState === "rolling" ? false : Boolean(saved.winnerConfirmed),
      winners,
      eventStamp: 0,
      seq: hub.serverSeq,
      lastAction: undefined,
    };

    return fallback;
  } catch {
    return null;
  }
}
