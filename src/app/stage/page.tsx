"use client";
import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import confetti from "canvas-confetti";
import gsap from "gsap";
import { motion, useReducedMotion } from "framer-motion";
import { DoorOpen, Gift, Maximize2, Volume2, VolumeX } from "lucide-react";
import { INITIAL_PRIZES, SAMPLE_ROOMS } from "@/lib/data";
import { loadStageSnapshot, subscribeStageState, type SyncedDrawState } from "@/lib/draw-sync";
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
        className="w-full h-full object-contain rounded-xl"
      />
    );
  }
  return <PrizeVectorArt kind={svgKey || "voucher"} />;
}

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
  const [clock, setClock] = useState("--:--:-- WITA");
  const [bloomKey, setBloomKey] = useState(0);
  const [muted, setMuted] = useState(false);
  const winnerCardRef = useRef<HTMLDivElement>(null);
  const roomPoolRef = useRef<string[]>([]);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const saved = loadStageSnapshot();
    if (saved) setSnap(saved);

    sfx.preload();
    sfx.unlock();

    const unsub = subscribeStageState((next) => {
      if (Array.isArray(next.roomPool) && next.roomPool.length > 0) {
        roomPoolRef.current = next.roomPool;
      }
      setSnap(next);
      if (next.lastAction === "AUDIO" && typeof next.muted === "boolean") {
        sfx.setMuted(next.muted);
        setMuted(next.muted);
      }
      if (next.stageState !== "rolling" || next.drawPhase === "suspense" || next.drawPhase === "winner") {
        sfx.stopTensionLoop(0);
      }
      switch (next.lastAction) {
        case "AUDIO":
          break;
        case "SHOWCASE":
          sfx.stopTensionLoop(0);
          sfx.playShowcaseImpact();
          break;
        case "COUNTDOWN":
          sfx.stopTensionLoop(0);
          sfx.playCountdownHit(next.countdownValue ?? 3);
          break;
        case "ROLL_START":
          sfx.startTensionLoop();
          break;
        case "DECEL_START":
          sfx.playSuspenseBeat();
          break;
        case "TICK":
          break;
        case "LOCK_CHAR":
          sfx.playLockImpact(Math.max(0, next.lockedCount - 1));
          break;
        case "SUSPENSE":
          sfx.playSuspenseBeat();
          break;
        case "WINNER":
          sfx.stopTensionLoop(0);
          sfx.playWinnerFanfare();
          setBloomKey((k) => k + 1);
          fireGrandSilverConfetti();
          break;
        case "CONFIRM":
        case "CONFETTI":
          sfx.stopTensionLoop(0);
          sfx.playConfirm();
          fireGrandSilverConfetti();
          break;
        case "RESET":
          sfx.resetToStandby();
          break;
        default:
          break;
      }
    });

    const unlockAudio = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("[data-audio-toggle]")) return;
      sfx.unlock();
    };
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);

    const tickClock = () => {
      setClock(new Date().toLocaleTimeString("en-GB", { hour12: false }) + " WITA");
    };
    tickClock();
    const timer = setInterval(tickClock, 1000);
    return () => {
      unsub();
      clearInterval(timer);
      sfx.stopTensionLoop(0);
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
  const warpSpeed = isCountdown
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
  const sessionTitle = `DOORPRIZE SESSION ${prize.session ?? 1}`;

  return (
    <main className="relative min-h-screen w-full bg-[#030305] text-white overflow-hidden flex flex-col justify-between p-6 sm:p-10">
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

      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src="/images/swiss-belhotel-waterfront-darkbg.png"
            alt="Swiss-Belhotel Waterfront Makassar"
            width={834}
            height={132}
            className="h-7 sm:h-8 w-auto"
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="px-4 py-1.5 rounded-full text-xs font-geo font-bold tracking-[0.2em] uppercase border border-white/55 bg-black/55 text-white">
            {snap.stageState === "rolling"
              ? isCountdown
                ? "GET READY"
                : isSuspense
                ? "FINAL REVEAL"
                : "LUCKY DRAW"
              : snap.stageState === "winner"
              ? "WINNER"
              : snap.stageState === "showcase"
              ? "PRIZE SHOWCASE"
              : "OFFICIAL LUCKY DRAW"}
          </span>
          <button
            type="button"
            data-audio-toggle="true"
            onClick={() => {
              const next = !muted;
              sfx.setMuted(next);
              setMuted(next);
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/5 hover:bg-white/15 border border-white/30 text-zinc-200 opacity-70 hover:opacity-100 transition"
            title={muted ? "Unmute Audio" : "Mute Audio"}
            aria-label={muted ? "Unmute audio" : "Mute audio"}
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-300" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={toggleFs}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/5 hover:bg-white/15 border border-white/30 text-zinc-200 opacity-70 hover:opacity-100 transition"
            title="Fullscreen LED"
            aria-label="Toggle fullscreen"
          >
            <Maximize2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="relative z-10 flex-1 flex items-center justify-center py-8">
        {snap.stageState === "standby" && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center max-w-4xl mx-auto space-y-5"
          >
            <h1 className="sr-only">BEYOND 2027 - The Silver Future New Year&apos;s Eve Party</h1>
            <img
              src="/images/beyond-2027-chrome.png"
              alt="BEYOND 2027 - The Silver Future New Year's Eve Party"
              width={2000}
              height={485}
              fetchPriority="high"
              className="w-full max-w-[760px] h-auto mx-auto drop-shadow-[0_14px_38px_rgba(255,255,255,0.2)]"
            />
            <div className="inline-flex flex-wrap items-center justify-center gap-x-2.5 px-6 py-2 rounded-full border border-white/80 bg-black/60 font-geo text-xs sm:text-sm text-white tracking-[0.06em]">
              <span>31 DECEMBER 2026</span>
              <span className="text-white/50">|</span>
              <strong className="font-extrabold">MAIN LOBBY AREA</strong>
              <span className="text-white/50">|</span>
              <span>22.00 ONWARDS</span>
            </div>
            <div className="space-y-1">
              <div className="font-geo text-xs tracking-[0.26em] text-zinc-300 uppercase">
                EXCLUSIVE PERFORMANCE
              </div>
              <img
                src="/images/celyna-grace-chrome.png"
                alt="Celyna Grace"
                width={2000}
                height={644}
                className="h-14 sm:h-20 w-auto mx-auto drop-shadow-[0_8px_24px_rgba(255,255,255,0.22)]"
              />
              <div className="font-geo text-xs font-bold tracking-[0.2em] text-zinc-100 uppercase">
                THE WINNER OF INDONESIAN IDOL 2026
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 pt-2 text-sm text-zinc-200">
              <div className="px-5 py-2.5 rounded-full bg-black/60 border border-white/35 flex items-center gap-2">
                <DoorOpen className="w-4 h-4" aria-hidden="true" />
                <span>
                  <strong className="text-white">{snap.eligibleCount}</strong> Rooms
                </span>
              </div>
              <div className="px-5 py-2.5 rounded-full bg-black/60 border border-white/35 flex items-center gap-2">
                <Gift className="w-4 h-4" aria-hidden="true" />
                <span>
                  <strong className="text-white">{snap.totalRemainingPrizes}</strong> Prizes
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
            className="w-full max-w-5xl chrome-stage-card rounded-3xl p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-center"
          >
            <div className="md:col-span-7 rounded-2xl border border-white/20 bg-black/75 aspect-[16/10] flex items-center justify-center p-6 overflow-hidden">
              <PrizeVisual image={prize.image} name={prize.name} svgKey={prize.svgKey} />
            </div>
            <div className="md:col-span-5 space-y-4 text-center md:text-left">
              <h2 className="font-anton text-4xl sm:text-6xl text-white tracking-[0.02em] leading-[1.02]">
                {prize.name}
              </h2>
              <div className="inline-flex px-4 py-1.5 rounded-full border border-white/60 font-geo text-xs font-bold tracking-[0.18em] text-zinc-200 uppercase">
                Remaining {prize.remaining} / {prize.quota}
              </div>
            </div>
          </motion.div>
        )}

        {/* Poster-Matched Editorial Countdown: Pure White Anton + Silver Shockwave */}
        {snap.stageState === "rolling" && isCountdown && (
          <div className="relative flex flex-col items-center justify-center text-center gap-7 w-full max-w-4xl">
            <div className="inline-flex items-center px-7 py-2 rounded-full border border-white/80 bg-black/60 font-oswald text-lg sm:text-2xl font-bold tracking-[0.16em] uppercase text-white">
              {sessionTitle}
            </div>

            <div className="relative w-56 h-56 sm:w-72 sm:h-72 flex items-center justify-center">
              <motion.div
                key={snap.countdownValue}
                initial={prefersReducedMotion ? { opacity: 0 } : { scale: 1.65, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.26, ease: [0.16, 1, 0.3, 1] }}
                className="font-anton text-[10rem] sm:text-[14rem] text-white leading-none select-none drop-shadow-[0_12px_48px_rgba(255,255,255,0.28)]"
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

            <div className="inline-flex items-center gap-3 font-oswald text-xs sm:text-sm font-bold tracking-[0.28em] uppercase text-zinc-200">
              <span>THE SILVER FUTURE</span>
              <span className="h-px w-10 bg-white/70" aria-hidden="true" />
              <span>LUCKY DRAW</span>
            </div>
          </div>
        )}

        {/* Poster-Matched Editorial Rolling Stage: No bulky box, pure white Anton digits on liquid-silver tiles */}
        {snap.stageState === "rolling" && !isCountdown && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: isSuspense ? 1.04 : 1, y: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 24 }}
            className="w-full max-w-5xl text-center flex flex-col items-center gap-7 sm:gap-9"
          >
            <div className="inline-flex items-center px-7 py-2 rounded-full border border-white/80 bg-black/60 font-oswald text-lg sm:text-2xl font-bold tracking-[0.16em] uppercase text-white">
              {sessionTitle}
            </div>

            <div
              className="h-px w-full max-w-3xl bg-gradient-to-r from-transparent via-white/55 to-transparent"
              aria-hidden="true"
            />

            <div className="space-y-6 w-full flex flex-col items-center">
              <div className="font-oswald text-xs sm:text-sm font-bold tracking-[0.34em] text-zinc-200 uppercase">
                {isSuspense
                  ? "ROOM NUMBER LOCKED"
                  : snap.isDecelerating
                  ? "LOCKING ROOM NUMBER"
                  : "BEYOND 2027 LUCKY DRAW"}
              </div>

              <div className="flex items-center justify-center gap-3 sm:gap-5 flex-wrap">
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
                      } w-[4.5rem] h-[6.5rem] sm:w-28 sm:h-40 rounded-2xl flex items-center justify-center font-anton text-6xl sm:text-8xl tracking-[0.02em] select-none`}
                    >
                      {ch}
                    </motion.div>
                  );
                })}
              </div>
            </div>

            <div
              className="h-px w-full max-w-3xl bg-gradient-to-r from-transparent via-white/55 to-transparent"
              aria-hidden="true"
            />

            <div className="w-full max-w-xl space-y-3">
              <div className="inline-flex items-center gap-3 px-6 py-1.5 rounded-full border border-white/65 bg-black/55 font-geo text-xs font-bold tracking-[0.26em] uppercase text-white">
                {isSuspense ? "AND THE WINNER IS..." : "ROOM"}
              </div>
              <div className="relative h-1 w-full rounded-full bg-white/15 overflow-hidden">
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
            className="w-full max-w-5xl px-4 sm:px-8 text-center flex flex-col items-center gap-6"
          >
            <div className="space-y-3">
              <p className="inline-flex px-5 py-1.5 rounded-full border border-white/75 bg-black/60 font-geo text-xs font-bold tracking-[0.28em] text-white uppercase">
                {snap.winnerConfirmed ? "Official Winner" : "Winning Room"}
              </p>
              <h2 className="font-anton text-7xl sm:text-9xl lg:text-[8rem] text-white leading-[0.94] tracking-[0.03em] drop-shadow-[0_14px_44px_rgba(255,255,255,0.22)]">
                ROOM {snap.pendingWinner.roomNo}
              </h2>
            </div>

            <div
              className="h-px w-full max-w-3xl bg-gradient-to-r from-transparent via-white/50 to-transparent my-1"
              aria-hidden="true"
            />

            <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-6 text-center md:text-left">
                <p className="font-anton text-4xl sm:text-6xl text-white tracking-[0.02em] leading-[1.04]">
                  {prize.name}
                </p>
              </div>
              <div className="md:col-span-6 h-52 sm:h-64 flex items-center justify-center">
                <PrizeVisual image={prize.image} name={prize.name} svgKey={prize.svgKey} />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="relative z-10 flex items-center justify-between text-xs text-zinc-400 font-geo">
        <span>BEYOND 2027 • THE SILVER FUTURE • SWISS-BELHOTEL WATERFRONT MAKASSAR</span>
        <span className="font-mono text-zinc-200">{clock}</span>
      </div>
    </main>
  );
}
