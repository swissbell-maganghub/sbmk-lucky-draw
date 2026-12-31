"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  DoorOpen,
  Download,
  ExternalLink,
  Gift,
  LogOut,
  Monitor,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Trophy,
  Tv,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  DEFAULT_EXCLUDED_ROOMS,
  EXCEL_ALL_GUEST_ROOMS,
  EXCEL_OCCUPIED_ROOMS,
  INITIAL_PRIZES,
  PRIZE_SESSIONS,
  SAMPLE_ROOMS,
  splitPrizeName,
  type ExclusionRule,
  type PrizeItem,
  type PrizeSession,
  type RoomEntry,
  type RoomStatus,
  type StageViewState,
  type WinnerRecord,
} from "@/lib/data";
import {
  isRoomEligibleForDraw,
  mergeImportedRooms,
  normalizeRoomNo,
  recomputeRoomStatuses,
} from "@/lib/room-rules";
import { parseRoomFile, type ParsedRoomImport } from "@/lib/room-import";
import {
  clearOperatorState,
  fetchStageSnapshot,
  loadOperatorState,
  publishStageState,
  saveOperatorState,
  COUNTDOWN_STEP_MS,
  GET_READY_MS,
  LOCK_SPAN_MS,
  REVEAL_AT_MS,
  type DrawPhase,
  type SyncedDrawState,
} from "@/lib/draw-sync";
import { PrizeManagerModal } from "@/components/operator/PrizeManagerModal";
import { ImportPreviewModal } from "@/components/operator/ImportPreviewModal";
import { ExclusionRulesPanel } from "@/components/operator/ExclusionRulesPanel";
import { RoomEditModal } from "@/components/operator/RoomEditModal";
import { sfx } from "@/lib/sfx";

const MUTED_STORAGE_KEY = "beyond-2027-stage-muted";
/** Room drawn at STOP, kept so a refresh before the reveal still shows the same winner. */
const DRAWN_ROOM_KEY = "beyond-2027-drawn-room";

type OperatorTab = "draw" | "prizes" | "rooms";
type RoomFilterTab = "ALL" | RoomStatus;

const STAGE_LABEL: Record<StageViewState, string> = {
  standby: "Standby",
  showcase: "Showcase",
  rolling: "Drawing",
  winner: "Winner",
};

const STATUS_BADGE: Record<RoomStatus, { label: string; className: string }> = {
  ELIGIBLE: { label: "Eligible", className: "bg-emerald-500/15 text-emerald-200 border-emerald-500/30" },
  WON: { label: "Won", className: "bg-sky-500/20 text-sky-100 border-sky-400/40" },
  EXCLUDED: { label: "Excluded", className: "bg-amber-500/15 text-amber-100 border-amber-400/40" },
  FORFEITED: { label: "Forfeited", className: "bg-rose-500/20 text-rose-100 border-rose-400/40" },
};

