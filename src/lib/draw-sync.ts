import type { ExclusionRule, PrizeItem, RoomEntry, StageViewState, WinnerRecord } from "./data";

export type DrawPhase = "idle" | "countdown" | "rolling" | "decelerating" | "suspense" | "winner";
export type DrawDurationMode = "standard" | "dramatic" | "finale";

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
  muted?: boolean;
  lastAction?:
    | "SHOWCASE"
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

export function publishStageState(snapshot: SyncedDrawState) {
  if (typeof window === "undefined") return;
  try {
    const ch = getPublishChannel();
    if (ch) ch.postMessage(snapshot);
  } catch {
    publishChannel = null;
  }
  try {
    const { roomPool: _omitPool, ...persistedSnapshot } = snapshot;
    void _omitPool;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedSnapshot));
  } catch {
    // ignore storage quota issues (BroadcastChannel already delivered live update)
  }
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

export function subscribeStageState(onUpdate: (snapshot: SyncedDrawState) => void) {
  if (typeof window === "undefined") return () => {};
  let lastStamp = 0;
  let lastKey = "";

  const deliver = (snapshot: SyncedDrawState | null | undefined) => {
    if (!snapshot) return;
    const key = `${snapshot.eventStamp}:${snapshot.lastAction || ""}:${snapshot.drawPhase || ""}:${snapshot.lockedCount}`;
    if (snapshot.eventStamp && snapshot.eventStamp === lastStamp && key === lastKey) {
      return;
    }
    if (snapshot.eventStamp) lastStamp = snapshot.eventStamp;
    lastKey = key;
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

  return () => {
    if (ch) ch.close();
    window.removeEventListener("storage", onStorage);
  };
}
