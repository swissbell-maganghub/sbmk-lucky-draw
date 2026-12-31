import type { ExclusionRule, PrizeItem, RoomEntry, StageViewState, WinnerRecord } from "./data";

export type DrawPhase = "idle" | "ready" | "countdown" | "rolling" | "decelerating" | "suspense" | "winner";
/** After STOP: digits lock over LOCK_SPAN_MS, then the winner shows at REVEAL_AT_MS. Sounds are cut to fit. */
export const LOCK_SPAN_MS = 3200;
export const REVEAL_AT_MS = 4275;
/** Gap between 3, 2, 1 and the spin. */
export const COUNTDOWN_STEP_MS = 1000;
/** GET READY loading bar: when it is full, 3-2-1 starts by itself. */
export const GET_READY_MS = 3000;

export type DrawDurationMode = "standard" | "dramatic" | "finale";
export type StageConnectionState = "connecting" | "live" | "reconnecting";

export interface PublishStageResult {
  ok: boolean;
  subscribers?: number;
  seq?: number;
}

export interface OperatorPersistedState {
  prizes: PrizeItem[];
  rooms: RoomEntry[];
  winners: WinnerRecord[];
  exclusionRules: ExclusionRule[];
  selectedPrizeId: string;
  drawDurationMode?: DrawDurationMode;
  stageState: StageViewState;
  pendingWinner: RoomEntry | null;
  winnerConfirmed: boolean;
}

export interface SyncedDrawState {
  stageState: StageViewState;
  drawPhase?: DrawPhase;
  countdownValue?: number | null;
  drawDurationMode?: DrawDurationMode;
  selectedPrize: PrizeItem | null;
  eligibleCount: number;
  excludedCount?: number;
  wonCount?: number;
  totalRemainingPrizes: number;
  isRolling: boolean;
  isDecelerating: boolean;
  rollingRoomNo: string;
  roomPool?: string[];
  lockedCount: number;
  rollProgress: number;
  pendingWinner: RoomEntry | null;
  winnerConfirmed: boolean;
  winners: WinnerRecord[];
  eventStamp: number;
  seq?: number;
  publisherId?: string;
  /** Per-operator-tab counter; unlike seq, the server never rewrites it. */
  publisherSeq?: number;
  muted?: boolean;
  lastAction?:
    | "SHOWCASE"
    | "GET_READY"
    | "COUNTDOWN"
    | "ROLL_START"
    | "DECEL_START"
    | "LOCK_CHAR"
    | "SUSPENSE"
    | "WINNER"
    | "CONFIRM"
    | "CONFETTI"
    | "TICK"
    | "AUDIO"
    | "RESET";
}

const CHANNEL_NAME = "beyond-2027-lucky-draw-sync-v5";
const STORAGE_KEY = "beyond-2027-lucky-draw-snapshot-v5";
const OPERATOR_STORAGE_KEY = "beyond-2027-operator-state-v5";

export function saveOperatorState(state: OperatorPersistedState): { ok: boolean; error?: string } {
  if (typeof window === "undefined") return { ok: true };
  try {
    localStorage.setItem(OPERATOR_STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Browser storage is full. Use smaller prize images or remove unused ones.",
    };
  }
}

export function loadOperatorState(): OperatorPersistedState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(OPERATOR_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OperatorPersistedState) : null;
  } catch {
    return null;
  }
}

export function clearOperatorState() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(OPERATOR_STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage issues
  }
}

let publishChannel: BroadcastChannel | null = null;
let localSeq = 0;
let postQueue: Promise<unknown> = Promise.resolve();
let tabPublisherId: string | null = null;

const LIGHT_IMAGE_ACTIONS = new Set([
  "GET_READY",
  "COUNTDOWN",
  "ROLL_START",
  "DECEL_START",
  "LOCK_CHAR",
  "SUSPENSE",
  "AUDIO",
]);

// Posts are queued in order, so retrying is safe; a lost event would skip a number or a sound
const PUBLISH_RETRIES = 2;

