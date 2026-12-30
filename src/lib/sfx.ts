const AUDIO_FILES = {
  bgmParty: "/audio/bgm-party.mp3",
  countdownBeep: "/audio/countdown-beep.mp3",
  spinTick: "/audio/spin-tick.mp3",
  drumrollCrash: "/audio/drumroll-crash.mp3",
  lockDing: "/audio/lock-ding.mp3",
  winnerCheer: "/audio/winner-cheer.mp3",
  crowdApplause: "/audio/crowd-applause.wav",
} as const;

type AudioKey = keyof typeof AUDIO_FILES;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private cache = new Map<AudioKey, HTMLAudioElement>();
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmFadeTimer: ReturnType<typeof setInterval> | null = null;
  private bgmTargetVolume = 0.28;
  private spinAudio: HTMLAudioElement | null = null;
  private spinFadeTimer: ReturnType<typeof setInterval> | null = null;
  private activeSpinAudios = new Set<HTMLAudioElement>();
  private activeOneShots = new Set<HTMLAudioElement>();
  private pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  private drumrollAudio: HTMLAudioElement | null = null;
  private preloaded = false;
  public muted = false;

  private ensure() {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private schedule(fn: () => void, delayMs: number) {
    const id = setTimeout(() => {
      this.pendingTimers.delete(id);
      if (!this.muted) fn();
    }, delayMs);
    this.pendingTimers.add(id);
  }

  private clearPendingTimers() {
    this.pendingTimers.forEach((id) => clearTimeout(id));
    this.pendingTimers.clear();
  }

  private clearBgmFade() {
    if (this.bgmFadeTimer) {
      clearInterval(this.bgmFadeTimer);
      this.bgmFadeTimer = null;
    }
  }

  private stopAllOneShots() {
    this.activeOneShots.forEach((audio) => {
      audio.pause();
      audio.currentTime = 0;
    });
    this.activeOneShots.clear();
  }

  preload() {
    if (this.preloaded || typeof window === "undefined") return;
    this.preloaded = true;
    (Object.keys(AUDIO_FILES) as AudioKey[]).forEach((key) => {
      const audio = new Audio(AUDIO_FILES[key]);
      audio.preload = "auto";
      this.cache.set(key, audio);
    });
  }

  unlock() {
    this.preload();
    if (this.muted) return;
    this.ensure();
    this.startBgm(this.bgmTargetVolume, true);
  }

  setMuted(nextMuted: boolean) {
    this.muted = nextMuted;
    this.clearBgmFade();
    this.clearPendingTimers();

    if (nextMuted) {
      if (this.bgmAudio) {
        this.bgmAudio.muted = true;
        this.bgmAudio.pause();
      }
      this.stopTensionLoop(0);
      this.stopDrumroll();
      this.stopAllOneShots();
      if (this.ctx && this.ctx.state === "running") {
        this.ctx.suspend().catch(() => {});
      }
    } else {
      this.ensure();
      this.startBgm(this.bgmTargetVolume, true);
    }
  }

  startBgm(targetVolume = 0.28, immediate = false) {
    this.bgmTargetVolume = Math.max(0, Math.min(1, targetVolume));
    if (this.muted || typeof window === "undefined") return;
    this.preload();

    if (!this.bgmAudio) {
      const cached = this.cache.get("bgmParty");
      const audio = cached ? (cached.cloneNode(true) as HTMLAudioElement) : new Audio(AUDIO_FILES.bgmParty);
      audio.loop = true;
      audio.volume = this.bgmTargetVolume;
      audio.muted = false;
      audio.addEventListener("ended", () => {
        if (!this.muted && this.bgmAudio === audio) {
          audio.currentTime = 0;
          audio.play().catch(() => {});
        }
      });
      this.bgmAudio = audio;
    } else {
      this.bgmAudio.muted = false;
    }

    if (immediate) {
      this.clearBgmFade();
      this.bgmAudio.volume = this.bgmTargetVolume;
    } else {
      this.fadeBgmTo(this.bgmTargetVolume, 250);
    }

    if (this.bgmAudio.paused) {
      const p = this.bgmAudio.play();
      if (p) p.catch(() => {});
    }
  }

  fadeBgmTo(targetVolume: number, durationMs = 350) {
    this.bgmTargetVolume = Math.max(0, Math.min(1, targetVolume));
    if (!this.bgmAudio || this.muted) return;
    this.clearBgmFade();
    const audio = this.bgmAudio;
    const startVol = audio.volume;
    const clamped = this.bgmTargetVolume;
    if (durationMs <= 0) {
      audio.volume = clamped;
      return;
    }
    const steps = 10;
    const stepMs = Math.max(16, Math.round(durationMs / steps));
    let i = 0;
    this.bgmFadeTimer = setInterval(() => {
      if (this.muted) {
        this.clearBgmFade();
        return;
      }
      i += 1;
      audio.volume = startVol + (clamped - startVol) * (i / steps);
      if (i >= steps) {
        this.clearBgmFade();
      }
    }, stepMs);
  }

  private playFile(key: AudioKey, volume = 0.9, playbackRate = 1): HTMLAudioElement | null {
    if (this.muted || typeof window === "undefined") return null;
    try {
      this.preload();
      const base = this.cache.get(key);
      const audio = base ? (base.cloneNode(true) as HTMLAudioElement) : new Audio(AUDIO_FILES[key]);
      audio.currentTime = 0;
      audio.volume = Math.max(0, Math.min(1, volume));
      audio.playbackRate = playbackRate;
      this.activeOneShots.add(audio);
      const cleanup = () => {
        this.activeOneShots.delete(audio);
        if (this.drumrollAudio === audio) {
          this.drumrollAudio = null;
        }
      };
      audio.addEventListener("ended", cleanup, { once: true });
      audio.addEventListener("error", cleanup, { once: true });
      const p = audio.play();
      if (p) p.catch(cleanup);
      return audio;
    } catch {
      return null;
    }
  }

  playCountdownHit(step = 3) {
    if (this.muted) return;
    // On step 3 (start of a new draw), cleanly stop any previous winner/drumroll/spin audio
    if (step === 3) {
      this.clearPendingTimers();
      this.stopTensionLoop(0);
      this.stopDrumroll();
      this.stopAllOneShots();
    }
    this.fadeBgmTo(0.04, 150);
    const rate = step === 1 ? 1.2 : step === 2 ? 1.08 : 0.98;
    this.playFile("countdownBeep", 0.85, rate);

    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(step === 1 ? 150 : 115, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.32);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  startTensionLoop() {
    if (this.muted || typeof window === "undefined") return;
    this.fadeBgmTo(0.04, 180);
    this.stopTensionLoop(0);
    this.stopDrumroll();
    try {
      this.preload();
      const base = this.cache.get("spinTick");
      const audio = base ? (base.cloneNode(true) as HTMLAudioElement) : new Audio(AUDIO_FILES.spinTick);
      audio.loop = true;
      audio.currentTime = 0;
      audio.volume = 0.88;
      audio.playbackRate = 1.08;
      this.spinAudio = audio;
      this.activeSpinAudios.add(audio);
      const p = audio.play();
      if (p) p.catch(() => {});
    } catch {
      // ignore autoplay errors
    }
  }

  stopTensionLoop(fadeMs = 0) {
    if (this.spinFadeTimer) {
      clearInterval(this.spinFadeTimer);
      this.spinFadeTimer = null;
    }

    const targets = new Set<HTMLAudioElement>(this.activeSpinAudios);
    if (this.spinAudio) targets.add(this.spinAudio);
    this.spinAudio = null;

    if (targets.size === 0) return;

    if (fadeMs <= 0) {
      targets.forEach((audio) => {
        audio.pause();
        audio.currentTime = 0;
        this.activeSpinAudios.delete(audio);
      });
      return;
    }

    const startVols = Array.from(targets).map((a) => ({ audio: a, vol: a.volume }));
    const steps = 8;
    const stepMs = Math.max(16, Math.round(fadeMs / steps));
    let i = 0;
    this.spinFadeTimer = setInterval(() => {
      i += 1;
      const ratio = Math.max(0, 1 - i / steps);
      startVols.forEach(({ audio, vol }) => {
        audio.volume = vol * ratio;
      });
      if (i >= steps) {
        if (this.spinFadeTimer) {
          clearInterval(this.spinFadeTimer);
          this.spinFadeTimer = null;
        }
        startVols.forEach(({ audio }) => {
          audio.pause();
          audio.currentTime = 0;
          this.activeSpinAudios.delete(audio);
        });
      }
    }, stepMs);
  }

  private stopDrumroll() {
    if (this.drumrollAudio) {
      this.drumrollAudio.pause();
      this.drumrollAudio.currentTime = 0;
      this.activeOneShots.delete(this.drumrollAudio);
      this.drumrollAudio = null;
    }
  }

  playTick(_intensity = 0.5) {
    void _intensity;
  }

  playLockImpact(stepIndex = 0) {
    if (this.muted) return;
    this.stopTensionLoop(0);
    if (!this.drumrollAudio) {
      this.fadeBgmTo(0.02, 160);
      this.drumrollAudio = this.playFile("drumrollCrash", 0.9, 1.0);
    }
    const rate = Math.min(1.42, 0.94 + stepIndex * 0.07);
    this.playFile("lockDing", 0.55, rate);
  }

  playShowcaseImpact() {
    if (this.muted) return;
    this.clearPendingTimers();
    this.stopTensionLoop(0);
    this.stopDrumroll();
    this.fadeBgmTo(0.2, 220);
    this.playFile("lockDing", 0.72, 0.95);
  }

  playSuspenseBeat() {
    if (this.muted) return;
    this.stopTensionLoop(0);
    this.fadeBgmTo(0.02, 150);
    if (!this.drumrollAudio) {
      this.drumrollAudio = this.playFile("drumrollCrash", 0.92, 1.0);
    }
  }

  playWinnerFanfare() {
    if (this.muted) return;
    this.stopTensionLoop(0);
    // Allow drumroll cymbal tail to finish naturally, but clear reference so next draw always replays it
    this.drumrollAudio = null;
    this.playFile("winnerCheer", 0.95, 1.0);
    this.schedule(() => this.playFile("crowdApplause", 0.85, 1.0), 180);
    this.schedule(() => this.fadeBgmTo(0.28, 800), 1400);
  }

  playConfirm() {
    if (this.muted) return;
    this.playFile("lockDing", 0.78, 1.15);
    this.schedule(() => this.playFile("crowdApplause", 0.65, 1.0), 120);
  }

  playDisqualify() {
    this.clearPendingTimers();
    this.stopTensionLoop(0);
    this.stopDrumroll();
    this.stopAllOneShots();
    this.fadeBgmTo(0.2, 300);
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.linearRampToValueAtTime(130, now + 0.28);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  resetToStandby() {
    this.stopTensionLoop(0);
    this.stopDrumroll();
    this.stopAllOneShots();
    this.clearPendingTimers();
    this.startBgm(0.28, false);
  }
}

export const sfx = new SoundEngine();
