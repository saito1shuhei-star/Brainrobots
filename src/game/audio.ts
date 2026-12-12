import type { BattleAudioEvent, WeaponId } from './types';

type WebAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

const MAX_ACTIVE_VOICES = 14;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private activeVoices = 0;
  private throttleMap = new Map<string, number>();

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.68, now, 0.015);
    }
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.playLockOn();
    }
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ?? (window as WebAudioWindow).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        this.ctx = new AudioCtor();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 8;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.12;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0.0001 : 0.68;

        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 0.55);
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // ignore autoplay rejections until next user gesture
      });
    }
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private canEmit(key: string, minIntervalMs: number): AudioContext | null {
    if (this.muted || !this.ctx || !this.masterGain) return null;
    if (this.ctx.state !== 'running') return null;
    if (this.activeVoices >= MAX_ACTIVE_VOICES) return null;

    const nowMs = performance.now();
    const prev = this.throttleMap.get(key) ?? 0;
    if (nowMs - prev < minIntervalMs) return null;
    this.throttleMap.set(key, nowMs);
    return this.ctx;
  }

  private trackVoice(node: AudioScheduledSourceNode): void {
    this.activeVoices += 1;
    node.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  private playTone(opts: {
    ctx: AudioContext;
    type: OscillatorType;
    startFreq: number;
    endFreq?: number;
    startTime: number;
    duration: number;
    gain: number;
    attack?: number;
    filterFreq?: number;
  }): void {
    if (!this.masterGain) return;
    const { ctx, type, startFreq, endFreq, startTime, duration, gain } = opts;
    const attack = opts.attack ?? 0.004;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        startTime + duration,
      );
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gain, startTime + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (opts.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, startTime);
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }
    env.connect(this.masterGain);

    this.trackVoice(osc);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  private playNoise(opts: {
    ctx: AudioContext;
    startTime: number;
    duration: number;
    gain: number;
    filterType: BiquadFilterType;
    startFreq: number;
    endFreq?: number;
    q?: number;
  }): void {
    if (!this.masterGain || !this.noiseBuffer) return;
    const { ctx, startTime, duration, gain, filterType, startFreq, endFreq } = opts;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, startFreq), startTime);
    if (endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, endFreq),
        startTime + duration,
      );
    }
    if (opts.q !== undefined) {
      filter.Q.value = opts.q;
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gain, startTime + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    this.trackVoice(src);
    src.start(startTime, Math.random() * 0.12);
    src.stop(startTime + duration + 0.015);
  }

  public playBattleEvent(ev: BattleAudioEvent): void {
    switch (ev.type) {
      case 'fire':
        this.playWeaponFire(ev.weaponId, ev.isPlayer);
        break;
      case 'hit_enemy':
        this.playHitMarker(Boolean(ev.critical));
        break;
      case 'hit_player':
        this.playPlayerHit(ev.damage);
        break;
      case 'overheat':
        this.playOverheat();
        break;
      case 'kill':
        this.playExplosion(ev.isPlayer);
        break;
      case 'lock':
        this.playLockOn();
        break;
      case 'overdrive':
        this.playOverdrive();
        break;
    }
  }

  public playWeaponFire(weaponId: WeaponId, isPlayer: boolean): void {
    const key = isPlayer ? `fire_p_${weaponId}` : `fire_e_${weaponId}`;
    const minMs = isPlayer ? 45 : 110;
    const ctx = this.canEmit(key, minMs);
    if (!ctx) return;

    const now = ctx.currentTime;
    const v = isPlayer ? 1.0 : 0.36;
    const lpf = isPlayer ? undefined : 1800;

    switch (weaponId) {
      case 'autocannon_20':
        this.playTone({
          ctx,
          type: 'square',
          startFreq: 215,
          endFreq: 62,
          startTime: now,
          duration: 0.085,
          gain: 0.17 * v,
          filterFreq: lpf ?? 2400,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.06,
          gain: 0.15 * v,
          filterType: 'bandpass',
          startFreq: 1350,
          endFreq: 480,
          q: 1.4,
        });
        break;

      case 'burst_127':
        this.playTone({
          ctx,
          type: 'triangle',
          startFreq: 520,
          endFreq: 145,
          startTime: now,
          duration: 0.055,
          gain: 0.16 * v,
          filterFreq: lpf,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.038,
          gain: 0.11 * v,
          filterType: 'highpass',
          startFreq: 1900,
        });
        break;

      case 'coilgun_35':
        this.playTone({
          ctx,
          type: 'sawtooth',
          startFreq: 1380,
          endFreq: 210,
          startTime: now,
          duration: 0.16,
          gain: 0.17 * v,
          filterFreq: lpf ?? 3200,
        });
        this.playTone({
          ctx,
          type: 'sine',
          startFreq: 128,
          endFreq: 36,
          startTime: now,
          duration: 0.22,
          gain: 0.28 * v,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.11,
          gain: 0.14 * v,
          filterType: 'bandpass',
          startFreq: 2100,
          endFreq: 620,
        });
        break;

      case 'flechette_pod':
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.14,
          gain: 0.24 * v,
          filterType: 'lowpass',
          startFreq: 3000,
          endFreq: 420,
        });
        this.playTone({
          ctx,
          type: 'triangle',
          startFreq: 155,
          endFreq: 46,
          startTime: now,
          duration: 0.13,
          gain: 0.22 * v,
        });
        break;

      case 'pulse_laser':
        this.playTone({
          ctx,
          type: 'sine',
          startFreq: 1920,
          endFreq: 540,
          startTime: now,
          duration: 0.11,
          gain: 0.17 * v,
        });
        this.playTone({
          ctx,
          type: 'triangle',
          startFreq: 980,
          endFreq: 320,
          startTime: now + 0.01,
          duration: 0.09,
          gain: 0.1 * v,
          filterFreq: lpf,
        });
        break;

      case 'micro_missile':
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.22,
          gain: 0.18 * v,
          filterType: 'bandpass',
          startFreq: 850,
          endFreq: 2500,
          q: 1.8,
        });
        this.playTone({
          ctx,
          type: 'sine',
          startFreq: 280,
          endFreq: 110,
          startTime: now,
          duration: 0.08,
          gain: 0.14 * v,
        });
        break;

      case 'gau19_rotary':
        this.playTone({
          ctx,
          type: 'sawtooth',
          startFreq: 310,
          endFreq: 95,
          startTime: now,
          duration: 0.042,
          gain: 0.14 * v,
          filterFreq: lpf ?? 2600,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.032,
          gain: 0.12 * v,
          filterType: 'bandpass',
          startFreq: 2100,
          endFreq: 900,
          q: 1.6,
        });
        break;

      case 'airburst_30':
        this.playTone({
          ctx,
          type: 'square',
          startFreq: 165,
          endFreq: 48,
          startTime: now,
          duration: 0.12,
          gain: 0.2 * v,
          filterFreq: lpf ?? 1600,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.09,
          gain: 0.18 * v,
          filterType: 'bandpass',
          startFreq: 1100,
          endFreq: 340,
          q: 1.2,
        });
        break;

      case 'fpv_bomblet':
        this.playTone({
          ctx,
          type: 'sine',
          startFreq: 180,
          endFreq: 52,
          startTime: now,
          duration: 0.14,
          gain: 0.22 * v,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.11,
          gain: 0.14 * v,
          filterType: 'lowpass',
          startFreq: 900,
          endFreq: 260,
        });
        break;

      case 'apkws_rocket':
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.24,
          gain: 0.2 * v,
          filterType: 'bandpass',
          startFreq: 1200,
          endFreq: 3200,
          q: 1.4,
        });
        this.playTone({
          ctx,
          type: 'triangle',
          startFreq: 340,
          endFreq: 120,
          startTime: now,
          duration: 0.1,
          gain: 0.13 * v,
        });
        break;

      case 'mam_l_glide':
        this.playTone({
          ctx,
          type: 'triangle',
          startFreq: 680,
          endFreq: 240,
          startTime: now,
          duration: 0.14,
          gain: 0.14 * v,
        });
        this.playNoise({
          ctx,
          startTime: now + 0.02,
          duration: 0.16,
          gain: 0.12 * v,
          filterType: 'bandpass',
          startFreq: 1600,
          endFreq: 620,
          q: 2.2,
        });
        break;

      case 'lancet_loiter':
        this.playTone({
          ctx,
          type: 'sawtooth',
          startFreq: 420,
          endFreq: 760,
          startTime: now,
          duration: 0.16,
          gain: 0.12 * v,
          filterFreq: lpf ?? 2400,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.14,
          gain: 0.11 * v,
          filterType: 'highpass',
          startFreq: 1800,
        });
        break;

      case 'ba7_tandem':
        this.playTone({
          ctx,
          type: 'sine',
          startFreq: 190,
          endFreq: 56,
          startTime: now,
          duration: 0.16,
          gain: 0.23 * v,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.22,
          gain: 0.2 * v,
          filterType: 'bandpass',
          startFreq: 1050,
          endFreq: 2900,
          q: 1.5,
        });
        break;

      case 'brimstone_salvo':
        this.playTone({
          ctx,
          type: 'sine',
          startFreq: 1420,
          endFreq: 960,
          startTime: now,
          duration: 0.06,
          gain: 0.11 * v,
        });
        this.playNoise({
          ctx,
          startTime: now + 0.02,
          duration: 0.24,
          gain: 0.2 * v,
          filterType: 'bandpass',
          startFreq: 900,
          endFreq: 2700,
          q: 1.7,
        });
        break;

      case 'spike_nlos':
        this.playTone({
          ctx,
          type: 'triangle',
          startFreq: 940,
          endFreq: 310,
          startTime: now,
          duration: 0.13,
          gain: 0.16 * v,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.2,
          gain: 0.15 * v,
          filterType: 'bandpass',
          startFreq: 1400,
          endFreq: 2400,
          q: 2.0,
        });
        break;

      case 'ew_hpm_emitter':
        this.playTone({
          ctx,
          type: 'sawtooth',
          startFreq: 2400,
          endFreq: 180,
          startTime: now,
          duration: 0.16,
          gain: 0.16 * v,
          filterFreq: lpf ?? 3400,
        });
        this.playTone({
          ctx,
          type: 'sine',
          startFreq: 130,
          endFreq: 68,
          startTime: now,
          duration: 0.18,
          gain: 0.2 * v,
        });
        this.playNoise({
          ctx,
          startTime: now,
          duration: 0.12,
          gain: 0.13 * v,
          filterType: 'highpass',
          startFreq: 2600,
        });
        break;
    }
  }

  public playHitMarker(critical = false): void {
    const ctx = this.canEmit('hit_enemy', 38);
    if (!ctx) return;
    const now = ctx.currentTime;

    this.playTone({
      ctx,
      type: 'triangle',
      startFreq: critical ? 1950 : 1580,
      endFreq: critical ? 2650 : 2100,
      startTime: now,
      duration: 0.036,
      gain: critical ? 0.16 : 0.12,
      attack: 0.002,
    });
    if (critical) {
      this.playTone({
        ctx,
        type: 'sine',
        startFreq: 1320,
        endFreq: 1760,
        startTime: now + 0.024,
        duration: 0.045,
        gain: 0.12,
        attack: 0.002,
      });
    }
  }

  public playPlayerHit(damage: number): void {
    const ctx = this.canEmit('hit_player', 75);
    if (!ctx) return;
    const now = ctx.currentTime;
    const intensity = Math.min(1.3, 0.75 + damage * 0.012);

    this.playTone({
      ctx,
      type: 'sine',
      startFreq: 112,
      endFreq: 36,
      startTime: now,
      duration: 0.15,
      gain: 0.24 * intensity,
    });
    this.playNoise({
      ctx,
      startTime: now,
      duration: 0.11,
      gain: 0.16 * intensity,
      filterType: 'lowpass',
      startFreq: 950,
      endFreq: 240,
    });
  }

  public playOverheat(): void {
    const ctx = this.canEmit('overheat', 450);
    if (!ctx) return;
    const now = ctx.currentTime;

    this.playNoise({
      ctx,
      startTime: now,
      duration: 0.28,
      gain: 0.16,
      filterType: 'highpass',
      startFreq: 2200,
      endFreq: 900,
    });
    this.playTone({
      ctx,
      type: 'square',
      startFreq: 880,
      startTime: now,
      duration: 0.08,
      gain: 0.11,
      filterFreq: 2200,
    });
    this.playTone({
      ctx,
      type: 'square',
      startFreq: 660,
      startTime: now + 0.11,
      duration: 0.1,
      gain: 0.11,
      filterFreq: 2200,
    });
  }

  public playExplosion(isPlayer: boolean): void {
    const ctx = this.canEmit('explosion', 90);
    if (!ctx) return;
    const now = ctx.currentTime;
    const scale = isPlayer ? 1.15 : 1.0;

    this.playTone({
      ctx,
      type: 'sine',
      startFreq: 98,
      endFreq: 22,
      startTime: now,
      duration: 0.42,
      gain: 0.32 * scale,
    });
    this.playNoise({
      ctx,
      startTime: now,
      duration: 0.46,
      gain: 0.28 * scale,
      filterType: 'lowpass',
      startFreq: 1500,
      endFreq: 130,
    });
  }

  public playLockOn(): void {
    const ctx = this.canEmit('lock', 80);
    if (!ctx) return;
    const now = ctx.currentTime;

    this.playTone({
      ctx,
      type: 'sine',
      startFreq: 1046,
      startTime: now,
      duration: 0.038,
      gain: 0.11,
    });
    this.playTone({
      ctx,
      type: 'sine',
      startFreq: 1568,
      startTime: now + 0.045,
      duration: 0.048,
      gain: 0.12,
    });
  }

  public playOverdrive(): void {
    const ctx = this.canEmit('overdrive', 300);
    if (!ctx) return;
    const now = ctx.currentTime;

    this.playTone({
      ctx,
      type: 'sawtooth',
      startFreq: 260,
      endFreq: 1040,
      startTime: now,
      duration: 0.34,
      gain: 0.15,
      filterFreq: 2800,
    });
    this.playTone({
      ctx,
      type: 'sine',
      startFreq: 523,
      endFreq: 1568,
      startTime: now + 0.04,
      duration: 0.32,
      gain: 0.16,
    });
    this.playNoise({
      ctx,
      startTime: now,
      duration: 0.24,
      gain: 0.14,
      filterType: 'bandpass',
      startFreq: 1400,
      endFreq: 3800,
      q: 1.5,
    });
  }

  public playUnlock(): void {
    const ctx = this.canEmit('unlock', 120);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone({
        ctx,
        type: 'triangle',
        startFreq: freq,
        startTime: now + idx * 0.055,
        duration: 0.14,
        gain: 0.13,
      });
    });
  }

  public playVictory(): void {
    const ctx = this.canEmit('victory', 400);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const dur = idx === notes.length - 1 ? 0.42 : 0.14;
      this.playTone({
        ctx,
        type: 'triangle',
        startFreq: freq,
        startTime: now + idx * 0.085,
        duration: dur,
        gain: 0.15,
      });
    });
  }

  public playDefeat(): void {
    const ctx = this.canEmit('defeat', 400);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [293.66, 233.08, 196.0, 146.83];
    notes.forEach((freq, idx) => {
      const dur = idx === notes.length - 1 ? 0.44 : 0.15;
      this.playTone({
        ctx,
        type: 'sawtooth',
        startFreq: freq,
        startTime: now + idx * 0.105,
        duration: dur,
        gain: 0.11,
        filterFreq: 920,
      });
    });
  }
}