function getTabPublisherId(): string {
  if (!tabPublisherId) {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      tabPublisherId = crypto.randomUUID();
    } else {
      tabPublisherId = `op-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
  }
  return tabPublisherId;
}

function getPublishChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!publishChannel) {
    try {
      publishChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      publishChannel = null;
    }
  }
  return publishChannel;
}

function buildNetworkSnapshot(snapshot: SyncedDrawState): SyncedDrawState {
  const prize = snapshot.selectedPrize;
  if (
    prize &&
    typeof prize.image === "string" &&
    prize.image.startsWith("data:") &&
    snapshot.lastAction &&
    LIGHT_IMAGE_ACTIONS.has(snapshot.lastAction)
  ) {
    const { image: _omitDataUrl, ...lightPrize } = prize;
    void _omitDataUrl;
    return { ...snapshot, selectedPrize: lightPrize };
  }
  return snapshot;
}

async function postSnapshotToServer(
  snapshot: SyncedDrawState,
  retriesLeft: number
): Promise<PublishStageResult> {
  try {
    const res = await fetch("/api/stage/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      if (retriesLeft > 0 && res.status >= 500) {
        await new Promise((r) => setTimeout(r, 180));
        return postSnapshotToServer(snapshot, retriesLeft - 1);
      }
      return { ok: false };
    }
    const data = (await res.json()) as { ok?: boolean; subscribers?: number; seq?: number };
    return {
      ok: Boolean(data.ok),
      subscribers: typeof data.subscribers === "number" ? data.subscribers : undefined,
      seq: typeof data.seq === "number" ? data.seq : undefined,
    };
  } catch {
    if (retriesLeft > 0) {
      await new Promise((r) => setTimeout(r, 180));
      return postSnapshotToServer(snapshot, retriesLeft - 1);
    }
    return { ok: false };
  }
}

export function publishStageState(snapshot: SyncedDrawState): Promise<PublishStageResult> {
  if (typeof window === "undefined") return Promise.resolve({ ok: true });

  localSeq += 1;
  const taggedSnapshot: SyncedDrawState = {
    ...snapshot,
    seq: localSeq,
    publisherSeq: localSeq,
    publisherId: getTabPublisherId(),
  };

  try {
    const ch = getPublishChannel();
    if (ch) ch.postMessage(taggedSnapshot);
  } catch {
    publishChannel = null;
  }
  try {
    const { roomPool: _omitPool, ...persistedSnapshot } = taggedSnapshot;
    void _omitPool;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedSnapshot));
  } catch {
    // ignore storage quota issues (BroadcastChannel already delivered live update)
  }

  const networkSnapshot = buildNetworkSnapshot(taggedSnapshot);
  // Post one at a time: the server drops packets that arrive out of order
  const result = postQueue.then(() => postSnapshotToServer(networkSnapshot, PUBLISH_RETRIES));
  postQueue = result;
  return result;
}

export function loadStageSnapshot(): SyncedDrawState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SyncedDrawState) : null;
  } catch {
    return null;
  }
}

export async function fetchStageSnapshot(): Promise<{
  snapshot: SyncedDrawState | null;
  subscribers: number | null;
} | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/api/stage/snapshot", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      snapshot?: SyncedDrawState | null;
      subscribers?: number;
    };
    return {
      snapshot: data.snapshot ?? null,
      subscribers: typeof data.subscribers === "number" ? data.subscribers : null,
    };
  } catch {
    return null;
  }
}

export function subscribeStageState(
  onUpdate: (snapshot: SyncedDrawState) => void,
  onConnectionChange?: (state: StageConnectionState) => void
) {
  if (typeof window === "undefined") return () => {};
  let lastStamp = 0;
  let lastPublisherId: string | null = null;
  const lastSeqByPublisher = new Map<string, number>();
  let lastActionKey = "";
  let lastVisualKey = "";
  let hasDelivered = false;
  let fallbackTimer: ReturnType<typeof setInterval> | null = null;
  let disposed = false;

  const deliver = (snapshot: SyncedDrawState | null | undefined) => {
    if (disposed || !snapshot) return;

    const pubId = snapshot.publisherId || null;
    const isReset = snapshot.lastAction === "RESET";
    const stamp = snapshot.eventStamp || 0;

    // The same event arrives via BroadcastChannel, storage and SSE: handle it once
    if (pubId && typeof snapshot.publisherSeq === "number") {
      if (snapshot.publisherSeq <= (lastSeqByPublisher.get(pubId) ?? 0)) return;
      lastSeqByPublisher.set(pubId, snapshot.publisherSeq);
    }

    // Ignore stale out-of-order packets arriving over slow Wi-Fi
    if (
      hasDelivered &&
      !isReset &&
      pubId &&
      lastPublisherId === pubId &&
      stamp > 0 &&
      lastStamp > 0 &&
      stamp < lastStamp
    ) {
      return;
    }

    const actionKey = `${stamp}:${snapshot.lastAction || ""}:${snapshot.drawPhase || ""}:${snapshot.lockedCount}:${snapshot.countdownValue ?? ""}`;
    const visualKey = `${snapshot.stageState}:${snapshot.drawPhase || ""}:${snapshot.winnerConfirmed ? 1 : 0}:${snapshot.selectedPrize?.id || ""}:${snapshot.selectedPrize?.image ? "img" : "noimg"}:${snapshot.eligibleCount}:${snapshot.totalRemainingPrizes}:${snapshot.pendingWinner?.roomNo || ""}:${snapshot.muted ? 1 : 0}:${snapshot.winners.length}:${snapshot.lockedCount}:${snapshot.countdownValue ?? ""}`;

    if (snapshot.lastAction) {
      if (hasDelivered && stamp === lastStamp && actionKey === lastActionKey) {
        return;
      }
    } else if (hasDelivered && visualKey === lastVisualKey && stamp <= lastStamp) {
      return;
    }

    hasDelivered = true;
    if (isReset || !lastPublisherId || pubId === lastPublisherId || stamp >= lastStamp) {
      if (stamp > 0) lastStamp = stamp;
      if (pubId) lastPublisherId = pubId;
    }
    lastActionKey = actionKey;
    lastVisualKey = visualKey;
    onUpdate(snapshot);
  };

  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(CHANNEL_NAME);
    ch.onmessage = (e: MessageEvent<SyncedDrawState>) => {
      deliver(e.data);
    };
  } catch {
    ch = null;
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY && e.newValue) {
      try {
        deliver(JSON.parse(e.newValue) as SyncedDrawState);
      } catch {
        // ignore parse errors
      }
    }
  };
  window.addEventListener("storage", onStorage);

  const stopFallbackPolling = () => {
    if (fallbackTimer) {
      clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const startFallbackPolling = () => {
    if (disposed || fallbackTimer) return;
    const poll = () => {
      if (disposed) return;
      void fetchStageSnapshot().then((res) => {
        if (res?.snapshot) {
          deliver(res.snapshot);
        }
      });
    };
    poll();
    fallbackTimer = setInterval(poll, 1200);
  };

  let eventSource: EventSource | null = null;
  if (typeof EventSource !== "undefined") {
    onConnectionChange?.("connecting");
    try {
      eventSource = new EventSource("/api/stage/stream");
      eventSource.onopen = () => {
        if (disposed) return;
        stopFallbackPolling();
        onConnectionChange?.("live");
      };
      eventSource.onmessage = (e: MessageEvent<string>) => {
        if (disposed || !e.data) return;
        try {
          deliver(JSON.parse(e.data) as SyncedDrawState);
        } catch {
          // ignore malformed SSE event
        }
      };
      eventSource.onerror = () => {
        if (disposed) return;
        onConnectionChange?.("reconnecting");
        startFallbackPolling();
      };
    } catch {
      onConnectionChange?.("reconnecting");
      startFallbackPolling();
    }
  } else {
    onConnectionChange?.("reconnecting");
    startFallbackPolling();
  }

  return () => {
    disposed = true;
    stopFallbackPolling();
    if (eventSource) eventSource.close();
    if (ch) ch.close();
    window.removeEventListener("storage", onStorage);
  };
}