export default function OperatorPage() {
  const router = useRouter();
  const [stateHydrated, setStateHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<OperatorTab>("draw");

  const [prizes, setPrizes] = useState<PrizeItem[]>(INITIAL_PRIZES);
  const [rooms, setRooms] = useState<RoomEntry[]>(SAMPLE_ROOMS);
  const [winners, setWinners] = useState<WinnerRecord[]>([]);
  const [exclusionRules, setExclusionRules] = useState<ExclusionRule[]>(DEFAULT_EXCLUDED_ROOMS);
  const [activeSession, setActiveSession] = useState<PrizeSession | "ALL">(1);
  const [selectedPrizeId, setSelectedPrizeId] = useState<string>(INITIAL_PRIZES[0].id);
  const [stageState, setStageState] = useState<StageViewState>("standby");
  const [drawPhase, setDrawPhase] = useState<DrawPhase>("idle");
  const [isRolling, setIsRolling] = useState(false);
  const [isDecelerating, setIsDecelerating] = useState(false);
  const [pendingWinner, setPendingWinner] = useState<RoomEntry | null>(null);
  const [winnerConfirmed, setWinnerConfirmed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "info" | "error" } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [roomInput, setRoomInput] = useState("");
  const [roomSearch, setRoomSearch] = useState("");
  const [roomTab, setRoomTab] = useState<RoomFilterTab>("ALL");

  const [prizeModalOpen, setPrizeModalOpen] = useState(false);
  const [editingPrize, setEditingPrize] = useState<PrizeItem | null>(null);
  const [editingRoom, setEditingRoom] = useState<RoomEntry | null>(null);
  const [confirmRemoveWinner, setConfirmRemoveWinner] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<"saved" | "saving" | "local">("saved");
  const [liveScreens, setLiveScreens] = useState<number | null>(null);
  const [liveSyncOk, setLiveSyncOk] = useState(true);
  const [parsedImport, setParsedImport] = useState<ParsedRoomImport | null>(null);
  const [importing, setImporting] = useState(false);

  // Ref so timers of a draw in progress never publish an outdated mute state
  const mutedRef = useRef(false);
  const mountedRef = useRef(true);
  const rollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const isRollingRef = useRef(false);
  const isDecelRef = useRef(false);
  const drawPhaseRef = useRef<DrawPhase>("idle");
  const readyAtRef = useRef(0);
  const startCountdownRef = useRef<() => void>(() => {});
  const resumeRef = useRef<"spin" | "winner" | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAllDrawTimers = useCallback(() => {
    if (rollTimerRef.current) {
      clearTimeout(rollTimerRef.current);
      rollTimerRef.current = null;
    }
    seqTimersRef.current.forEach((id) => clearTimeout(id));
    seqTimersRef.current = [];
  }, []);

  const showToast = useCallback((msg: string, kind: "info" | "error" = "info") => {
    setToast({ msg, kind });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const visiblePrizes = useMemo(
    () => (activeSession === "ALL" ? prizes : prizes.filter((p) => (p.session ?? 1) === activeSession)),
    [prizes, activeSession]
  );

  const selectedPrize = useMemo(
    () => prizes.find((p) => p.id === selectedPrizeId) || visiblePrizes[0] || prizes[0] || null,
    [prizes, visiblePrizes, selectedPrizeId]
  );

  const eligibleRooms = useMemo(
    () => rooms.filter((r) => isRoomEligibleForDraw(r, exclusionRules, winners)),
    [rooms, exclusionRules, winners]
  );

  const excludedCount = useMemo(() => rooms.filter((r) => r.status === "EXCLUDED").length, [rooms]);
  const wonCount = useMemo(() => rooms.filter((r) => r.status === "WON").length, [rooms]);
  const totalRemaining = useMemo(() => prizes.reduce((acc, p) => acc + p.remaining, 0), [prizes]);

  const filteredRooms = useMemo(() => {
    const query = roomSearch.trim().toLowerCase();
    return rooms.filter((r) => {
      if (roomTab !== "ALL" && r.status !== roomTab) return false;
      if (!query) return true;
      return (
        r.roomNo.toLowerCase().includes(query) ||
        (r.exclusionReason || "").toLowerCase().includes(query)
      );
    });
  }, [rooms, roomTab, roomSearch]);

  const broadcast = useCallback(
    (overrides: Partial<Parameters<typeof publishStageState>[0]> = {}) => {
      void publishStageState({
        stageState,
        drawPhase: drawPhaseRef.current,
        countdownValue: null,
        selectedPrize,
        eligibleCount: eligibleRooms.length,
        excludedCount,
        wonCount,
        totalRemainingPrizes: totalRemaining,
        isRolling,
        isDecelerating,
        rollingRoomNo: "0000",
        lockedCount: 0,
        rollProgress: 18,
        pendingWinner,
        winnerConfirmed,
        winners,
        eventStamp: Date.now(),
        muted: mutedRef.current,
        ...overrides,
      }).then((res) => {
        if (!mountedRef.current) return;
        setLiveSyncOk(res.ok);
        if (typeof res.subscribers === "number") {
          setLiveScreens(res.subscribers);
        }
      });
    },
    [
      stageState,
      selectedPrize,
      eligibleRooms.length,
      excludedCount,
      wonCount,
      totalRemaining,
      isRolling,
      isDecelerating,
      pendingWinner,
      winnerConfirmed,
      winners,
    ]
  );

  useEffect(() => {
    let active = true;
    mutedRef.current = localStorage.getItem(MUTED_STORAGE_KEY) === "1";
    setMuted(mutedRef.current);

    const hydrateFrom = (saved: ReturnType<typeof loadOperatorState>) => {
      if (!saved) return;
      const nextRules =
        Array.isArray(saved.exclusionRules) && saved.exclusionRules.length >= 0
          ? saved.exclusionRules
          : DEFAULT_EXCLUDED_ROOMS;
      const nextWinners = Array.isArray(saved.winners) ? saved.winners : [];
      const savedPrizes =
        Array.isArray(saved.prizes) && saved.prizes.length > 0 ? saved.prizes : INITIAL_PRIZES;
      const existingPrizeIds = new Set(savedPrizes.map((p) => p.id));
      const newDefaultPrizes = INITIAL_PRIZES.filter((p) => !existingPrizeIds.has(p.id));
      const nextPrizes = [...savedPrizes, ...newDefaultPrizes].map((p) => ({
        ...p,
        session: p.session ?? 1,
      }));
      const rawRooms = Array.isArray(saved.rooms) ? saved.rooms : SAMPLE_ROOMS;

      setPrizes(nextPrizes);
      setExclusionRules(nextRules);
      setWinners(nextWinners);
      setRooms(recomputeRoomStatuses(rawRooms, nextRules, nextWinners));
      setSelectedPrizeId(saved.selectedPrizeId || nextPrizes[0].id);
      const safeStage = saved.stageState === "rolling" ? "standby" : saved.stageState || "standby";
      setStageState(safeStage);
      drawPhaseRef.current = safeStage === "winner" ? "winner" : "idle";
      setDrawPhase(drawPhaseRef.current);
      setPendingWinner(saved.stageState === "rolling" ? null : saved.pendingWinner ?? null);
      setWinnerConfirmed(saved.stageState === "rolling" ? false : Boolean(saved.winnerConfirmed));
    };

    // Refreshed in the middle of a draw: pick up where the stage is instead of cancelling it
    const resumeDraw = (live: SyncedDrawState | null | undefined) => {
      if (live?.stageState !== "rolling") return;
      const drawnRoom = localStorage.getItem(DRAWN_ROOM_KEY);
      const isLocking = live.drawPhase === "decelerating" || live.drawPhase === "suspense";
      if (isLocking && drawnRoom) {
        resumeRef.current = "winner";
        drawPhaseRef.current = "winner";
        setPendingWinner({ roomNo: drawnRoom, status: "ELIGIBLE" });
        setWinnerConfirmed(false);
        setStageState("winner");
      } else {
        const isReady = live.drawPhase === "ready";
        resumeRef.current = isReady || live.drawPhase === "rolling" ? null : "spin";
        isRollingRef.current = true;
        drawPhaseRef.current = isReady ? "ready" : "rolling";
        setIsRolling(true);
        setStageState("rolling");
      }
      setDrawPhase(drawPhaseRef.current);
    };

    (async () => {
      const livePromise = fetchStageSnapshot();
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { state?: ReturnType<typeof loadOperatorState> };
          const live = await livePromise;
          if (active && data.state) {
            hydrateFrom(data.state);
            resumeDraw(live?.snapshot);
            setSyncStatus("saved");
            setStateHydrated(true);
            return;
          }
        }
      } catch {
        // fallback to localStorage below
      }

      const live = await livePromise;
      if (!active) return;
      hydrateFrom(loadOperatorState());
      resumeDraw(live?.snapshot);
      setStateHydrated(true);
    })();

    return () => {
      active = false;
      clearAllDrawTimers();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [clearAllDrawTimers]);

  useEffect(() => {
    if (!stateHydrated) return;
    const payload = {
      prizes,
      rooms,
      winners,
      exclusionRules,
      selectedPrizeId,
      stageState: isRolling ? ("standby" as const) : stageState,
      pendingWinner,
      winnerConfirmed,
    };
    const saved = saveOperatorState(payload);
    if (!saved.ok && saved.error) {
      showToast(saved.error, "error");
    }

    setSyncStatus("saving");
    const timer = setTimeout(() => {
      fetch("/api/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: payload }),
      })
        .then((res) => setSyncStatus(res.ok ? "saved" : "local"))
        .catch(() => setSyncStatus("local"));
    }, 350);

    return () => clearTimeout(timer);
  }, [
    stateHydrated,
    prizes,
    rooms,
    winners,
    exclusionRules,
    selectedPrizeId,
    stageState,
    isRolling,
    pendingWinner,
    winnerConfirmed,
    showToast,
  ]);

  useEffect(() => {
    if (!stateHydrated || !resumeRef.current) return;
    const resume = resumeRef.current;
    resumeRef.current = null;
    if (resume === "winner") {
      broadcast({ lastAction: "WINNER" });
      return;
    }
    const roomPool = eligibleRooms.map((r) => r.roomNo);
    broadcast({
      rollingRoomNo: roomPool[0] || "0000",
      roomPool,
      rollProgress: 50,
      lastAction: "ROLL_START",
    });
  }, [stateHydrated, broadcast, eligibleRooms]);

  useEffect(() => {
    if (stateHydrated && !isRolling) {
      broadcast();
    }
  }, [stateHydrated, isRolling, broadcast]);

  useEffect(() => {
    mountedRef.current = true;
    const refreshLiveCount = () => {
      if (document.visibilityState !== "visible") return;
      void fetchStageSnapshot().then((res) => {
        if (!mountedRef.current || !res) return;
        if (typeof res.subscribers === "number") {
          setLiveScreens(res.subscribers);
        }
      });
    };
    refreshLiveCount();
    const timer = setInterval(refreshLiveCount, 10_000);
    return () => {
      mountedRef.current = false;
      clearInterval(timer);
    };
  }, []);

  const handleLogout = async () => {
    clearAllDrawTimers();
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // redirect anyway
    }
    router.replace("/login");
    router.refresh();
  };

  const handleResetData = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    clearAllDrawTimers();
    isRollingRef.current = false;
    isDecelRef.current = false;
    drawPhaseRef.current = "idle";
    setDrawPhase("idle");
    setIsRolling(false);
    setIsDecelerating(false);
    const resetRooms = recomputeRoomStatuses(SAMPLE_ROOMS, DEFAULT_EXCLUDED_ROOMS, []);
    setPrizes(INITIAL_PRIZES);
    setRooms(resetRooms);
    setWinners([]);
    setExclusionRules(DEFAULT_EXCLUDED_ROOMS);
    setSelectedPrizeId(INITIAL_PRIZES[0].id);
    setStageState("standby");
    setPendingWinner(null);
    setWinnerConfirmed(false);
    setConfirmReset(false);
    clearOperatorState();
    void publishStageState({
      stageState: "standby",
      drawPhase: "idle",
      countdownValue: null,
      selectedPrize: INITIAL_PRIZES[0],
      eligibleCount: resetRooms.filter((r) => r.status === "ELIGIBLE").length,
      excludedCount: resetRooms.filter((r) => r.status === "EXCLUDED").length,
      wonCount: 0,
      totalRemainingPrizes: INITIAL_PRIZES.reduce((a, b) => a + b.remaining, 0),
      isRolling: false,
      isDecelerating: false,
      rollingRoomNo: "0000",
      lockedCount: 0,
      rollProgress: 18,
      pendingWinner: null,
      winnerConfirmed: false,
      winners: [],
      eventStamp: Date.now(),
      muted: mutedRef.current,
      lastAction: "RESET",
    }).then((res) => {
      if (!mountedRef.current) return;
      setLiveSyncOk(res.ok);
      if (typeof res.subscribers === "number") {
        setLiveScreens(res.subscribers);
      }
    });
    showToast("Data reset to defaults.");
  };

  const applyExcelPreset = (preset: "occupied" | "all") => {
    const source = preset === "occupied" ? EXCEL_OCCUPIED_ROOMS : EXCEL_ALL_GUEST_ROOMS;
    const { rooms: nextRooms } = mergeImportedRooms(
      rooms,
      source,
      exclusionRules,
      winners,
      "replace"
    );
    setRooms(nextRooms);
    const readyCount = nextRooms.filter((r) => r.status === "ELIGIBLE").length;
    showToast(`${readyCount} eligible rooms loaded.`);
  };

  const goStandby = () => {
    clearAllDrawTimers();
    isRollingRef.current = false;
    isDecelRef.current = false;
    drawPhaseRef.current = "idle";
    setDrawPhase("idle");
    setIsRolling(false);
    setIsDecelerating(false);
    setStageState("standby");
    setPendingWinner(null);
    setWinnerConfirmed(false);
    broadcast({
      stageState: "standby",
      drawPhase: "idle",
      countdownValue: null,
      isRolling: false,
      isDecelerating: false,
      pendingWinner: null,
      winnerConfirmed: false,
      lastAction: "RESET",
    });
  };

  const triggerShowcase = () => {
    if (isRollingRef.current || !selectedPrize) return;
    drawPhaseRef.current = "idle";
    setDrawPhase("idle");
    setStageState("showcase");
    setPendingWinner(null);
    setWinnerConfirmed(false);
    broadcast({ stageState: "showcase", drawPhase: "idle", pendingWinner: null, winnerConfirmed: false, lastAction: "SHOWCASE" });
  };

  const stopRollingAndReveal = useCallback(() => {
    if (!isRollingRef.current || isDecelRef.current || drawPhaseRef.current !== "rolling") return;
    clearAllDrawTimers();

    if (eligibleRooms.length === 0) {
      isRollingRef.current = false;
      drawPhaseRef.current = "idle";
      setDrawPhase("idle");
      setIsRolling(false);
      showToast("No eligible rooms remaining.", "error");
      return;
    }

    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    const chosen = eligibleRooms[arr[0] % eligibleRooms.length];

    isDecelRef.current = true;
    drawPhaseRef.current = "decelerating";
    setDrawPhase("decelerating");
    setIsDecelerating(true);

    const targetRoom = chosen.roomNo;
    localStorage.setItem(DRAWN_ROOM_KEY, targetRoom);
    const len = targetRoom.length;

    const lockTimes: number[] = [];
    for (let i = 0; i < len; i += 1) {
      const frac = (i + 1) / len;
      const eased = Math.pow(frac, 1.18);
      lockTimes.push(Math.round(eased * LOCK_SPAN_MS));
    }

    broadcast({
      stageState: "rolling",
      drawPhase: "decelerating",
      countdownValue: null,
      isRolling: true,
      isDecelerating: true,
      rollingRoomNo: "0".repeat(len),
      lockedCount: 0,
      rollProgress: 68,
      lastAction: "DECEL_START",
    });

    lockTimes.forEach((ts, idx) => {
      const id = setTimeout(() => {
        if (!isRollingRef.current || !isDecelRef.current) return;
        const lockedCount = idx + 1;
        const progress = Math.min(98, Math.round(68 + (lockedCount / Math.max(1, len)) * 30));
        const maskedRoom = targetRoom.slice(0, lockedCount) + "0".repeat(Math.max(0, len - lockedCount));
        broadcast({
          stageState: "rolling",
          drawPhase: "decelerating",
          countdownValue: null,
          isRolling: true,
          isDecelerating: true,
          rollingRoomNo: maskedRoom,
          lockedCount,
          rollProgress: progress,
          lastAction: "LOCK_CHAR",
        });
      }, ts);
      seqTimersRef.current.push(id);
    });

    const suspenseId = setTimeout(() => {
      if (!isRollingRef.current || !isDecelRef.current) return;
      drawPhaseRef.current = "suspense";
      setDrawPhase("suspense");
      broadcast({
        stageState: "rolling",
        drawPhase: "suspense",
        countdownValue: null,
        isRolling: true,
        isDecelerating: true,
        rollingRoomNo: targetRoom,
        lockedCount: len,
        rollProgress: 100,
        lastAction: "SUSPENSE",
      });
    }, LOCK_SPAN_MS);
    seqTimersRef.current.push(suspenseId);

    const revealId = setTimeout(() => {
      clearAllDrawTimers();
      isRollingRef.current = false;
      isDecelRef.current = false;
      drawPhaseRef.current = "winner";
      setDrawPhase("winner");
      setIsRolling(false);
      setIsDecelerating(false);
      setPendingWinner(chosen);
      setWinnerConfirmed(false);
      setStageState("winner");
      broadcast({
        stageState: "winner",
        drawPhase: "winner",
        countdownValue: null,
        isRolling: false,
        isDecelerating: false,
        pendingWinner: chosen,
        winnerConfirmed: false,
        lastAction: "WINNER",
      });
    }, REVEAL_AT_MS);
    seqTimersRef.current.push(revealId);
  }, [eligibleRooms, broadcast, clearAllDrawTimers, showToast]);

  const canDraw = useCallback(() => {
    if (!selectedPrize || selectedPrize.remaining <= 0) {
      showToast("This prize quota is depleted.", "error");
      return false;
    }
    if (eligibleRooms.length === 0) {
      showToast("No eligible rooms remaining.", "error");
      return false;
    }
    return true;
  }, [selectedPrize, eligibleRooms, showToast]);

  /** Start Draw: GET READY with a loading bar; 3-2-1 follows by itself when the bar is full.
   *  After an operator refresh it waits for a click instead, so opening the page never starts a draw. */
  const showGetReady = useCallback(() => {
    if (!canDraw()) return;
    clearAllDrawTimers();
    localStorage.removeItem(DRAWN_ROOM_KEY);

    isRollingRef.current = true;
    isDecelRef.current = false;
    drawPhaseRef.current = "ready";
    readyAtRef.current = Date.now();
    setDrawPhase("ready");
    setIsRolling(true);
    setIsDecelerating(false);
    setPendingWinner(null);
    setWinnerConfirmed(false);
    setStageState("rolling");
    broadcast({
      stageState: "rolling",
      drawPhase: "ready",
      countdownValue: null,
      isRolling: true,
      isDecelerating: false,
      rollingRoomNo: "----",
      lockedCount: 0,
      rollProgress: 0,
      pendingWinner: null,
      winnerConfirmed: false,
      lastAction: "GET_READY",
    });
    rollTimerRef.current = setTimeout(() => startCountdownRef.current(), GET_READY_MS);
  }, [canDraw, broadcast, clearAllDrawTimers]);

  /** Bar full, or an optional second click to start sooner: 3-2-1, then the spin. */
  const startCountdown = useCallback(() => {
    // An accidental double-click must not skip GET READY
    if (drawPhaseRef.current !== "ready" || Date.now() - readyAtRef.current < 600) return;
    if (!canDraw()) return;
    clearAllDrawTimers();
    drawPhaseRef.current = "countdown";
    setDrawPhase("countdown");

    const roomPool = eligibleRooms.map((r) => r.roomNo);

    const beginManualSpin = () => {
      if (!isRollingRef.current || isDecelRef.current) return;
      drawPhaseRef.current = "rolling";
      setDrawPhase("rolling");
      broadcast({
        stageState: "rolling",
        drawPhase: "rolling",
        countdownValue: null,
        isRolling: true,
        isDecelerating: false,
        rollingRoomNo: roomPool[0] || "0000",
        roomPool,
        lockedCount: 0,
        rollProgress: 50,
        lastAction: "ROLL_START",
      });
    };

    let count = 3;
    const runCountdown = () => {
      if (!isRollingRef.current || isDecelRef.current) return;
      if (count >= 1) {
        broadcast({
          stageState: "rolling",
          drawPhase: "countdown",
          countdownValue: count,
          isRolling: true,
          isDecelerating: false,
          rollingRoomNo: "----",
          lockedCount: 0,
          rollProgress: 4,
          lastAction: "COUNTDOWN",
        });
        count -= 1;
        rollTimerRef.current = setTimeout(runCountdown, COUNTDOWN_STEP_MS);
      } else {
        beginManualSpin();
      }
    };
    runCountdown();
  }, [canDraw, eligibleRooms, broadcast, clearAllDrawTimers]);
  startCountdownRef.current = startCountdown;

  /** The main draw button: Start Draw → (Start 3-2-1 Now) → STOP. */
  const mainDrawAction = () => {
    if (drawPhase === "rolling") stopRollingAndReveal();
    else if (drawPhase === "ready") startCountdown();
    else if (!isRolling) showGetReady();
  };

  // Space bar = main draw button, on the Draw tab only
  const onSpaceRef = useRef<() => boolean>(() => false);
  onSpaceRef.current = () => {
    if (activeTab !== "draw" || prizeModalOpen || editingRoom || parsedImport) return false;
    // One press too many after STOP must not throw away the winner on screen
    if (pendingWinner && !winnerConfirmed) showToast("Confirm or forfeit this winner first.", "error");
    else mainDrawAction();
    return true;
  };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.ctrlKey || e.altKey || e.metaKey) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      // preventDefault: no page scroll, and no click on whichever button was used last (e.g. Standby)
      if (e.repeat || onSpaceRef.current()) e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const confirmWinner = () => {
    if (!pendingWinner || winnerConfirmed || !selectedPrize) return;
    const rec: WinnerRecord = {
      roomNo: normalizeRoomNo(pendingWinner.roomNo),
      prizeId: selectedPrize.id,
      prizeName: selectedPrize.name,
      time: new Date().toLocaleTimeString("en-GB", { hour12: false }),
    };
    const nextWinners = [rec, ...winners];
    const nextRooms = recomputeRoomStatuses(rooms, exclusionRules, nextWinners);
    const nextPrizes = prizes.map((p) =>
      p.id === selectedPrize.id ? { ...p, remaining: Math.max(0, p.remaining - 1) } : p
    );

    setWinners(nextWinners);
    setRooms(nextRooms);
    setPrizes(nextPrizes);
    setWinnerConfirmed(true);
    broadcast({
      winnerConfirmed: true,
      winners: nextWinners,
      eligibleCount: nextRooms.filter((r) => r.status === "ELIGIBLE").length,
      wonCount: nextRooms.filter((r) => r.status === "WON").length,
      totalRemainingPrizes: nextPrizes.reduce((a, b) => a + b.remaining, 0),
      lastAction: "CONFIRM",
    });
    showToast(`Room ${rec.roomNo} confirmed.`);
  };

  const forfeitAndRedraw = () => {
    if (!pendingWinner || winnerConfirmed) return;
    const targetNo = normalizeRoomNo(pendingWinner.roomNo);
    const nextRooms = recomputeRoomStatuses(
      rooms.map((r) => (normalizeRoomNo(r.roomNo) === targetNo ? { ...r, status: "FORFEITED" } : r)),
      exclusionRules,
      winners
    );
    setRooms(nextRooms);
    if (!mutedRef.current) sfx.playDisqualify();
    showToast(`Room ${targetNo} forfeited.`);
    setPendingWinner(null);
    setTimeout(() => showGetReady(), 200);
  };

  const handleSavePrize = (prize: PrizeItem) => {
    setPrizes((prev) => {
      const exists = prev.some((p) => p.id === prize.id);
      if (exists) return prev.map((p) => (p.id === prize.id ? prize : p));
      return [...prev, prize];
    });
    setSelectedPrizeId(prize.id);
    showToast("Prize saved.");
  };

  const handleDeletePrize = (prizeId: string) => {
    if (prizes.length <= 1) {
      showToast("At least 1 prize is required.", "error");
      return;
    }
    const remainingPrizes = prizes.filter((p) => p.id !== prizeId);
    setPrizes(remainingPrizes);
    if (selectedPrizeId === prizeId) {
      setSelectedPrizeId(remainingPrizes[0].id);
    }
    showToast("Prize deleted.");
  };

  const handleRoomFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImporting(true);
    try {
      const parsed = await parseRoomFile(file);
      if (parsed.roomNos.length === 0) {
        showToast("No occupied rooms found in file.", "error");
        return;
      }
      setParsedImport(parsed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to read file.", "error");
    } finally {
      setImporting(false);
    }
  };

  const applyImport = (mode: "merge" | "replace", chosenRoomNos: string[]) => {
    if (!parsedImport) return;
    const { rooms: nextRooms } = mergeImportedRooms(
      rooms,
      chosenRoomNos,
      exclusionRules,
      winners,
      mode
    );
    setRooms(nextRooms);
    setParsedImport(null);
    showToast(`${nextRooms.filter((r) => r.status === "ELIGIBLE").length} eligible rooms ready.`);
  };

  const handleAddRoom = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const norm = normalizeRoomNo(roomInput);
    if (!norm) return;
    if (rooms.some((r) => normalizeRoomNo(r.roomNo) === norm)) {
      showToast(`Room ${norm} already exists.`, "error");
      return;
    }
    const nextRooms = recomputeRoomStatuses(
      [...rooms, { roomNo: norm, status: "ELIGIBLE" }],
      exclusionRules,
      winners
    );
    setRooms(nextRooms);
    setRoomInput("");
    showToast(`Room ${norm} added.`);
  };

  const handleSaveRoomEdit = (oldRoomNo: string, nextRoomNo: string, nextStatus: RoomStatus) => {
    const nextRooms = recomputeRoomStatuses(
      rooms.map((r) =>
        r.roomNo === oldRoomNo ? { roomNo: nextRoomNo, status: nextStatus } : r
      ),
      exclusionRules,
      winners
    );
    setRooms(nextRooms);
    showToast(`Room ${nextRoomNo} updated.`);
  };

  const handleDeleteRoom = (room: RoomEntry) => {
    if (room.status === "WON") {
      showToast("Remove from winners list before deleting this room.", "error");
      return;
    }
    setRooms((prev) => prev.filter((r) => r.roomNo !== room.roomNo));
    showToast(`Room ${room.roomNo} deleted.`);
  };

  const handleDeleteWinner = (winner: WinnerRecord) => {
    const key = `${winner.roomNo}-${winner.time}`;
    if (confirmRemoveWinner !== key) {
      setConfirmRemoveWinner(key);
      setTimeout(() => setConfirmRemoveWinner((cur) => (cur === key ? null : cur)), 3500);
      return;
    }
    const nextWinners = winners.filter(
      (w) => !(w.roomNo === winner.roomNo && w.time === winner.time)
    );
    const nextRooms = recomputeRoomStatuses(rooms, exclusionRules, nextWinners);
    const nextPrizes = prizes.map((p) =>
      p.id === winner.prizeId
        ? { ...p, remaining: Math.min(p.quota, p.remaining + 1) }
        : p
    );
    setWinners(nextWinners);
    setRooms(nextRooms);
    setPrizes(nextPrizes);
    setConfirmRemoveWinner(null);
    showToast(`Winner room ${winner.roomNo} removed.`);
  };

  const handleAddExclusionRule = (rule: ExclusionRule) => {
    const nextRules = [...exclusionRules, rule];
    setExclusionRules(nextRules);
    setRooms((prev) => recomputeRoomStatuses(prev, nextRules, winners));
    showToast(`Room ${rule.roomNo} excluded.`);
  };

  const handleRemoveExclusionRule = (roomNo: string) => {
    const norm = normalizeRoomNo(roomNo);
    const nextRules = exclusionRules.filter((r) => normalizeRoomNo(r.roomNo) !== norm);
    setExclusionRules(nextRules);
    setRooms((prev) => recomputeRoomStatuses(prev, nextRules, winners));
    showToast(`Exclusion removed for room ${norm}.`);
  };

  const handleRestoreDefaultExclusions = () => {
    setExclusionRules(DEFAULT_EXCLUDED_ROOMS);
    setRooms((prev) => recomputeRoomStatuses(prev, DEFAULT_EXCLUDED_ROOMS, winners));
    showToast("Exclusions reset to defaults.");
  };

  const exportWinnersCsv = () => {
    if (winners.length === 0) {
      showToast("No confirmed winners yet.", "error");
      return;
    }
    const header = "Time,Room No,Prize Name\n";
    const rows = winners
      .map((w) => `"${w.time}","${w.roomNo}","${w.prizeName.replace(/"/g, '""')}"`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "beyond_2027_winners.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#060911] text-slate-100">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <img
              src="/images/swiss-belhotel-waterfront-darkbg.png"
              alt="Swiss-Belhotel Waterfront Makassar"
              width={834}
              height={132}
              className="h-6 w-auto"
            />
            <span className="hidden sm:inline-block h-5 w-px bg-slate-800" aria-hidden="true" />
            <div>
              <h1 className="text-base sm:text-lg font-bold text-white leading-tight">Operator</h1>
              <p className="text-xs text-slate-300 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span>{STAGE_LABEL[stageState]}</span>
                <span aria-hidden="true">•</span>
                <span className={syncStatus === "saved" ? "text-emerald-300" : "text-slate-400"}>
                  {syncStatus === "saving" ? "Saving..." : syncStatus === "saved" ? "Saved to server" : "Local"}
                </span>
                <span aria-hidden="true">•</span>
                {!liveSyncOk ? (
                  <span className="text-rose-300 font-semibold">Stage sync error</span>
                ) : liveScreens !== null && liveScreens > 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                    {liveScreens} {liveScreens === 1 ? "screen" : "screens"} live
                  </span>
                ) : (
                  <span className="text-amber-300">No stage connected</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                // Only the public screens play music; the operator just sends the state
                const next = !mutedRef.current;
                mutedRef.current = next;
                setMuted(next);
                localStorage.setItem(MUTED_STORAGE_KEY, next ? "1" : "0");
                broadcast({ lastAction: "AUDIO" });
              }}
              aria-label={muted ? "Unmute sound" : "Mute sound"}
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 transition"
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-rose-300" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4 text-slate-200" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
            <Link
              href="/stage"
              target="_blank"
              className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-slate-200 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              LED Stage
            </Link>
          </div>
        </header>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
          <div className="rounded-2xl bg-[#0d121d] border border-emerald-500/35 px-3 py-3">
            <div className="text-2xl font-extrabold text-emerald-200 leading-none">{eligibleRooms.length}</div>
            <div className="text-xs text-slate-300 mt-1">Eligible</div>
          </div>
          <div className="rounded-2xl bg-[#0d121d] border border-slate-800 px-3 py-3">
            <div className="text-2xl font-extrabold text-amber-200 leading-none">{excludedCount}</div>
            <div className="text-xs text-slate-300 mt-1">Excluded</div>
          </div>
          <div className="rounded-2xl bg-[#0d121d] border border-slate-800 px-3 py-3">
            <div className="text-2xl font-extrabold text-sky-200 leading-none">{wonCount}</div>
            <div className="text-xs text-slate-300 mt-1">Won</div>
          </div>
          <div className="rounded-2xl bg-[#0d121d] border border-slate-800 px-3 py-3">
            <div className="text-2xl font-extrabold text-white leading-none">{totalRemaining}</div>
            <div className="text-xs text-slate-300 mt-1">Prizes Left</div>
          </div>
        </div>

        <nav className="flex gap-2 border-b border-slate-800 pb-3" role="tablist" aria-label="Operator menu">
          {(
            [
              { id: "draw", label: "Draw", icon: Play },
              { id: "prizes", label: "Prizes", icon: Gift },
              { id: "rooms", label: "Rooms", icon: DoorOpen },
            ] as Array<{ id: OperatorTab; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition ${
                  active
                    ? "bg-white text-slate-950"
                    : "bg-[#0d121d] text-slate-200 border border-slate-800 hover:border-slate-600"
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        {toast && (
          <div
            role={toast.kind === "error" ? "alert" : "status"}
            className={`px-4 py-2.5 rounded-xl border text-sm font-medium ${
              toast.kind === "error"
                ? "bg-rose-950/75 border-rose-500/60 text-rose-100"
                : "bg-slate-900 border-slate-600 text-white"
            }`}
          >
            {toast.msg}
          </div>
        )}

        <main>
          {activeTab === "draw" && (
            <div className="space-y-5">
              <section className="rounded-2xl bg-[#0d121d] border border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-white">Select Prize</h2>
                  <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Select doorprize session">
                    {PRIZE_SESSIONS.map((s) => {
                      const active = activeSession === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            setActiveSession(s.id);
                            const firstInSession = prizes.find((p) => p.session === s.id && p.remaining > 0) || prizes.find((p) => p.session === s.id);
                            if (firstInSession) setSelectedPrizeId(firstInSession.id);
                          }}
                          className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition ${
                            active
                              ? "bg-white text-slate-950 border-white"
                              : "bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600"
                          }`}
                        >
                          {s.label} <span className="font-normal opacity-75">({s.time.split(" - ")[0]})</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeSession === "ALL"}
                      onClick={() => setActiveSession("ALL")}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition ${
                        activeSession === "ALL"
                          ? "bg-white text-slate-950 border-white"
                          : "bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600"
                      }`}
                    >
                      All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {visiblePrizes.map((p) => {
                    const active = selectedPrize?.id === p.id;
                    const empty = p.remaining <= 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPrizeId(p.id)}
                        className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition ${
                          active
                            ? "bg-slate-800 border-white ring-1 ring-white/40"
                            : "bg-slate-950/70 border-slate-800 hover:border-slate-600"
                        } ${empty ? "opacity-55" : ""}`}
                      >
                        <div className="w-12 h-12 shrink-0 rounded-lg bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center">
                          {p.image ? (
                            <img
                              src={p.image}
                              alt={p.name}
                              width={48}
                              height={48}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <Gift className="w-5 h-5 text-slate-300" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white leading-snug line-clamp-2">{p.name}</div>
                          <div className="text-xs text-slate-300 mt-0.5">
                            {empty ? "Depleted" : `${p.remaining} / ${p.quota}`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl bg-[#0d121d] border border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-white">Stage Controls</h2>
                  <span
                    className={`px-3 py-1 rounded-lg border text-xs font-semibold ${
                      drawPhase === "rolling"
                        ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                        : drawPhase === "decelerating" || drawPhase === "suspense"
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                        : "bg-slate-950 border-slate-800 text-slate-300"
                    }`}
                  >
                    {drawPhase === "ready"
                      ? "Get Ready · Click to start now"
                      : drawPhase === "countdown"
                      ? "Countdown..."
                      : drawPhase === "rolling"
                      ? "Spinning · Ready to Stop"
                      : drawPhase === "decelerating" || drawPhase === "suspense"
                      ? "Locking Winner..."
                      : "Manual Stop"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={goStandby}
                    className="min-h-[56px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sm font-bold text-white flex items-center justify-center gap-2 transition"
                  >
                    <Tv className="w-5 h-5" aria-hidden="true" />
                    Standby
                  </button>
                  <button
                    type="button"
                    onClick={triggerShowcase}
                    disabled={isRolling}
                    className="min-h-[56px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-45 border border-slate-700 text-sm font-bold text-white flex items-center justify-center gap-2 transition"
                  >
                    <Monitor className="w-5 h-5" aria-hidden="true" />
                    Show Prize
                  </button>
                  <button
                    type="button"
                    disabled={drawPhase === "countdown" || drawPhase === "decelerating" || drawPhase === "suspense"}
                    onClick={mainDrawAction}
                    className={`min-h-[56px] px-4 rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-60 ${
                      drawPhase === "rolling"
                        ? "bg-rose-500 hover:bg-rose-400 text-white"
                        : drawPhase === "ready"
                        ? "bg-emerald-400 hover:bg-emerald-300 text-slate-950"
                        : "bg-white hover:bg-slate-200 text-slate-950"
                    }`}
                  >
                    {drawPhase === "rolling" ? (
                      <Square className="w-5 h-5 fill-current" aria-hidden="true" />
                    ) : (
                      <Play className="w-5 h-5" aria-hidden="true" />
                    )}
                    {drawPhase === "rolling"
                      ? "STOP"
                      : drawPhase === "ready"
                      ? "Start 3-2-1 Now"
                      : drawPhase === "countdown"
                      ? "Starting..."
                      : drawPhase === "decelerating" || drawPhase === "suspense"
                      ? "Locking..."
                      : "Start Draw"}
                    {(drawPhase === "rolling" || drawPhase === "ready" || !isRolling) && (
                      <kbd className="rounded-md border border-current px-1.5 py-0.5 font-sans text-[11px] font-bold opacity-70">
                        SPACE
                      </kbd>
                    )}
                  </button>
                </div>

                {stageState === "winner" && pendingWinner && !winnerConfirmed && (
                  <div className="rounded-2xl bg-emerald-950/35 border-2 border-emerald-400/70 p-5 space-y-4">
                    <div className="text-center sm:text-left">
                      <p className="text-2xl sm:text-3xl font-extrabold text-white font-mono">
                        ROOM {pendingWinner.roomNo}
                      </p>
                      <p className="text-sm text-slate-200 mt-0.5">{selectedPrize?.name}</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={confirmWinner}
                        className="min-h-[52px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
                      >
                        <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                        Confirm Winner
                      </button>
                      <button
                        type="button"
                        onClick={forfeitAndRedraw}
                        className="min-h-[52px] px-4 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-400/60 text-rose-100 font-bold text-sm flex items-center justify-center gap-2 transition"
                      >
                        <RotateCcw className="w-5 h-5" aria-hidden="true" />
                        Forfeit & Redraw
                      </button>
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-2xl bg-[#0d121d] border border-slate-800 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-sky-200" aria-hidden="true" />
                    Winners ({winners.length})
                  </h2>
                  <button
                    type="button"
                    onClick={exportWinnersCsv}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Export CSV
                  </button>
                </div>

                {winners.length === 0 ? (
                  <p className="text-sm text-slate-400 py-2">No confirmed winners yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {winners.map((w, idx) => {
                      const key = `${w.roomNo}-${w.time}`;
                      const confirming = confirmRemoveWinner === key;
                      const wonPrize = prizes.find((p) => p.id === w.prizeId);
                      const [wonTitle, wonBrand] = splitPrizeName(w.prizeName);
                      return (
                        <div
                          key={`${key}-${idx}`}
                          className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-3"
                        >
                          <div className="w-16 h-16 shrink-0 rounded-lg bg-slate-900 border border-slate-700 p-1 overflow-hidden flex items-center justify-center">
                            {wonPrize?.image ? (
                              <img
                                src={wonPrize.image}
                                alt=""
                                width={64}
                                height={64}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <Gift className="w-6 h-6 text-slate-300" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-lg leading-tight font-extrabold text-white font-mono">
                              {w.roomNo}
                            </div>
                            <div className="text-sm font-semibold text-white leading-snug">{wonTitle}</div>
                            <div className="text-xs text-slate-300">
                              {[wonBrand, wonPrize && `Session ${wonPrize.session ?? 1}`].filter(Boolean).join(" · ")}
                            </div>
                            {wonPrize?.detail && (
                              <div className="mt-1 text-xs text-slate-400 whitespace-pre-line [overflow-wrap:anywhere]">
                                {wonPrize.detail}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col items-end gap-2 shrink-0">
                            <span className="text-xs font-mono text-slate-400">{w.time}</span>
                            <button
                              type="button"
                              onClick={() => handleDeleteWinner(w)}
                              aria-label={`Remove winner room ${w.roomNo}`}
                              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold transition ${
                                confirming
                                  ? "bg-rose-500 border-rose-400 text-white"
                                  : "bg-slate-900 hover:bg-rose-950/70 border-slate-700 text-rose-200"
                              }`}
                            >
                              {confirming ? "Confirm?" : "Remove"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === "prizes" && (
            <section className="rounded-2xl bg-[#0d121d] border border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-white">Prizes</h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPrize(null);
                    setPrizeModalOpen(true);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-slate-200 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add Prize
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {prizes.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-slate-800 bg-slate-950 p-4 flex flex-col gap-3"
                  >
                    <div className="aspect-[16/9] w-full rounded-xl bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center p-3">
                      {p.image ? (
                        <img
                          src={p.image}
                          alt={p.name}
                          width={480}
                          height={270}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="text-center space-y-1 text-slate-400">
                          <Gift className="w-8 h-8 mx-auto" aria-hidden="true" />
                          <p className="text-xs">No image</p>
                        </div>
                      )}
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-slate-300 bg-slate-900 border border-slate-700 px-2 py-0.5 rounded-md mb-1">
                          Session {p.session ?? 1}
                        </span>
                        <div className="text-base font-bold text-white">{p.name}</div>
                        <div className="text-xs text-slate-300 mt-0.5">
                          {p.remaining} / {p.quota} unit
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPrize(p);
                            setPrizeModalOpen(true);
                          }}
                          className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1 transition"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePrize(p.id)}
                          aria-label={`Delete prize ${p.name}`}
                          className="min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-slate-700 text-xs font-semibold text-rose-200 inline-flex items-center gap-1 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === "rooms" && (
            <div className="space-y-5">
              <section className="rounded-2xl bg-[#0d121d] border border-slate-800 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-white">Import Rooms</h2>
                  <label
                    htmlFor="room-file-import"
                    className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-xs font-bold flex items-center gap-2 transition"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    {importing ? "Reading..." : "Import Excel / CSV"}
                    <input
                      id="room-file-import"
                      type="file"
                      accept=".xls,.xlsx,.csv"
                      disabled={importing}
                      onChange={handleRoomFileSelect}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyExcelPreset("all")}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white transition"
                  >
                    All Guest Rooms ({EXCEL_ALL_GUEST_ROOMS.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => applyExcelPreset("occupied")}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white transition"
                  >
                    Occupied Only ({EXCEL_OCCUPIED_ROOMS.length})
                  </button>
                </div>
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5">
                  <ExclusionRulesPanel
                    rules={exclusionRules}
                    onAddRule={handleAddExclusionRule}
                    onRemoveRule={handleRemoveExclusionRule}
                    onRestoreDefaults={handleRestoreDefaultExclusions}
                  />
                </div>

                <section className="lg:col-span-7 rounded-2xl bg-[#0d121d] border border-slate-800 p-5 space-y-4">
                  <h2 className="text-xs font-bold tracking-wider uppercase text-slate-200 flex items-center gap-2">
                    <DoorOpen className="w-4 h-4 text-slate-300" aria-hidden="true" />
                    Room List
                  </h2>

                  <form onSubmit={handleAddRoom} className="flex gap-2">
                    <label htmlFor="manual-room-input" className="sr-only">
                      Add room number
                    </label>
                    <input
                      id="manual-room-input"
                      type="text"
                      value={roomInput}
                      onChange={(e) => setRoomInput(e.target.value)}
                      placeholder="Room no. (e.g. 1528)"
                      className="flex-1 min-h-[44px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-base sm:text-xs text-white placeholder:text-slate-500"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 bg-white text-slate-950 font-bold rounded-xl text-xs hover:bg-slate-200 transition"
                    >
                      Add
                    </button>
                  </form>

                  <div className="space-y-2.5">
                    <label htmlFor="room-search-input" className="sr-only">
                      Search room number
                    </label>
                    <input
                      id="room-search-input"
                      type="search"
                      value={roomSearch}
                      onChange={(e) => setRoomSearch(e.target.value)}
                      placeholder="Search room number..."
                      className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-base sm:text-xs text-white placeholder:text-slate-500"
                    />

                    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter room status">
                      {(
                        [
                          { key: "ALL", label: `All (${rooms.length})` },
                          { key: "ELIGIBLE", label: `Eligible (${eligibleRooms.length})` },
                          { key: "WON", label: `Won (${wonCount})` },
                          { key: "EXCLUDED", label: `Excluded (${excludedCount})` },
                        ] as Array<{ key: RoomFilterTab; label: string }>
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          role="tab"
                          aria-selected={roomTab === tab.key}
                          onClick={() => setRoomTab(tab.key)}
                          className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold border transition ${
                            roomTab === tab.key
                              ? "bg-white text-slate-950 border-white"
                              : "bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[380px] overflow-y-auto pr-1">
                    {filteredRooms.length === 0 ? (
                      <p className="sm:col-span-2 text-xs text-slate-400 py-6 text-center">
                        No rooms found.
                      </p>
                    ) : (
                      filteredRooms.map((r) => {
                        const badge = STATUS_BADGE[r.status];
                        return (
                          <div
                            key={r.roomNo}
                            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-bold font-mono text-slate-100">{r.roomNo}</span>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${badge.className}`}
                              >
                                {r.status === "EXCLUDED" && r.exclusionReason ? r.exclusionReason : badge.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingRoom(r)}
                                aria-label={`Edit room ${r.roomNo}`}
                                className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRoom(r)}
                                aria-label={`Delete room ${r.roomNo}`}
                                className="w-8 h-8 rounded-lg hover:bg-rose-950/70 text-slate-400 hover:text-rose-200 flex items-center justify-center transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              </div>

              <section className="rounded-2xl bg-[#0d121d] border border-rose-900/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xs font-bold text-rose-200">Reset Data</h2>
                  <p className="text-xs text-slate-300 mt-0.5">Clear winners and restore defaults.</p>
                </div>
                <button
                  type="button"
                  onClick={handleResetData}
                  className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition ${
                    confirmReset
                      ? "bg-rose-500 border-rose-400 text-white"
                      : "bg-slate-950 hover:bg-rose-950/60 border-rose-500/40 text-rose-200"
                  }`}
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  {confirmReset ? "Confirm Reset" : "Reset"}
                </button>
              </section>
            </div>
          )}
        </main>
      </div>

      <PrizeManagerModal
        open={prizeModalOpen}
        editingPrize={editingPrize}
        onClose={() => {
          setPrizeModalOpen(false);
          setEditingPrize(null);
        }}
        onSave={handleSavePrize}
      />

      <ImportPreviewModal
        parsed={parsedImport}
        existingRooms={rooms}
        exclusionRules={exclusionRules}
        winners={winners}
        onClose={() => setParsedImport(null)}
        onApply={applyImport}
      />

      <RoomEditModal
        room={editingRoom}
        existingRoomNos={rooms.map((r) => r.roomNo)}
        onClose={() => setEditingRoom(null)}
        onSave={handleSaveRoomEdit}
      />
    </div>
  );
}
