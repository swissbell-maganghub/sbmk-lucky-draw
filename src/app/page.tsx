"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import gsap from "gsap";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Clock, Gift, MapPin } from "lucide-react";
import { Spotlight } from "@/components/ui/spotlight";
import { fetchStageSnapshot } from "@/lib/draw-sync";
import { sfx } from "@/lib/sfx";

const HeroSculpture = dynamic(
  () => import("@/components/stage/HeroSculpture").then((m) => m.HeroSculpture),
  { ssr: false, loading: () => <div className="w-full h-full animate-pulse bg-slate-900/40" /> }
);

export default function HomePage() {
  const [hasEntered, setHasEntered] = useState(false);
  const introRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    sfx.preload();
    // Sound on/off follows the operator. Polled rather than streamed so this
    // page is not counted as a live stage screen.
    let active = true;
    const syncMuted = () =>
      void fetchStageSnapshot().then((res) => {
        if (active && typeof res?.snapshot?.muted === "boolean") sfx.setMuted(res.snapshot.muted);
      });
    syncMuted();
    const timer = setInterval(syncMuted, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const handleEnter = () => {
    sfx.unlock();
    sfx.playShowcase();
    sfx.startBgm();
    setHasEntered(true);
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
        y: 22,
        scale: 0.985,
        duration: 0.7,
        stagger: 0.08,
        ease: "expo.out",
        clearProps: "transform",
      });
    }, heroRef);
    return () => ctx.revert();
  }, [hasEntered, prefersReducedMotion]);

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-[#03050a] text-slate-100">
      <AnimatePresence mode="wait">
        {!hasEntered && (
          <motion.section
            ref={introRef}
            key="intro-gate"
            aria-label="Opening Screen BEYOND 2027"
            initial={{ opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -20, scale: 1.02 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-50 h-[100dvh] bg-[#03050a] flex flex-col items-center justify-center px-5 py-6 overflow-hidden"
          >
            <Spotlight className="-top-32 left-1/2 md:-top-24" fill="white" />
            <div className="relative z-10 max-w-2xl xl:max-w-3xl w-full rounded-[30px] border border-slate-300/20 bg-gradient-to-b from-white/[0.05] via-black/80 to-black/95 px-6 py-8 sm:px-10 sm:py-11 text-center space-y-6 shadow-[0_32px_100px_rgba(0,0,0,0.9)]">
              <img
                src="/images/swiss-belhotel-waterfront-white.png"
                alt="Swiss-Belhotel Waterfront Makassar"
                width={835}
                height={241}
                className="intro-stagger h-10 sm:h-14 lg:h-16 w-auto mx-auto"
              />

              <div className="intro-stagger space-y-4">
                <div className="flex items-center justify-center gap-3 text-[11px] sm:text-xs font-geo font-medium tracking-[0.22em] text-slate-300 uppercase">
                  <span className="h-px w-8 sm:w-10 bg-gradient-to-r from-transparent to-slate-400/70" aria-hidden="true" />
                  <span>New Year&apos;s Eve 2027</span>
                  <span className="h-px w-8 sm:w-10 bg-gradient-to-l from-transparent to-slate-400/70" aria-hidden="true" />
                </div>

                <h1 className="sr-only">BEYOND 2027 - The Silver Future New Year&apos;s Eve Party</h1>
                <img
                  src="/images/beyond-2027-chrome.png"
                  alt="BEYOND 2027 - The Silver Future New Year's Eve Party"
                  width={2000}
                  height={485}
                  fetchPriority="high"
                  className="w-full max-w-[440px] lg:max-w-[560px] h-auto mx-auto drop-shadow-[0_14px_36px_rgba(255,255,255,0.2)]"
                />

                <p className="font-geo text-xs sm:text-sm text-slate-200 tracking-[0.08em] uppercase">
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
                  className="silver-cta-btn group min-h-[48px] lg:min-h-[54px] pl-7 pr-3 py-2.5 rounded-full text-slate-950 font-geo font-extrabold text-xs sm:text-sm tracking-[0.22em] uppercase inline-flex items-center gap-4 hover:brightness-105 transition"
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

                <div className="inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 px-5 py-2.5 rounded-2xl border border-slate-400/25 bg-white/[0.03] font-geo text-[11px] sm:text-xs text-slate-200 tracking-[0.08em] uppercase">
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
        <main
          ref={heroRef}
          className="relative h-[100dvh] w-full overflow-hidden bg-[#04060c] flex flex-col justify-between px-6 sm:px-10 pt-5 sm:pt-7 pb-3 sm:pb-4"
        >
          <div className="absolute inset-0 z-0 pointer-events-none">
            <HeroSculpture />
          </div>
          <Spotlight className="-top-32 left-1/2 md:-top-24" fill="white" />

          <header className="relative z-10 flex items-center justify-between gap-4">
            <img
              src="/images/swiss-belhotel-waterfront-darkbg.png"
              alt="Swiss-Belhotel Waterfront Makassar"
              width={834}
              height={132}
              className="h-9 sm:h-11 lg:h-12 w-auto shrink-0"
            />
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden sm:inline-flex items-center gap-x-2 px-4 py-1.5 rounded-full border-[1.5px] border-white/90 bg-black/85 font-geo font-normal text-[10px] sm:text-xs tracking-[0.04em] uppercase text-white">
                <span>31 DECEMBER 2026</span>
                <span className="text-white/70" aria-hidden="true">|</span>
                <strong className="hidden md:inline font-extrabold">MAIN LOBBY AREA</strong>
                <span className="hidden md:inline text-white/70" aria-hidden="true">|</span>
                <span>22.00 WITA</span>
              </div>
            </div>
          </header>

          <div className="relative z-10 flex-1 flex items-center justify-center py-4">
            <div className="max-w-3xl xl:max-w-4xl w-full mx-auto text-center flex flex-col items-center gap-4 sm:gap-5">
              <div className="hero-stagger">
                <img
                  src="/images/swiss-belhotel-waterfront-white.png"
                  alt="Swiss-Belhotel Waterfront Makassar"
                  width={835}
                  height={241}
                  className="h-10 sm:h-12 lg:h-14 w-auto mx-auto"
                />
              </div>

              <div className="hero-stagger space-y-3 w-full flex flex-col items-center">
                <h1 className="sr-only">
                  BEYOND 2027 - The Silver Future New Year&apos;s Eve Party
                </h1>
                <img
                  src="/images/beyond-2027-chrome.png"
                  alt="BEYOND 2027 - The Silver Future New Year's Eve Party"
                  width={2000}
                  height={485}
                  fetchPriority="high"
                  className="w-full max-w-[460px] sm:max-w-[560px] lg:max-w-[660px] xl:max-w-[740px] h-auto mx-auto drop-shadow-[0_14px_36px_rgba(255,255,255,0.2)]"
                />
                <div className="inline-flex flex-wrap items-center justify-center gap-x-2 px-4 lg:px-6 py-2 rounded-full border-[1.5px] border-white bg-black/85 font-geo font-normal text-[10px] sm:text-xs lg:text-sm text-white tracking-[0.04em] uppercase">
                  <span>31 DECEMBER 2026</span>
                  <span className="text-white/80" aria-hidden="true">|</span>
                  <strong className="font-extrabold">MAIN LOBBY AREA</strong>
                  <span className="text-white/80" aria-hidden="true">|</span>
                  <span>START 22.00 ONWARDS</span>
                </div>
              </div>

              <div className="hero-stagger pt-1 text-center space-y-1.5">
                <div className="font-geo font-medium text-[10px] sm:text-xs lg:text-sm tracking-[0.08em] text-white uppercase">
                  EXCLUSIVE PERFORMANCE
                </div>
                <img
                  src="/images/celyna-grace-chrome.png"
                  alt="Celyna Grace"
                  width={2000}
                  height={644}
                  className="h-12 sm:h-16 lg:h-20 xl:h-[5.5rem] w-auto mx-auto drop-shadow-[0_8px_24px_rgba(255,255,255,0.2)]"
                />
                <div className="font-geo font-medium text-[10px] sm:text-xs lg:text-sm tracking-[0.08em] text-white uppercase">
                  THE WINNER OF INDONESIAN IDOL 2026
                </div>
              </div>

              <motion.div
                className="hero-stagger pt-2"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.04, y: -2 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                transition={{ type: "spring", stiffness: 420, damping: 24 }}
              >
                <Link
                  href="/stage"
                  className="silver-cta-btn dag-btn-beat group min-h-[52px] lg:min-h-[58px] pl-7 pr-3 py-2.5 rounded-full text-slate-950 font-geo font-extrabold text-xs sm:text-sm tracking-[0.22em] uppercase inline-flex items-center gap-4 hover:brightness-105 transition"
                >
                  <span className="silver-cta-sheen" aria-hidden="true" />
                  <Gift className="relative z-10 w-4 h-4 text-slate-900" aria-hidden="true" />
                  <span className="relative z-10">OPEN LIVE STAGE</span>
                  <span
                    className="relative z-10 w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-slate-950 text-white flex items-center justify-center transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </Link>
              </motion.div>
            </div>
          </div>

          <footer className="relative z-10 pt-2 flex items-center justify-between gap-4 text-xs sm:text-sm text-white/85 font-geo font-medium italic tracking-[0.08em]">
            <span>BEYOND 2027 • THE SILVER FUTURE • SWISS-BELHOTEL WATERFRONT MAKASSAR</span>
          </footer>
        </main>
      )}
    </div>
  );
}
