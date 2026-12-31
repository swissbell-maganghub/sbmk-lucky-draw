"use client";
import React, { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { sfx } from "@/lib/sfx";

const PHRASES = ["WELCOME TO", "SWISS-BELHOTEL", "WATERFRONT"];
const SEEN_KEY = "beyond-2027-intro-seen";
const CHROME =
  "inline-block whitespace-pre bg-gradient-to-b from-white via-slate-200 to-slate-500 bg-clip-text text-transparent";

// Every phrase fills the screen width, whatever its length
const fit = (text: string) => ({ fontSize: `min(${122 / text.length}vw, 34vh)` });

/** Kinetic title sequence that plays when the stage first opens. Plays once per tab, so a
 *  refresh goes straight to the stage. Click or press any key to skip.
 *  If the browser blocks sound, it waits for one click so the titles never play silent. */
export function OpeningTitles({ onReveal }: { onReveal: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;
  const [done, setDone] = useState(false);
  const [needsClick, setNeedsClick] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem(SEEN_KEY) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDone(true);
      return;
    }

    let tl!: gsap.core.Timeline;
    const ctx = gsap.context(() => {
      tl = gsap.timeline({ paused: true, onComplete: () => setDone(true) });

      gsap.utils.toArray<HTMLElement>(".ot-phrase").forEach((line, i) => {
        const chars = line.querySelectorAll(".ot-char");
        const dir = i % 2 ? -1 : 1; // alternate the travel direction
        tl.set(line, { autoAlpha: 1 }, i ? ">-0.06" : 0.05)
          .call(() => sfx.playIntroSwap(i), undefined, "<")
          .fromTo(
            chars,
            { yPercent: 115 * dir, rotate: 8 * dir },
            { yPercent: 0, rotate: 0, duration: 0.5, ease: "expo.out", stagger: { each: 0.014, from: i % 2 ? "end" : "start" } },
            "<"
          )
          .fromTo(line, { scale: 0.94 }, { scale: 1, duration: 0.85, ease: "none" }, "<")
          .to(
            chars,
            { yPercent: -115 * dir, duration: 0.3, ease: "expo.in", stagger: { each: 0.01, from: i % 2 ? "end" : "start" } },
            "<0.52"
          );
      });

      tl.set(".ot-year", { autoAlpha: 1 }, ">-0.06")
        .call(() => sfx.playIntroSwap(PHRASES.length), undefined, "<")
        .fromTo(".ot-digit", { yPercent: 115 }, { yPercent: 0, duration: 0.5, ease: "expo.out", stagger: 0.04 }, "<")
        // 2026 rolls over to 2027
        .to(".ot-roll", { yPercent: -50, duration: 0.55, ease: "back.inOut(1.6)" }, ">-0.2")
        .call(() => sfx.playIntroHit(), undefined, ">-0.12")
        .addLabel("open", "+=0.15")
        .call(
          () => {
            sessionStorage.setItem(SEEN_KEY, "1");
            sfx.playIntroOpen();
            onRevealRef.current();
          },
          undefined,
          "open"
        )
        .to(".ot-year", { scale: 5, opacity: 0, duration: 0.5, ease: "expo.in" }, "open")
        .to(".ot-top", { yPercent: -100, duration: 0.75, ease: "expo.inOut" }, "open+=0.15")
        .to(".ot-bottom", { yPercent: 100, duration: 0.75, ease: "expo.inOut" }, "<");
    }, rootRef);

    let alive = true;
    let ready = false;
    let startedAt = 0;
    const start = () => {
      if (!alive || startedAt) return;
      startedAt = performance.now();
      setNeedsClick(false);
      tl.play();
    };
    const onGesture = () => {
      if (!ready) return;
      if (!startedAt) {
        // The browser held the sound back: this click starts the titles with sound
        sfx.unlock();
        void sfx.canPlay().then((ok) => ok && start());
        return;
      }
      // A double-click (fullscreen) must not start and skip at once
      if (performance.now() - startedAt < 600) return;
      // Jump silently to just before the curtain, so only its sound plays
      if (tl.time() < tl.labels.open) tl.seek(tl.labels.open - 0.01, true).play();
    };
    window.addEventListener("pointerdown", onGesture);
    window.addEventListener("keydown", onGesture);
    void Promise.all([document.fonts.ready, sfx.whenLoaded(1200)]).then(async () => {
      const audible = sfx.muted || (await sfx.canPlay());
      if (!alive) return;
      ready = true;
      if (audible) start();
      else setNeedsClick(true);
    });

    return () => {
      alive = false;
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
      ctx.revert();
    };
  }, []);

  if (done) return null;

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 overflow-hidden select-none font-geo font-extrabold leading-none tracking-[-0.03em] motion-reduce:hidden"
    >
      <div className="ot-top absolute inset-x-0 top-0 h-[50.1%] bg-[#03050a]" />
      <div className="ot-bottom absolute inset-x-0 bottom-0 h-[50.1%] bg-[#03050a]" />

      {needsClick && (
        <div className="absolute inset-0 flex cursor-pointer items-center justify-center">
          <span className={`${CHROME} animate-pulse text-[clamp(1.25rem,2.6vw,4rem)] tracking-[0.24em]`}>CLICK TO BEGIN</span>
        </div>
      )}

      {PHRASES.map((text) => (
        <div key={text} className="ot-phrase invisible absolute inset-0 flex items-center justify-center">
          <div className="flex overflow-hidden px-[0.06em] py-[0.05em]" style={fit(text)}>
            {text.split("").map((char, i) => (
              <span key={i} className={`ot-char ${CHROME}`}>
                {char}
              </span>
            ))}
          </div>
        </div>
      ))}

      <div className="ot-year invisible absolute inset-0 flex items-center justify-center">
        <div className="flex h-[1em] overflow-hidden" style={{ fontSize: "min(34vw, 62vh)" }}>
          {["2", "0", "2"].map((digit, i) => (
            <span key={i} className={`ot-digit ${CHROME}`}>
              {digit}
            </span>
          ))}
          <span className="ot-digit inline-block">
            <span className="ot-roll flex flex-col">
              <span className={CHROME}>6</span>
              <span className={CHROME}>7</span>
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
