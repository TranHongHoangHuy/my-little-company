/**
 * Offline procedural WebAudio SFX & gentle Lofi Office BGM engine.
 * Safe no-op in headless Node test environments without AudioContext.
 */
class SoundManager {
  private ctx: AudioContext | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private sfxEnabled = true;
  private bgmEnabled = true;
  private isHidden = false;
  private bgmTimer: number | null = null;
  private chordIndex = 0;

  // Warm Fmaj7 -> Em7 -> Dm7 -> Cmaj7 progression (Hz)
  private readonly chords: ReadonlyArray<readonly number[]> = [
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
    [146.83, 174.61, 220.0, 261.63],
    [130.81, 164.81, 196.0, 246.94],
  ];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.bgmFilter = this.ctx.createBiquadFilter();
      this.bgmFilter.type = 'lowpass';
      this.bgmFilter.frequency.value = 680;
      this.bgmFilter.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended' && !this.isHidden) {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmEnabled || this.isHidden) return;
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (this.bgmEnabled && !this.isHidden) {
            this.startBgmLoop();
          }
        })
        .catch(() => {});
    } else {
      this.startBgmLoop();
    }
  }

  setPreferences(prefs: { sfxEnabled: boolean; bgmEnabled: boolean }): void {
    this.sfxEnabled = prefs.sfxEnabled;
    this.bgmEnabled = prefs.bgmEnabled;
    if (!this.bgmEnabled || this.isHidden) {
      this.stopBgmLoop();
    } else if (this.ctx) {
      this.startBgmLoop();
    }
  }

  setAppHidden(hidden: boolean): void {
    this.isHidden = hidden;
    if (hidden) {
      this.stopBgmLoop();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx) {
      const resumePromise =
        this.ctx.state === 'suspended' ? this.ctx.resume().catch(() => {}) : Promise.resolve();
      void resumePromise.then(() => {
        if (this.bgmEnabled && !this.isHidden) {
          this.startBgmLoop();
        }
      });
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
    endFreq?: number
  ): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playTap(): void {
    this.playTone(520, 0.045, 'sine', 0.06, 0, 380);
  }

  playStamp(): void {
    this.playTone(170, 0.09, 'triangle', 0.14, 0, 85);
    this.playTone(320, 0.06, 'sine', 0.07, 0.04, 240);
  }

  playCoinIn(): void {
    this.playTone(987.77, 0.11, 'sine', 0.09, 0);
    this.playTone(1318.51, 0.18, 'sine', 0.1, 0.08);
  }

  playPaperOut(): void {
    this.playTone(420, 0.1, 'triangle', 0.07, 0, 210);
  }

  playLevelUp(): void {
    this.playTone(523.25, 0.12, 'triangle', 0.09, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.09, 0.09);
    this.playTone(783.99, 0.14, 'triangle', 0.1, 0.18);
    this.playTone(1046.5, 0.28, 'sine', 0.11, 0.27);
  }

  playInstall(): void {
    this.playTone(392, 0.08, 'sine', 0.09, 0);
    this.playTone(587.33, 0.15, 'sine', 0.1, 0.07);
  }

  playHeadBoop(): void {
    this.playTone(420, 0.09, 'sine', 0.09, 0, 680);
  }

  playBubblePop(): void {
    this.playTone(580, 0.055, 'sine', 0.06, 0, 740);
  }

  private scheduleBgmChord(): void {
    if (!this.bgmEnabled || this.isHidden) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    if (!this.bgmFilter) {
      this.bgmFilter = ctx.createBiquadFilter();
      this.bgmFilter.type = 'lowpass';
      this.bgmFilter.frequency.value = 680;
      this.bgmFilter.connect(ctx.destination);
    }
    const filter = this.bgmFilter;

    const chord = this.chords[this.chordIndex % this.chords.length];
    this.chordIndex += 1;

    const now = ctx.currentTime;
    for (let i = 0; i < chord.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(chord[i], now);

      gain.gain.setValueAtTime(0.0001, now + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.016, now + 0.35 + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.35);

      osc.connect(gain);
      gain.connect(filter);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(now + i * 0.05);
      osc.stop(now + 2.45);
    }
  }

  private startBgmLoop(): void {
    if (typeof window === 'undefined' || this.bgmTimer !== null) return;
    this.scheduleBgmChord();
    this.bgmTimer = window.setInterval(() => {
      this.scheduleBgmChord();
    }, 2500);
  }

  private stopBgmLoop(): void {
    if (typeof window === 'undefined' || this.bgmTimer === null) return;
    window.clearInterval(this.bgmTimer);
    this.bgmTimer = null;
  }
}

export const soundManager = new SoundManager();
