import { LOCK_SPAN_MS, REVEAL_AT_MS } from "./draw-sync";

const BGM_FILE = "/audio/bgm-party.mp3";
const BGM_VOLUME = 0.28;
const BGM_DUCKED = 0.03;

// File names are case-sensitive on the Linux server.
const SFX_FILES = {
  countdown: "/audio/Countdown.wav",
  wheel: "/audio/WheelSpin.mp3",
  slowSpin: "/audio/slow-spin.mp3",
  whoosh: "/audio/trantition.wav",
  winner: "/audio/Winner.mp3",
  crowd: "/audio/yeay-peaople.mp3",
} as const;

type SfxKey = keyof typeof SFX_FILES;

/** One sound at a time per channel: a new sound always replaces the previous one. */
type Channel = "main" | "wheel" | "lock" | "crowd";

/** A slice of a file. All times are in seconds. */
interface Cut {
  key: SfxKey;
  from: number;
  duration?: number;
  gain: number;
  fadeOut?: number;
  rate?: number;
  /** Repeat this region until the channel is stopped. */
  loop?: [start: number, end: number];
  /** Start this long after the channel is triggered. */
  delay?: number;
}

interface Voice {
  gain: GainNode;
  sources: AudioBufferSourceNode[];
}

// Countdown.wav has its four hits (3, 2, 1, GO) at exactly 0, 1, 2 and 3 s.
const COUNTDOWN_CUTS: Record<number, Cut> = {
  3: { key: "countdown", from: 0, duration: 0.995, gain: 0.9 },
  2: { key: "countdown", from: 1, duration: 0.995, gain: 0.9 },
  1: { key: "countdown", from: 2, duration: 0.995, gain: 0.9 },
};
const GO_CUT: Cut = { key: "countdown", from: 3, duration: 3.5, gain: 0.8, fadeOut: 1.5 };
// 3-2-1-GO as one recording on the audio clock, so no beat can slip when the page is busy
const FULL_COUNTDOWN_CUTS: Cut[] = [
  { key: "countdown", from: 0, duration: 3, gain: 0.9 },
  { ...GO_CUT, delay: 3 },
];

// WheelSpin.mp3: fast ticks up to ~2 s, then it slows down. Loop only the fast part (cut between ticks).
const SPIN_CUT: Cut = { key: "wheel", from: 0.07, gain: 1.3, loop: [1.456, 2.022] };
// The wheel's own "stopped" ding.
const LOCK_CUT: Cut = { key: "wheel", from: 9.198, duration: 0.145, gain: 0.9, fadeOut: 0.04 };

// Clean single ticks inside slow-spin.mp3.
const TICK_STARTS = [0.596, 0.728, 0.796, 0.872, 1.046];
const FIRST_TICK_GAP = 0.056; // same pace as the spin loop
const LAST_TICK_GAP = 0.36;

const SHOWCASE_CUT: Cut = { key: "whoosh", from: 0.1, gain: 0.9 };
const WHOOSH_PEAK = 1.325;
const SUSPENSE_CUT: Cut = {
  key: "whoosh",
  // The whoosh peaks exactly when the winner appears
  from: WHOOSH_PEAK - (REVEAL_AT_MS - LOCK_SPAN_MS) / 1000,
  gain: 1.2,
};

// Opening titles: a quick whoosh per text swap, a hit when 2026 lands on 2027, then a
// whoosh that peaks with a deep boom as the curtain splits.
const INTRO_SPLIT_AT = 0.52; // seconds after the "open" label
const INTRO_HIT_CUT: Cut = { key: "countdown", from: 0, duration: 0.9, gain: 0.7, fadeOut: 0.4, rate: 0.8 };
const INTRO_OPEN_CUTS: Cut[] = [
  { key: "whoosh", from: WHOOSH_PEAK - INTRO_SPLIT_AT, gain: 2.2 },
  { key: "countdown", from: 3, duration: 3, gain: 1, fadeOut: 2, rate: 0.7, delay: INTRO_SPLIT_AT },
];

const GET_READY_CUT: Cut = { key: "whoosh", from: WHOOSH_PEAK - 0.4, gain: 2.2 };

