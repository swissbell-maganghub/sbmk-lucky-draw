"use client";
import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import confetti from "canvas-confetti";
import gsap from "gsap";
import { motion, useReducedMotion } from "framer-motion";
import { DoorOpen, Gift } from "lucide-react";
import { INITIAL_PRIZES, SAMPLE_ROOMS, splitPrizeName } from "@/lib/data";
import {
  COUNTDOWN_STEP_MS,
  GET_READY_MS,
  loadStageSnapshot,
  subscribeStageState,
  type SyncedDrawState,
} from "@/lib/draw-sync";
import { OpeningTitles } from "@/components/stage/OpeningTitles";
import { PrizeVectorArt } from "@/components/stage/PrizeVectorArt";
import { sfx } from "@/lib/sfx";

const StageThreeBg = dynamic(
  () => import("@/components/stage/StageThreeBg").then((m) => m.StageThreeBg),
  { ssr: false }
);

const INITIAL_ELIGIBLE = SAMPLE_ROOMS.filter((r) => r.status === "ELIGIBLE").length;

const DEFAULT_SNAPSHOT: SyncedDrawState = {
  stageState: "standby",
  drawPhase: "idle",
  countdownValue: null,
  selectedPrize: INITIAL_PRIZES[0],
  eligibleCount: INITIAL_ELIGIBLE,
  totalRemainingPrizes: INITIAL_PRIZES.reduce((a, b) => a + b.remaining, 0),
  isRolling: false,
  isDecelerating: false,
  rollingRoomNo: "0000",
  lockedCount: 0,
  rollProgress: 18,
  pendingWinner: null,
  winnerConfirmed: false,
  winners: [],
  eventStamp: 0,
};

function fireGrandSilverConfetti() {
  const colors = ["#ffffff", "#f4f4f5", "#e4e4e7", "#d4d4d8", "#a1a1aa"];
  confetti({ particleCount: 120, spread: 95, startVelocity: 48, origin: { y: 0.58 }, colors });
  setTimeout(() => {
    confetti({ particleCount: 80, angle: 58, spread: 68, origin: { x: 0.02, y: 0.72 }, colors });
    confetti({ particleCount: 80, angle: 122, spread: 68, origin: { x: 0.98, y: 0.72 }, colors });
  }, 220);
  setTimeout(() => {
    confetti({ particleCount: 65, angle: 65, spread: 75, origin: { x: 0.14, y: 0.65 }, colors });
    confetti({ particleCount: 65, angle: 115, spread: 75, origin: { x: 0.86, y: 0.65 }, colors });
  }, 620);
}

function PrizeVisual({
  image,
  name,
  svgKey,
}: {
  image?: string;
  name: string;
  svgKey?: "motor" | "tv" | "phone" | "voucher";
}) {
  if (image) {
    return (
      <img
        src={image}
        alt={name}
        width={640}
        height={400}
        className="w-full h-full object-contain [filter:drop-shadow(0_0_calc(26*var(--u))_rgba(255,255,255,0.38))]"
      />
    );
  }
  return <PrizeVectorArt kind={svgKey || "voucher"} />;
}

/** Absorbs network jitter while the digits lock. Never applied to 3-2-1: the MC counts along live. */
const PLAYOUT_BUFFER_MS = 300;
const TIMED_ACTIONS = new Set<SyncedDrawState["lastAction"]>([
  "COUNTDOWN",
  "ROLL_START",
  "DECEL_START",
  "LOCK_CHAR",
  "SUSPENSE",
  "WINNER",
]);

const DIGIT_ALPHABET = "0123456789";

function randomDigits(len: number): string {
  let out = "";
  for (let i = 0; i < len; i += 1) {
    out += DIGIT_ALPHABET[Math.floor(Math.random() * DIGIT_ALPHABET.length)];
  }
  return out;
}

