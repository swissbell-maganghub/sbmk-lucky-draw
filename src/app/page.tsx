"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronsDown, Clock, Gift, MapPin, Volume2, VolumeX } from "lucide-react";
import { Spotlight } from "@/components/ui/spotlight";
import { ContainerScroll } from "@/components/ui/container-scroll-animation";
import { SAMPLE_ROOMS } from "@/lib/data";
import { sfx } from "@/lib/sfx";

const TEASER_ROOMS = SAMPLE_ROOMS.filter((r) => r.status === "ELIGIBLE")
  .slice(0, 24)
  .map((r) => r.roomNo.padStart(4, "0"));

const BEAT_SLOGANS = [
  "LUCKY DRAW",
  "ROOM DRAW",
  "PICK YOUR ROOM",
];

const HeroSculpture = dynamic(
  () => import("@/components/stage/HeroSculpture").then((m) => m.HeroSculpture),
  { ssr: false, loading: () => <div className="w-full h-full animate-pulse bg-slate-900/40" /> }
);

export default function HomePage() {
  const [hasEntered, setHasEntered] = useState(false);
  const [muted, setMuted] = useState(false);
  const [dagBeat, setDagBeat] = useState(0);
  const [teaserIdx, setTeaserIdx] = useState(0);
  const [flashKey, setFlashKey] = useState(0);
  const introRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const luckyDrawRef = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    gsap.registerPlugin(ScrollToPlugin, ScrollTrigger);
    sfx.preload();
  }, []);

  // Alternating rhythmic "dag - dag - dag" kinetic beat cycle on the Lucky Draw card
  useEffect(() => {
    if (!hasEntered || prefersReducedMotion || TEASER_ROOMS.length === 0) return;
    const interval = setInterval(() => {
      setDagBeat((prev) => {
        const next = (prev + 1) % 3;
        if (next === 0) setFlashKey((k) => k + 1);
        return next;
      });
      setTeaserIdx((prev) => (prev + 1) % TEASER_ROOMS.length);
    }, 850);
    return () => clearInterval(interval);
  }, [hasEntered, prefersReducedMotion]);

  const handleEnter = () => {
    sfx.unlock();
    sfx.playShowcaseImpact();
    sfx.startBgm(0.28);
    setHasEntered(true);
  };

  const toggleSound = () => {
    const next = !muted;
    sfx.setMuted(next);
    setMuted(next);
  };

  useEffect(() => {
    if (hasEntered || !introRef.current || prefersReducedMotion) return;
    const ctx = gsap.context(() => {
      gsap.from(".intro-stagger", {
        opacity: 0,
        y: 20,
        scale: 0.98,
        duration: 0.7,
        stagger: 0.09,
        ease: "power3.out",
        clearProps: "transform",
      });
    }, introRef);
    return () => ctx.revert();
  }, [hasEntered, prefersReducedMotion]);

  useEffect(() => {
    if (!hasEntered || !heroRef.current || prefersReducedMotion) return;
    const ctx = gsap.context(() => {
      gsap.from(".hero-stagger", {
        opacity: 0,
        y: 24,
        scale: 0.985,
        duration: 0.75,
        stagger: 0.08,
        ease: "expo.out",
        clearProps: "transform",
      });

      if (luckyDrawRef.current) {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: luckyDrawRef.current,
            start: "top 75%",
            once: true,
          },
        });
        tl.from(".dag-top", { opacity: 0, y: -22, duration: 0.42, ease: "power4.out", clearProps: "transform" })
          .from(".dag-left", { opacity: 0, x: -70, skewX: -6, duration: 0.36, ease: "back.out(1.7)", clearProps: "transform" }, "-=0.14")
          .from(".dag-right", { opacity: 0, x: 70, skewX: 6, duration: 0.36, ease: "back.out(1.7)", clearProps: "transform" }, "-=0.14")
          .from(".dag-center", { opacity: 0, scale: 1.28, y: 26, duration: 0.4, ease: "back.out(2)", clearProps: "transform" }, "-=0.1")
          .from(".dag-reels > div", { opacity: 0, y: 34, rotationX: -45, duration: 0.34, stagger: 0.08, ease: "back.out(1.9)", clearProps: "transform" }, "-=0.14")
          .from(".dag-cta", { opacity: 0, scale: 0.78, y: 22, duration: 0.42, ease: "elastic.out(1, 0.55)", clearProps: "transform" }, "-=0.06");
      }
    }, heroRef);
    return () => ctx.revert();
  }, [hasEntered, prefersReducedMotion]);

  const scrollToLuckyDraw = () => {
    gsap.killTweensOf(window);
    gsap.to(window, {
      duration: prefersReducedMotion ? 0 : 0.85,
      scrollTo: { y: "#lucky-draw", offsetY: 72, autoKill: true },
      ease: "power2.inOut",
    });
  };

  return (
    <div className="min-h-screen bg-[#03050a] text-slate-100">
      <AnimatePresence mode="wait">
        {!hasEntered && (
          <motion.section
            ref={introRef}
            key="intro-gate"
            aria-label="Opening Screen BEYOND 2027"
            initial={{ opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -24, scale: 1.03 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-50 min-h-[100dvh] bg-[#03050a] flex flex-col items-center justify-center px-6 py-10 overflow-hidden"
          >
            <Spotlight className="-top-32 left-1/2 md:-top-24" fill="white" />
            <div className="relative z-10 max-w-2xl w-full rounded-[32px] border border-slate-300/20 bg-gradient-to-b from-white/[0.05] via-black/80 to-black/95 px-6 py-10 sm:px-12 sm:py-14 text-center space-y-7 shadow-[0_32px_100px_rgba(0,0,0,0.9)]">
              <img
                src="/images/swiss-belhotel-waterfront-white.png"
                alt="Swiss-Belhotel Waterfront Makassar"
                width={835}
                height={241}
                className="intro-stagger h-12 sm:h-14 w-auto mx-auto"
              />

              <div className="intro-stagger space-y-4">
                <div className="flex items-center justify-center gap-3 text-[11px] font-geo font-semibold tracking-[0.3em] text-slate-300 uppercase">
                  <span className="h-px w-8 bg-gradient-to-r from-transparent to-slate-400/70" aria-hidden="true" />
                  <span>New Year&apos;s Eve 2027</span>
                  <span className="h-px w-8 bg-gradient-to-l from-transparent to-slate-400/70" aria-hidden="true" />
                </div>

                <h1 className="sr-only">BEYOND 2027 - The Silver Future New Year&apos;s Eve Party</h1>
                <img
                  src="/images/beyond-2027-chrome.png"
                  alt="BEYOND 2027 - The Silver Future New Year's Eve Party"
                  width={2000}
                  height={485}
                  fetchPriority="high"
                  className="w-full max-w-[500px] h-auto mx-auto drop-shadow-[0_14px_36px_rgba(255,255,255,0.2)]"
                />

                <p className="font-geo text-xs text-slate-300 tracking-[0.16em] uppercase">
                  Featuring <strong className="text-white font-bold">Celyna Grace</strong> • Indonesian Idol 2026
                </p>
              </div>

              <div className="intro-stagger pt-1 flex flex-col items-center gap-5">
                <motion.button
                  type="button"
                  onClick={handleEnter}
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.03, y: -2 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 420, damping: 24 }}
                  className="silver-cta-btn group min-h-[52px] pl-7 pr-3 py-2.5 rounded-full text-slate-950 font-geo font-extrabold text-xs sm:text-sm tracking-[0.24em] uppercase inline-flex items-center gap-4 hover:brightness-105 transition"
                >
                  <span className="silver-cta-sheen" aria-hidden="true" />
                  <span className="relative z-10">READY TO BEGIN</span>
                  <span
                    className="relative z-10 w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </motion.button>

                <div className="inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-5 py-2.5 rounded-2xl border border-slate-400/25 bg-white/[0.03] font-geo text-[11px] sm:text-xs text-slate-200 tracking-[0.12em] uppercase">
                  <span className="inline-flex items-center gap-1.5 font-bold text-white">
                    <MapPin className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
                    Main Lobby Area
                  </span>
                  <span className="hidden sm:inline text-slate-500" aria-hidden="true">|</span>
                  <span className="inline-flex items-center gap-1.5 text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
                    31 Dec 2026 • Start 22.00 Onwards
                  </span>
                </div>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {hasEntered && (
        <>
          <header className="sticky top-0 z-40 bg-[#03050a]/90 backdrop-blur-xl">
            <div className="max-w-[92rem] mx-auto px-4 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src="/images/swiss-belhotel-waterfront-darkbg.png"
                  alt="Swiss-Belhotel Waterfront Makassar"
                  width={834}
                  height={132}
                  className="h-7 sm:h-9 w-auto shrink-0"
                />
                <span className="hidden md:inline-block h-6 w-px bg-slate-700/80" aria-hidden="true" />
                <div className="hidden md:block min-w-0">
                  <div className="flex items-baseline gap-2 truncate">
                    <span className="font-anton text-base lg:text-lg tracking-[0.04em] text-white leading-none">
                      BEYOND 2027
                    </span>
                    <span className="font-oswald text-xs lg:text-sm font-bold tracking-[0.14em] uppercase text-slate-200">
                      • THE SILVER FUTURE
                    </span>
                  </div>
                  <div className="font-geo text-[10px] font-semibold tracking-[0.2em] text-slate-300 uppercase truncate">
                    New Year&apos;s Eve Celebration
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex items-center gap-x-2 px-3.5 sm:px-4 py-1.5 rounded-full border border-white/75 bg-black/50 font-geo text-[10px] sm:text-[11px] tracking-[0.06em] uppercase text-white">
                  <span className="hidden sm:inline">31 December 2026</span>
                  <span className="hidden sm:inline text-white/45" aria-hidden="true">|</span>
                  <strong className="hidden lg:inline font-extrabold">Main Lobby Area</strong>
                  <span className="hidden lg:inline text-white/45" aria-hidden="true">|</span>
                  <span>22.00 WITA</span>
                </div>
                <button
                  type="button"
                  data-audio-toggle="true"
                  onClick={toggleSound}
                  aria-label={muted ? "Unmute music" : "Mute music"}
                  title={muted ? "Unmute Music" : "Mute Music"}
                  className="min-h-[44px] min-w-[44px] rounded-full border border-white/40 bg-white/5 hover:bg-white/15 flex items-center justify-center text-white transition"
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4 text-rose-300" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            <div
              className="h-px w-full bg-gradient-to-r from-transparent via-slate-300/35 to-transparent"
              aria-hidden="true"
            />
          </header>

          <main>
            <section
              ref={heroRef}
              className="px-3 sm:px-6 lg:px-8 pt-3 sm:pt-5 pb-8 sm:pb-12"
            >
              <div className="max-w-[92rem] w-full mx-auto min-h-[calc(100dvh-6rem)] rounded-[32px] bg-[#04060c] border border-slate-500/35 relative overflow-hidden shadow-[0_36px_110px_rgba(0,0,0,0.9)] flex items-center justify-center px-5 py-10 sm:px-10 sm:py-12">
                <div className="absolute inset-0 z-0 pointer-events-none">
                  <HeroSculpture />
                </div>
                <Spotlight className="-top-32 left-1/2 md:-top-24" fill="white" />

                <div className="relative z-10 max-w-3xl w-full mx-auto text-center flex flex-col items-center gap-4 sm:gap-5">
                  <div className="hero-stagger">
                    <img
                      src="/images/swiss-belhotel-waterfront-white.png"
                      alt="Swiss-Belhotel Waterfront Makassar"
                      width={835}
                      height={241}
                      className="h-11 sm:h-14 w-auto mx-auto"
                    />
                  </div>

                  <div className="hero-stagger space-y-3.5 w-full flex flex-col items-center">
                    <h1 className="sr-only">
                      BEYOND 2027 - The Silver Future New Year&apos;s Eve Party
                    </h1>
                    <img
                      src="/images/beyond-2027-chrome.png"
                      alt="BEYOND 2027 - The Silver Future New Year's Eve Party"
                      width={2000}
                      height={485}
                      fetchPriority="high"
                      className="w-full max-w-[540px] sm:max-w-[620px] h-auto mx-auto drop-shadow-[0_14px_34px_rgba(255,255,255,0.2)]"
                    />
                    <div className="inline-flex flex-wrap items-center justify-center gap-x-2.5 px-5 py-2 rounded-full border border-white/80 bg-black/70 font-geo text-[11px] sm:text-xs text-white tracking-[0.07em]">
                      <span>31 DECEMBER 2026</span>
                      <span className="text-white/50">|</span>
                      <strong className="font-extrabold">MAIN LOBBY AREA</strong>
                      <span className="text-white/50">|</span>
                      <span>START 22.00 ONWARDS</span>
                    </div>
                  </div>

                  <div className="hero-stagger pt-1 text-center space-y-1.5">
                    <div className="font-geo text-[11px] sm:text-xs tracking-[0.26em] text-slate-200 uppercase">
                      EXCLUSIVE PERFORMANCE
                    </div>
                    <img
                      src="/images/celyna-grace-chrome.png"
                      alt="Celyna Grace"
                      width={2000}
                      height={644}
                      className="h-12 sm:h-16 w-auto mx-auto drop-shadow-[0_10px_26px_rgba(255,255,255,0.2)]"
                    />
                    <div className="font-geo text-[11px] sm:text-xs font-bold tracking-[0.2em] text-slate-100 uppercase">
                      THE WINNER OF INDONESIAN IDOL 2026
                    </div>
                  </div>

                  <div className="hero-stagger pt-2">
                    <motion.button
                      type="button"
                      onClick={scrollToLuckyDraw}
                      whileHover={prefersReducedMotion ? undefined : { scale: 1.03, y: -2 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                      transition={{ type: "spring", stiffness: 420, damping: 24 }}
                      className="silver-cta-btn group min-h-[50px] pl-6 pr-3 py-2.5 rounded-full text-slate-950 font-geo font-extrabold text-xs sm:text-sm tracking-[0.2em] uppercase inline-flex items-center gap-3.5 hover:brightness-105 transition"
                    >
                      <span className="silver-cta-sheen" aria-hidden="true" />
                      <Gift className="relative z-10 w-4 h-4 text-slate-900" aria-hidden="true" />
                      <span className="relative z-10">SCROLL DOWN TO LUCKY DRAW</span>
                      <span
                        className="relative z-10 w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center transition-transform duration-200 group-hover:translate-y-0.5"
                        aria-hidden="true"
                      >
                        <ChevronsDown className="w-4 h-4" />
                      </span>
                    </motion.button>
                  </div>
                </div>
              </div>
            </section>

            <section ref={luckyDrawRef} id="lucky-draw" className="overflow-hidden">
              <ContainerScroll
                titleComponent={
                  <div className="dag-top mb-5 space-y-1.5">
                    <p className="font-geo text-xs font-bold tracking-[0.26em] text-slate-300 uppercase">
                      31 December 2026 • Main Lobby Area • 22.00 Onwards
                    </p>
                    <h2 className="font-anton silver-chrome-text text-4xl sm:text-6xl md:text-7xl tracking-[0.04em]">
                      THE SILVER FUTURE
                    </h2>
                  </div>
                }
              >
                <div className="relative h-full min-h-[29rem] w-full rounded-[14px] bg-gradient-to-b from-[#0b101d] via-[#04060c] to-[#0b101c] border border-white/20 p-5 sm:p-10 flex flex-col justify-between text-center overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]">
                  <div
                    className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[260px] rounded-full bg-white/[0.08] blur-3xl"
                    aria-hidden="true"
                  />
                  {flashKey > 0 && !prefersReducedMotion && (
                    <div key={flashKey} className="dag-flash-bar opacity-40" aria-hidden="true" />
                  )}

                  <div className="dag-top relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/15">
                    <img
                      src="/images/swiss-belhotel-waterfront-darkbg.png"
                      alt="Swiss-Belhotel Waterfront Makassar"
                      width={834}
                      height={132}
                      className="h-6 sm:h-8 w-auto"
                    />
                    <div className="text-right leading-none">
                      <span className="font-script text-2xl sm:text-3xl text-white block">
                        Celyna Grace
                      </span>
                      <span className="font-geo text-[10px] font-semibold tracking-[0.2em] uppercase text-slate-300">
                        Indonesian Idol 2026
                      </span>
                    </div>
                  </div>

                  <div className="relative z-10 my-auto py-7 flex flex-col items-center gap-6">
                    <div className="w-full flex flex-col items-center gap-2.5">
                      <h3 className="flex flex-wrap items-center justify-center gap-x-4 sm:gap-x-6 gap-y-1 leading-none">
                        <motion.span
                          animate={
                            prefersReducedMotion
                              ? undefined
                              : dagBeat === 0
                              ? { scale: 1.07, y: -4 }
                              : { scale: 1, y: 0 }
                          }
                          transition={{ type: "spring", stiffness: 520, damping: 16 }}
                          className="dag-left font-anton silver-chrome-text text-5xl sm:text-7xl md:text-8xl tracking-[0.06em]"
                        >
                          BEYOND
                        </motion.span>
                        {" "}
                        <motion.span
                          animate={
                            prefersReducedMotion
                              ? undefined
                              : dagBeat === 1
                              ? { scale: 1.07, y: -4 }
                              : { scale: 1, y: 0 }
                          }
                          transition={{ type: "spring", stiffness: 520, damping: 16 }}
                          className="dag-right font-anton silver-chrome-text text-5xl sm:text-7xl md:text-8xl tracking-[0.06em]"
                        >
                          2027
                        </motion.span>
                      </h3>

                      <div className="dag-center relative h-9 sm:h-11 w-full max-w-md overflow-hidden">
                        <AnimatePresence mode="wait">
                          <motion.p
                            key={dagBeat}
                            initial={prefersReducedMotion ? false : { y: 24, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={prefersReducedMotion ? undefined : { y: -24, opacity: 0 }}
                            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute inset-0 flex items-center justify-center font-oswald text-xl sm:text-2xl font-bold tracking-[0.34em] uppercase text-sky-200"
                          >
                            {BEAT_SLOGANS[dagBeat]}
                          </motion.p>
                        </AnimatePresence>
                      </div>
                    </div>

                    {/* Fixed absolute-layered 4-digit room reel cells (no side-by-side overlap) */}
                    <div
                      className="dag-reels flex items-center justify-center gap-2.5 sm:gap-3.5"
                      aria-hidden="true"
                    >
                      {(TEASER_ROOMS[teaserIdx] || "1020").split("").map((digit, idx) => (
                        <div
                          key={idx}
                          className="relative w-14 h-[4.25rem] sm:w-[4.75rem] sm:h-24 rounded-2xl bg-gradient-to-b from-slate-800/90 via-slate-950 to-slate-900 border border-slate-400/40 shadow-[0_14px_30px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.22)] overflow-hidden"
                        >
                          <div
                            className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/15"
                            aria-hidden="true"
                          />
                          <AnimatePresence initial={false}>
                            <motion.span
                              key={`${idx}-${teaserIdx}-${digit}`}
                              initial={prefersReducedMotion ? false : { y: idx % 2 === 0 ? "-100%" : "100%", opacity: 0 }}
                              animate={{ y: "0%", opacity: 1 }}
                              exit={prefersReducedMotion ? undefined : { y: idx % 2 === 0 ? "100%" : "-100%", opacity: 0 }}
                              transition={{
                                duration: 0.28,
                                delay: idx * 0.055,
                                ease: [0.16, 1, 0.3, 1],
                              }}
                              className="absolute inset-0 flex items-center justify-center font-tech text-3xl sm:text-5xl font-bold text-white"
                            >
                              {digit}
                            </motion.span>
                          </AnimatePresence>
                        </div>
                      ))}
                    </div>

                    <motion.div
                      className="dag-cta pt-1"
                      whileHover={prefersReducedMotion ? undefined : { scale: 1.05, y: -2 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                      transition={{ type: "spring", stiffness: 460, damping: 20 }}
                    >
                      <Link
                        href="/stage"
                        className="silver-cta-btn dag-btn-beat group min-h-[60px] pl-8 pr-3.5 py-3.5 rounded-full text-slate-950 font-geo font-extrabold text-xs sm:text-sm tracking-[0.24em] uppercase inline-flex items-center gap-4 transition"
                      >
                        <span className="silver-cta-sheen" aria-hidden="true" />
                        <Gift className="relative z-10 w-4 h-4 text-slate-900" aria-hidden="true" />
                        <span className="relative z-10">LET&apos;S LUCKY DRAW</span>
                        <span
                          className="relative z-10 w-9 h-9 rounded-full bg-slate-950 text-white flex items-center justify-center transition-transform duration-200 group-hover:translate-x-1"
                          aria-hidden="true"
                        >
                          <ArrowRight className="w-4 h-4" />
                        </span>
                      </Link>
                    </motion.div>
                  </div>
                </div>
              </ContainerScroll>
            </section>
          </main>
        </>
      )}
    </div>
  );
}