// Skip the pick-up so the first big hit lands on the reveal.
const WINNER_CUT: Cut = { key: "winner", from: 0.262, gain: 1.5 };
const WINNER_CROWD_CUT: Cut = { key: "crowd", from: 0.02, duration: 6.5, gain: 0.4, fadeOut: 2.5 };
const CONFIRM_CROWD_CUT: Cut = { key: "crowd", from: 8.6, duration: 5.5, gain: 0.45, fadeOut: 2.5 };
const WINNER_MUSIC_MS = 5600;

/** Ticks that slow down smoothly and end on the last locked digit. */
function buildSlowdownCuts(): Cut[] {
  const span = LOCK_SPAN_MS / 1000;
  const cuts: Cut[] = [];
  let at = 0;
  while (at < span - LAST_TICK_GAP / 2) {
    cuts.push({
      key: "slowSpin",
      from: TICK_STARTS[cuts.length % TICK_STARTS.length],
      duration: 0.052,
      gain: 1.6,
      fadeOut: 0.015,
      delay: at,
    });
    at += FIRST_TICK_GAP * Math.pow(LAST_TICK_GAP / FIRST_TICK_GAP, at / span);
  }
  return cuts;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SfxKey, AudioBuffer>();
  private voices = new Map<Channel, Voice>();
  private triggerIds = new Map<Channel, number>();
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmFadeTimer: ReturnType<typeof setInterval> | null = null;
  private bgmReturnTimer: ReturnType<typeof setTimeout> | null = null;
  private bgmTargetVolume = BGM_VOLUME;
  private loading: Promise<unknown> | null = null;
  /** The wheel should be spinning, even if sound is still loading or blocked. */
  private spinWanted = false;
  private countdownVoice: Voice | null = null;
  public muted = false;

  private getCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC({ latencyHint: "interactive" });
      this.ctx.addEventListener("statechange", () => this.ensureSpin());
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      // Keeps layered sounds (winner music + crowd) from clipping
      this.master.connect(this.ctx.createDynamicsCompressor()).connect(this.ctx.destination);
    }
    return this.ctx;
  }

  preload() {
    const ctx = this.getCtx();
    if (this.loading || !ctx) return;
    this.loading = Promise.all((Object.keys(SFX_FILES) as SfxKey[]).map((key) =>
      fetch(SFX_FILES[key])
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => {
          this.buffers.set(key, buffer);
          this.ensureSpin();
        })
        .catch((err) => console.error(`Failed to load sound ${SFX_FILES[key]}`, err))
    ));
  }

  /** Resolves once every sound is ready, or after maxWaitMs on a slow network. */
  whenLoaded(maxWaitMs: number): Promise<unknown> {
    this.preload();
    return Promise.race([this.loading, new Promise((resolve) => setTimeout(resolve, maxWaitMs))]);
  }

  /** Browsers only allow sound after a click or key press on the page. */
  unlock() {
    this.preload();
    this.ctx?.resume().catch(() => {});
    this.startBgm(this.bgmTargetVolume);
  }

  /** Whether the browser lets us play now. While blocked, resume() stays pending, hence the timeout. */
  canPlay(): Promise<boolean> {
    const ctx = this.getCtx();
    if (!ctx) return Promise.resolve(false);
    return Promise.race([
      ctx.resume().then(() => true, () => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 300)),
    ]);
  }

  /** True while the browser blocks sound because nobody has clicked the page yet. */
  isBlocked(): boolean {
    return this.ctx?.state !== "running" || Boolean(this.bgmAudio?.paused);
  }

  /** Silences the output but keeps everything running, so unmuting mid-draw stays in sync. */
  setMuted(nextMuted: boolean) {
    this.muted = nextMuted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(nextMuted ? 0 : 1, this.ctx.currentTime, 0.01);
    }
    if (this.bgmAudio) this.bgmAudio.muted = nextMuted;
  }

  startBgm(volume = BGM_VOLUME) {
    if (typeof window === "undefined") return;
    if (!this.bgmAudio) {
      this.bgmAudio = new Audio(BGM_FILE);
      this.bgmAudio.loop = true;
      this.bgmAudio.volume = volume;
      this.bgmAudio.muted = this.muted;
    }
    this.fadeBgmTo(volume, 250);
    if (this.bgmAudio.paused) this.bgmAudio.play().catch(() => {});
  }

  private fadeBgmTo(volume: number, durationMs: number) {
    this.bgmTargetVolume = volume;
    if (this.bgmFadeTimer) clearInterval(this.bgmFadeTimer);
    this.bgmFadeTimer = null;
    const audio = this.bgmAudio;
    if (!audio || audio.volume === volume) return;
    const from = audio.volume;
    const steps = 12;
    let i = 0;
    this.bgmFadeTimer = setInterval(() => {
      i += 1;
      audio.volume = Math.max(0, Math.min(1, from + (volume - from) * (i / steps)));
      if (i >= steps && this.bgmFadeTimer) {
        clearInterval(this.bgmFadeTimer);
        this.bgmFadeTimer = null;
      }
    }, durationMs / steps);
  }

  private cancelBgmReturn() {
    if (this.bgmReturnTimer) clearTimeout(this.bgmReturnTimer);
    this.bgmReturnTimer = null;
  }

  private play(channel: Channel, cuts: Cut[]) {
    this.stop(channel);
    const ctx = this.getCtx();
    if (!ctx) return;
    if (ctx.state === "running") {
      this.startVoice(ctx, channel, cuts);
      return;
    }
    // Not unlocked yet: play only if unlocking succeeds right away, never pile up late sounds
    const id = this.triggerIds.get(channel);
    const askedAt = performance.now();
    ctx
      .resume()
      .then(() => {
        if (this.triggerIds.get(channel) === id && performance.now() - askedAt < 250) {
          this.startVoice(ctx, channel, cuts);
        }
      })
      .catch(() => {});
  }

  private startVoice(ctx: AudioContext, channel: Channel, cuts: Cut[]) {
    if (!this.master) return;
    const voiceGain = ctx.createGain();
    voiceGain.connect(this.master);
    const voice: Voice = { gain: voiceGain, sources: [] };

    cuts.forEach((cut) => {
      const buffer = this.buffers.get(cut.key);
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const cutGain = ctx.createGain();
      const rate = cut.rate ?? 1;
      const start = ctx.currentTime + (cut.delay ?? 0);
      source.buffer = buffer;
      source.playbackRate.value = rate;
      source.connect(cutGain).connect(voiceGain);
      // Tiny fades at both edges so cuts never click
      cutGain.gain.setValueAtTime(0, start);
      cutGain.gain.linearRampToValueAtTime(cut.gain, start + 0.002);

      if (cut.loop) {
        source.loop = true;
        [source.loopStart, source.loopEnd] = cut.loop;
        source.start(start, cut.from);
      } else {
        const length = Math.min(cut.duration ?? Infinity, buffer.duration - cut.from);
        const end = start + length / rate;
        cutGain.gain.setValueAtTime(cut.gain, Math.max(start + 0.002, end - (cut.fadeOut ?? 0.01)));
        cutGain.gain.linearRampToValueAtTime(0, end);
        source.start(start, cut.from, length);
      }
      voice.sources.push(source);
    });

    this.voices.set(channel, voice);
  }

  private stop(channel: Channel, fadeSec = 0.015) {
    this.triggerIds.set(channel, (this.triggerIds.get(channel) ?? 0) + 1);
    const voice = this.voices.get(channel);
    if (!voice || !this.ctx) return;
    this.voices.delete(channel);
    const now = this.ctx.currentTime;
    voice.gain.gain.setValueAtTime(1, now);
    voice.gain.gain.linearRampToValueAtTime(0, now + fadeSec);
    voice.sources.forEach((source) => source.stop(now + fadeSec));
  }

  private ensureSpin() {
    if (!this.spinWanted || this.voices.has("wheel") || !this.buffers.has("wheel")) return;
    if (this.ctx?.state === "running") this.startVoice(this.ctx, "wheel", [SPIN_CUT]);
  }

  /** Match the sound to the current screen when there is no event to react to (page refresh, reconnect). */
  syncTo(isRolling: boolean, isSpinning: boolean) {
    if (isSpinning) {
      this.spinWanted = true;
      this.ensureSpin();
    }
    if (isRolling) {
      this.fadeBgmTo(BGM_DUCKED, 150);
    } else {
      this.stopWheel();
      // Leave the music alone while the winner music is about to hand back to it
      if (this.bgmTargetVolume < 0.1 && !this.bgmReturnTimer) this.fadeBgmTo(BGM_VOLUME, 800);
    }
  }

  stopWheel() {
    this.spinWanted = false;
    this.stop("wheel");
  }

  stopAll(fadeSec = 0.08) {
    this.cancelBgmReturn();
    this.spinWanted = false;
    (["main", "wheel", "lock", "crowd"] as Channel[]).forEach((ch) => this.stop(ch, fadeSec));
  }

  playIntroSwap(index: number) {
    this.fadeBgmTo(BGM_DUCKED, 150);
    // Each swap is a little faster and higher than the one before
    this.play("main", [{ key: "whoosh", from: WHOOSH_PEAK - 0.3, gain: 1.8, rate: 1.4 + index * 0.15 }]);
  }

  playIntroHit() {
    this.play("lock", [INTRO_HIT_CUT]);
  }

  playIntroOpen() {
    this.play("main", INTRO_OPEN_CUTS);
    this.fadeBgmTo(BGM_VOLUME, 1800);
  }

  playShowcase() {
    this.stopAll();
    this.fadeBgmTo(0.2, 220);
    this.play("main", [SHOWCASE_CUT]);
  }

  playGetReady() {
    this.stopAll();
    this.fadeBgmTo(BGM_DUCKED, 150);
    this.play("main", [GET_READY_CUT]);
  }

  playCountdown(step: number) {
    const cut = COUNTDOWN_CUTS[step];
    if (!cut) return;
    this.fadeBgmTo(BGM_DUCKED, 150);
    if (step === 3) {
      this.stopAll();
      this.play("main", FULL_COUNTDOWN_CUTS);
      this.countdownVoice = this.voices.get("main") ?? null;
    } else if (!this.isFullCountdownPlaying()) {
      this.play("main", [cut]);
    }
  }

  /** False if the recording never started (sound still blocked or loading) or was stopped. */
  private isFullCountdownPlaying(): boolean {
    return Boolean(this.countdownVoice?.sources.length) && this.voices.get("main") === this.countdownVoice;
  }

  startSpin() {
    this.fadeBgmTo(BGM_DUCKED, 150);
    if (!this.isFullCountdownPlaying()) this.play("main", [GO_CUT]);
    this.countdownVoice = null;
    this.stop("wheel");
    this.spinWanted = true;
    this.ensureSpin();
  }

  startSlowdown() {
    this.stop("main", 0.3);
    this.spinWanted = false;
    this.play("wheel", buildSlowdownCuts());
  }

  playLock(index: number) {
    this.play("lock", [{ ...LOCK_CUT, rate: 1 + Math.max(0, index) * 0.06 }]);
  }

  playSuspense() {
    this.stopWheel();
    this.fadeBgmTo(0, 150);
    this.play("main", [SUSPENSE_CUT]);
  }

  playWinner() {
    this.cancelBgmReturn();
    this.stopWheel();
    this.fadeBgmTo(BGM_DUCKED, 150);
    this.play("main", [WINNER_CUT]);
    this.play("crowd", [WINNER_CROWD_CUT]);
    // Bring the party music back only after the winner music has finished
    this.bgmReturnTimer = setTimeout(() => {
      this.bgmReturnTimer = null;
      this.fadeBgmTo(BGM_VOLUME, 1200);
    }, WINNER_MUSIC_MS);
  }

  playConfirm() {
    this.play("crowd", [CONFIRM_CROWD_CUT]);
  }

  playDisqualify() {
    const ctx = this.getCtx();
    if (!ctx || !this.master) return;
    ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.linearRampToValueAtTime(130, now + 0.28);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  resetToStandby() {
    this.stopAll();
    this.startBgm(BGM_VOLUME);
  }
}

export const sfx = new SoundEngine();