export default function StagePage() {
  const [snap, setSnap] = useState<SyncedDrawState>(DEFAULT_SNAPSHOT);
  const [displayRoomNo, setDisplayRoomNo] = useState<string>("0000");
  const [bloomKey, setBloomKey] = useState(0);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [introOpen, setIntroOpen] = useState(true);
  const winnerCardRef = useRef<HTMLDivElement>(null);
  const roomPoolRef = useRef<string[]>([]);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const saved = loadStageSnapshot();
    if (saved) setSnap(saved);
    if (typeof saved?.muted === "boolean") sfx.setMuted(saved.muted);

    sfx.preload();
    sfx.unlock();

    const applySnapshot = (next: SyncedDrawState) => {
      if (Array.isArray(next.roomPool) && next.roomPool.length > 0) {
        roomPoolRef.current = next.roomPool;
      }
      setSnap((prev) => {
        const shouldKeepImage =
          Boolean(next.selectedPrize) &&
          Boolean(prev.selectedPrize) &&
          next.selectedPrize?.id === prev.selectedPrize?.id &&
          next.selectedPrize?.image === undefined &&
          prev.selectedPrize?.image !== undefined;
        if (!shouldKeepImage || !next.selectedPrize) return next;
        return {
          ...next,
          selectedPrize: { ...next.selectedPrize, image: prev.selectedPrize?.image },
        };
      });
      if (!next.lastAction || next.stageState !== "rolling") {
        sfx.syncTo(next.stageState === "rolling", next.drawPhase === "rolling");
      }
      switch (next.lastAction) {
        case "SHOWCASE":
          sfx.playShowcase();
          break;
        case "GET_READY":
          sfx.playGetReady();
          break;
        case "COUNTDOWN":
          sfx.playCountdown(next.countdownValue ?? 3);
          break;
        case "ROLL_START":
          sfx.startSpin();
          break;
        case "DECEL_START":
          sfx.startSlowdown();
          break;
        case "LOCK_CHAR":
          sfx.playLock(next.lockedCount - 1);
          break;
        case "SUSPENSE":
          sfx.playSuspense();
          break;
        case "WINNER":
          sfx.playWinner();
          setBloomKey((k) => k + 1);
          fireGrandSilverConfetti();
          break;
        case "CONFIRM":
        case "CONFETTI":
          sfx.playConfirm();
          fireGrandSilverConfetti();
          break;
        case "RESET":
          sfx.resetToStandby();
          break;
        default:
          break;
      }
    };

    // Play draw events back with the spacing they had on the operator (eventStamp),
    // not with the uneven spacing they arrive in over the network.
    let queue: Array<{ next: SyncedDrawState; timer: ReturnType<typeof setTimeout> }> = [];
    let clockOffset: number | null = null;
    let lastPlayAt = 0;
    let countingDown = false;
    const clearQueue = () => {
      queue.forEach(({ timer }) => clearTimeout(timer));
      queue = [];
      clockOffset = null;
      lastPlayAt = 0;
      countingDown = false;
    };
    const enqueue = (next: SyncedDrawState, delayMs: number) => {
      const timer = setTimeout(() => {
        const item = queue.shift();
        if (item) applySnapshot(item.next);
      }, delayMs);
      queue.push({ next, timer });
    };

    const unsub = subscribeStageState((next) => {
      // Sound on/off is controlled by the operator only, and applies immediately
      if (typeof next.muted === "boolean") sfx.setMuted(next.muted);
      if (next.lastAction === "AUDIO") {
        // Audio-only event: leave the running countdown/draw visuals untouched
        return;
      }
      if (next.lastAction === "RESET") {
        clearQueue();
        applySnapshot(next);
        return;
      }

      const now = Date.now();
      if (next.lastAction === "COUNTDOWN" && next.countdownValue === 3) {
        // Show 3 the moment it arrives, then run 2, 1 and the spin here so neither the
        // network nor a throttled operator tab can hold a number back
        clearQueue();
        countingDown = true;
        clockOffset = now - next.eventStamp;
        lastPlayAt = now + 3 * COUNTDOWN_STEP_MS;
        applySnapshot(next);
        enqueue({ ...next, countdownValue: 2 }, COUNTDOWN_STEP_MS);
        enqueue({ ...next, countdownValue: 1 }, 2 * COUNTDOWN_STEP_MS);
        enqueue(
          { ...next, drawPhase: "rolling", countdownValue: null, rollProgress: 50, lastAction: "ROLL_START" },
          3 * COUNTDOWN_STEP_MS
        );
        return;
      }
      if (countingDown) {
        if (next.drawPhase === "countdown") return; // already counting locally
        countingDown = false;
        if (next.lastAction === "ROLL_START") {
          // The spin is already started (or queued) here: only take over the real room numbers
          if (next.roomPool?.length) roomPoolRef.current = next.roomPool;
          return;
        }
        clearQueue();
      }
      let playAt = Math.max(now, lastPlayAt);
      if (TIMED_ACTIONS.has(next.lastAction)) {
        const lag = now - next.eventStamp;
        clockOffset =
          clockOffset === null || next.lastAction === "DECEL_START" ? lag + PLAYOUT_BUFFER_MS : Math.max(clockOffset, lag);
        playAt = Math.max(playAt, next.eventStamp + clockOffset);
      }
      lastPlayAt = playAt;
      if (playAt <= now && queue.length === 0) {
        applySnapshot(next);
        return;
      }
      enqueue(next, playAt - now);
    });

    const unlockAudio = () => sfx.unlock();
    const blockedTimer = setInterval(() => setSoundBlocked(sfx.isBlocked()), 500);
    window.addEventListener("click", unlockAudio);
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);

    return () => {
      unsub();
      clearQueue();
      sfx.stopAll();
      clearInterval(blockedTimer);
      window.removeEventListener("click", unlockAudio);
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  useEffect(() => {
    const phase = snap.drawPhase || "idle";
    if (snap.stageState === "rolling" && phase === "rolling") {
      const spinOnce = () => {
        const pool = roomPoolRef.current;
        if (pool.length > 0) {
          setDisplayRoomNo(pool[Math.floor(Math.random() * pool.length)]);
        } else {
          setDisplayRoomNo(randomDigits((snap.rollingRoomNo || "0000").length));
        }
      };
      spinOnce();
      const id = setInterval(spinOnce, 55);
      return () => clearInterval(id);
    }

    if (snap.stageState === "rolling" && phase === "decelerating") {
      const base = snap.rollingRoomNo || "0000";
      const len = base.length;
      const locked = Math.min(len, Math.max(0, snap.lockedCount || 0));
      const scrambleOnce = () => {
        let out = base.slice(0, locked);
        for (let i = locked; i < len; i += 1) {
          out += DIGIT_ALPHABET[Math.floor(Math.random() * DIGIT_ALPHABET.length)];
        }
        setDisplayRoomNo(out);
      };
      scrambleOnce();
      if (locked >= len) return;
      const id = setInterval(scrambleOnce, 65);
      return () => clearInterval(id);
    }

    setDisplayRoomNo(snap.rollingRoomNo || "0000");
  }, [snap.stageState, snap.drawPhase, snap.rollingRoomNo, snap.lockedCount]);

  useEffect(() => {
    if (snap.stageState === "winner" && winnerCardRef.current && !prefersReducedMotion) {
      gsap.fromTo(
        winnerCardRef.current,
        { opacity: 0, scale: 0.84, y: 36 },
        { opacity: 1, scale: 1, y: 0, duration: 0.82, ease: "expo.out" }
      );
    }
  }, [snap.stageState, snap.pendingWinner?.roomNo, prefersReducedMotion]);

  // Load the photo while the prize is only selected, so it never appears half-loaded on reveal
  useEffect(() => {
    if (snap.selectedPrize?.image) new Image().src = snap.selectedPrize.image;
  }, [snap.selectedPrize?.image]);

  // Opening titles belong to standby only: never cover a live draw, never replay after one
  useEffect(() => {
    if (snap.stageState !== "standby") setIntroOpen(false);
  }, [snap.stageState]);

  const revealStandby = () => {
    if (prefersReducedMotion) return;
    // Real elements, not a selector: this runs inside the OpeningTitles gsap scope
    gsap.from(document.querySelectorAll(".opening-item"), {
      opacity: 0,
      y: 48,
      scale: 0.94,
      duration: 0.8,
      delay: 0.4, // lands as the curtain parts
      stagger: 0.07,
      ease: "expo.out",
      clearProps: "opacity,transform",
    });
  };

  // No on-screen controls for the audience: double-click toggles fullscreen
  const toggleFs = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const phase = snap.drawPhase || "idle";
  const isSuspense = snap.stageState === "rolling" && phase === "suspense";
  const isCountdown = snap.stageState === "rolling" && phase === "countdown" && snap.countdownValue != null;
  const isGetReady = snap.stageState === "rolling" && phase === "ready";
  const warpSpeed = isGetReady
    ? 0.2
    : isCountdown
    ? snap.countdownValue === 1
      ? 1.1
      : snap.countdownValue === 2
      ? 0.65
      : 0.32
    : isSuspense
    ? 0.04
    : snap.isRolling
    ? snap.isDecelerating
      ? 0.72
      : 1.9
    : snap.stageState === "winner"
    ? 0.32
    : 0.08;
  const prize = snap.selectedPrize || INITIAL_PRIZES[0];
  const [prizeTitle, prizeBrand] = splitPrizeName(prize.name);
  const sessionTitle = `DOORPRIZE SESSION ${prize.session ?? 1}`;

  return (
    <main
      onDoubleClick={toggleFs}
      className="relative stage-root min-h-[100dvh] w-full select-none bg-[#030305] text-white overflow-hidden flex flex-col px-[calc(48*var(--u))] pt-[calc(36*var(--u))] pb-[calc(44*var(--u))]"
    >
      {introOpen && <OpeningTitles onReveal={revealStandby} />}
      <StageThreeBg warp={warpSpeed} />

      {/* Soft silver studio light matching the BEYOND 2027 poster */}
      <div
        className="pointer-events-none fixed inset-0 z-[1] bg-[radial-gradient(ellipse_at_50%_42%,rgba(255,255,255,0.09)_0%,rgba(161,161,170,0.04)_38%,transparent_72%)]"
        aria-hidden="true"
      />

      {(snap.isRolling || isSuspense) && <div className="stage-tension-vignette" aria-hidden="true" />}

      {bloomKey > 0 && snap.stageState === "winner" && !prefersReducedMotion && (
        <div key={bloomKey} className="reveal-bloom" aria-hidden="true" />
      )}

      <div className="relative z-10 flex justify-center">
        <img
          src="/images/swiss-belhotel-waterfront-white.png"
          alt="Swiss-Belhotel Waterfront Makassar"
          width={835}
          height={241}
          className="opening-item h-[calc(220*var(--u))] portrait:h-[calc(156*var(--u))] w-auto"
        />
      </div>

      <div className="relative z-10 flex-1 flex items-center justify-center pt-[calc(32*var(--u))]">
        {snap.stageState === "standby" && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center flex flex-col items-center"
          >
            <h1 className="sr-only">BEYOND 2027 - The Silver Future New Year&apos;s Eve Party</h1>
            <div className="opening-item w-[calc(1140*var(--u))] max-w-full">
              <div className="title-blink title-whoosh" style={{ "--title": "url(/images/beyond-2027-chrome.png)" } as React.CSSProperties}>
                <img
                  src="/images/beyond-2027-chrome.png"
                  alt="BEYOND 2027 - The Silver Future New Year's Eve Party"
                  width={2000}
                  height={485}
                  fetchPriority="high"
                  className="w-full h-auto drop-shadow-[0_14px_38px_rgba(255,255,255,0.22)]"
                />
              </div>
            </div>
            <div className="opening-item mt-[calc(28*var(--u))] inline-flex items-center justify-center whitespace-nowrap gap-x-[calc(16*var(--u))] px-[calc(44*var(--u))] py-[calc(14*var(--u))] rounded-full border-[1.5px] border-white bg-black/85 font-geo font-normal text-[calc(26*var(--u))] leading-tight text-white tracking-[0.04em] uppercase">
              <span className="title-blink [--blink-delay:0.25s]">31 DECEMBER 2026</span>
              <span className="text-white/80" aria-hidden="true">|</span>
              <strong className="title-blink [--blink-delay:0.25s] font-extrabold">MAIN LOBBY AREA</strong>
              <span className="text-white/80" aria-hidden="true">|</span>
              <span className="title-blink [--blink-delay:0.25s]">START 22.00 ONWARDS</span>
            </div>
            <div className="opening-item mt-[calc(36*var(--u))] flex flex-col items-center gap-[calc(10*var(--u))]">
              <div className="title-blink [--blink-delay:0.5s] font-geo font-medium text-[calc(24*var(--u))] leading-tight tracking-[0.08em] text-white uppercase">
                EXCLUSIVE PERFORMANCE
              </div>
              <div
                className="title-blink title-whoosh"
                style={{ "--title": "url(/images/celyna-grace-chrome.png)", "--blink-delay": "0.5s" } as React.CSSProperties}
              >
                <img
                  src="/images/celyna-grace-chrome.png"
                  alt="Celyna Grace"
                  width={2000}
                  height={644}
                  className="h-[calc(150*var(--u))] w-auto drop-shadow-[0_8px_24px_rgba(255,255,255,0.22)]"
                />
              </div>
              <div className="title-blink [--blink-delay:0.5s] font-geo font-medium text-[calc(24*var(--u))] leading-tight tracking-[0.08em] text-white uppercase">
                THE WINNER OF INDONESIAN IDOL 2026
              </div>
            </div>
            <div className="opening-item mt-[calc(34*var(--u))] flex items-center justify-center gap-[calc(24*var(--u))] text-[calc(26*var(--u))] leading-tight font-geo text-white">
              <div className="px-[calc(34*var(--u))] py-[calc(14*var(--u))] rounded-full bg-black/75 border-[1.5px] border-white/70 flex items-center gap-[calc(14*var(--u))]">
                <DoorOpen className="w-[calc(30*var(--u))] h-[calc(30*var(--u))]" aria-hidden="true" />
                <span>
                  <strong className="font-extrabold">{snap.eligibleCount}</strong> Rooms
                </span>
              </div>
              <div className="px-[calc(34*var(--u))] py-[calc(14*var(--u))] rounded-full bg-black/75 border-[1.5px] border-white/70 flex items-center gap-[calc(14*var(--u))]">
                <Gift className="w-[calc(30*var(--u))] h-[calc(30*var(--u))]" aria-hidden="true" />
                <span>
                  <strong className="font-extrabold">{snap.totalRemainingPrizes}</strong> Prizes
                </span>
              </div>
            </div>
          </motion.div>
        )}

        {snap.stageState === "showcase" && (
          <motion.div
            key={prize.id}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            className="w-[calc(1600*var(--u))] max-w-full chrome-stage-card rounded-[calc(36*var(--u))] p-[calc(48*var(--u))] grid grid-cols-1 landscape:grid-cols-12 gap-[calc(56*var(--u))] items-center"
          >
            <div className="landscape:col-span-7 rounded-[calc(24*var(--u))] border border-white/20 bg-black/75 aspect-[16/10] flex items-center justify-center p-[calc(32*var(--u))] overflow-hidden">
              <PrizeVisual image={prize.image} name={prize.name} svgKey={prize.svgKey} />
            </div>
            <div className="landscape:col-span-5 min-w-0 flex flex-col items-center landscape:items-start gap-[calc(24*var(--u))] text-center landscape:text-left">
              <p className="font-geo font-semibold text-[calc(28*var(--u))] leading-tight tracking-[0.14em] text-white/85 uppercase">
                {sessionTitle}
              </p>
              <h2 className="font-geo font-extrabold text-[calc(76*var(--u))] text-white tracking-[0.01em] leading-[1.08] [overflow-wrap:anywhere] [text-wrap:balance]">
                {prizeTitle}
                {prizeBrand && (
                  <span className="mt-[calc(14*var(--u))] block font-semibold text-[calc(40*var(--u))] leading-tight tracking-[0.2em] uppercase text-white/85">
                    {prizeBrand}
                  </span>
                )}
              </h2>
              {prize.detail && (
                <p className="font-geo font-medium text-[calc(34*var(--u))] leading-[1.4] text-white whitespace-pre-line [overflow-wrap:anywhere]">
                  {prize.detail}
                </p>
              )}
              <div className="inline-flex px-[calc(32*var(--u))] py-[calc(12*var(--u))] rounded-full border-[1.5px] border-white/85 bg-black/80 font-geo text-[calc(26*var(--u))] leading-tight whitespace-nowrap font-semibold tracking-[0.12em] text-white uppercase">
                Remaining {prize.remaining} / {prize.quota}
              </div>
            </div>
          </motion.div>
        )}

        {isGetReady && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="w-full flex flex-col items-center text-center gap-[calc(44*var(--u))] font-geo text-white"
          >
            <div className="px-[calc(48*var(--u))] py-[calc(16*var(--u))] rounded-full border-[1.5px] border-white bg-black/85 text-[calc(38*var(--u))] leading-tight whitespace-nowrap font-bold tracking-[0.14em] uppercase">
              {sessionTitle}
            </div>
            <h2 className="font-extrabold text-[calc(230*var(--u))] portrait:text-[calc(170*var(--u))] leading-[0.95] whitespace-nowrap drop-shadow-[0_12px_48px_rgba(255,255,255,0.28)]">
              GET READY
            </h2>
            {/* Shows the MC when 3-2-1 starts: right as the bar fills up */}
            <div className="h-[calc(22*var(--u))] w-[calc(1100*var(--u))] max-w-full rounded-full border-[1.5px] border-white/70 bg-black/75 overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: GET_READY_MS / 1000, ease: "linear" }}
                className="h-full w-full origin-left bg-white"
              />
            </div>
            <p className="motion-safe:animate-pulse font-semibold text-[calc(40*var(--u))] leading-tight tracking-[0.14em] uppercase">
              Count down with us
            </p>
          </motion.div>
        )}

        {/* Poster-Matched Editorial Countdown */}
        {snap.stageState === "rolling" && isCountdown && (
          <div className="relative flex flex-col items-center justify-center text-center gap-[calc(36*var(--u))] w-full">
            <div className="inline-flex items-center px-[calc(48*var(--u))] py-[calc(16*var(--u))] rounded-full border-[1.5px] border-white bg-black/85 font-geo text-[calc(38*var(--u))] leading-tight whitespace-nowrap font-bold tracking-[0.14em] uppercase text-white">
              {sessionTitle}
            </div>

            <div className="relative w-[calc(460*var(--u))] h-[calc(460*var(--u))] flex items-center justify-center">
              <motion.div
                key={snap.countdownValue}
                initial={prefersReducedMotion ? { opacity: 0 } : { scale: 1.65, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{
                  duration: prefersReducedMotion ? 0.08 : 0.26,
                  ease: [0.16, 1, 0.3, 1],
                  opacity: { duration: 0.05 }, // readable right on the beat
                }}
                className="font-geo font-extrabold tabular-nums text-[calc(420*var(--u))] text-white leading-none select-none drop-shadow-[0_12px_48px_rgba(255,255,255,0.28)]"
              >
                {snap.countdownValue}
              </motion.div>
              {!prefersReducedMotion && (
                <>
                  <div key={`ring-a-${snap.countdownValue}`} className="shockwave-ring" aria-hidden="true" />
                  {(snap.countdownValue ?? 3) <= 2 && (
                    <div
                      key={`ring-b-${snap.countdownValue}`}
                      className="shockwave-ring"
                      style={{ animationDelay: "0.14s" }}
                      aria-hidden="true"
                    />
                  )}
                </>
              )}
            </div>

            <div className="inline-flex items-center gap-[calc(20*var(--u))] font-geo text-[calc(26*var(--u))] leading-tight font-medium tracking-[0.14em] uppercase text-white">
              <span>THE SILVER FUTURE</span>
              <span className="h-px w-[calc(72*var(--u))] bg-white/80" aria-hidden="true" />
              <span>LUCKY DRAW</span>
            </div>
          </div>
        )}

        {/* Poster-Matched Editorial Rolling Stage */}
        {snap.stageState === "rolling" && !isCountdown && !isGetReady && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: isSuspense ? 1.04 : 1, y: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 24 }}
            className="w-full text-center flex flex-col items-center gap-[calc(42*var(--u))]"
          >
            <div className="inline-flex items-center px-[calc(48*var(--u))] py-[calc(16*var(--u))] rounded-full border-[1.5px] border-white bg-black/85 font-geo text-[calc(38*var(--u))] leading-tight whitespace-nowrap font-bold tracking-[0.14em] uppercase text-white">
              {sessionTitle}
            </div>

            <div
              className="h-px w-[calc(1240*var(--u))] max-w-full bg-gradient-to-r from-transparent via-white/55 to-transparent"
              aria-hidden="true"
            />

            <div className="w-full flex flex-col items-center gap-[calc(34*var(--u))]">
              <div className="font-geo text-[calc(30*var(--u))] leading-tight font-medium tracking-[0.2em] text-white uppercase">
                {isSuspense
                  ? "ROOM NUMBER LOCKED"
                  : snap.isDecelerating
                  ? "LOCKING ROOM NUMBER"
                  : "BEYOND 2027 LUCKY DRAW"}
              </div>

              <div className="flex items-center justify-center gap-[calc(28*var(--u))]">
                {(displayRoomNo || "0000").split("").map((ch, idx) => {
                  const locked = idx < snap.lockedCount;
                  return (
                    <motion.div
                      key={`${idx}-${locked ? ch : "spin"}`}
                      initial={locked && !prefersReducedMotion ? { scale: 1.32, y: -12 } : false}
                      animate={{ scale: 1, y: 0 }}
                      transition={{ type: "spring", stiffness: 460, damping: 18 }}
                      className={`char-cell ${
                        locked ? "locked text-white" : "text-zinc-200"
                      } w-[calc(196*var(--u))] h-[calc(270*var(--u))] rounded-[calc(28*var(--u))] flex items-center justify-center font-geo font-extrabold tabular-nums text-[calc(170*var(--u))] leading-none select-none`}
                    >
                      {ch}
                    </motion.div>
                  );
                })}
              </div>
            </div>

            <div
              className="h-px w-[calc(1240*var(--u))] max-w-full bg-gradient-to-r from-transparent via-white/55 to-transparent"
              aria-hidden="true"
            />

            <div className="w-[calc(900*var(--u))] max-w-full flex flex-col items-center gap-[calc(26*var(--u))]">
              <div className="inline-flex items-center px-[calc(38*var(--u))] py-[calc(12*var(--u))] rounded-full border-[1.5px] border-white/85 bg-black/80 font-geo text-[calc(28*var(--u))] leading-tight whitespace-nowrap font-semibold tracking-[0.16em] uppercase text-white">
                {isSuspense ? "AND THE WINNER IS..." : "ROOM"}
              </div>
              <div className="relative h-[calc(8*var(--u))] w-full rounded-full bg-white/15 overflow-hidden">
                {phase === "rolling" ? (
                  <div className="spin-indeterminate-bar h-full w-2/5 rounded-full bg-gradient-to-r from-transparent via-white to-transparent" />
                ) : (
                  <div
                    className="h-full bg-gradient-to-r from-zinc-500 via-white to-zinc-200 transition-all duration-150"
                    style={{ width: `${snap.rollProgress}%` }}
                  />
                )}
              </div>
            </div>
          </motion.div>
        )}

        {snap.stageState === "winner" && snap.pendingWinner && (
          <div
            ref={winnerCardRef}
            className="w-[calc(1680*var(--u))] max-w-full chrome-stage-card rounded-[calc(36*var(--u))] p-[calc(44*var(--u))] flex flex-col-reverse landscape:flex-row items-center gap-[calc(64*var(--u))]"
          >
            <div className="w-[calc(620*var(--u))] h-[calc(620*var(--u))] portrait:h-[calc(520*var(--u))] shrink-0 rounded-[calc(24*var(--u))] border border-white/20 bg-black/75 p-[calc(40*var(--u))] flex items-center justify-center overflow-hidden">
              <PrizeVisual image={prize.image} name={prize.name} svgKey={prize.svgKey} />
            </div>

            <div className="min-w-0 flex-1 flex flex-col items-center text-center font-geo text-white">
              <p className="px-[calc(44*var(--u))] py-[calc(14*var(--u))] rounded-full bg-white text-slate-950 text-[calc(34*var(--u))] leading-tight font-extrabold tracking-[0.16em] whitespace-nowrap uppercase">
                {snap.winnerConfirmed ? "Official Winning Room" : "Winning Room"}
              </p>
              <h2 className="mt-[calc(30*var(--u))] font-extrabold tabular-nums text-[calc(312*var(--u))] whitespace-nowrap leading-[0.86] drop-shadow-[0_14px_44px_rgba(255,255,255,0.22)]">
                <span className="sr-only">Room </span>
                {snap.pendingWinner.roomNo}
              </h2>
              <div
                className="mt-[calc(40*var(--u))] h-px w-full bg-gradient-to-r from-transparent via-white/50 to-transparent"
                aria-hidden="true"
              />
              <p className="mt-[calc(32*var(--u))] font-extrabold text-[calc(68*var(--u))] leading-[1.08] [overflow-wrap:anywhere] [text-wrap:balance]">
                {prizeTitle}
              </p>
              {prizeBrand && (
                <p className="mt-[calc(14*var(--u))] font-semibold text-[calc(38*var(--u))] leading-tight tracking-[0.2em] uppercase text-white/85">
                  {prizeBrand}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Browsers block sound until the first click; disappears as soon as sound works */}
      {soundBlocked && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex justify-center">
          <span className="px-6 py-3 rounded-full bg-white text-slate-950 font-geo font-bold text-[clamp(0.9rem,1.2vw,2rem)]">
            Klik layar untuk mengaktifkan suara
          </span>
        </div>
      )}
    </main>
  );
}
