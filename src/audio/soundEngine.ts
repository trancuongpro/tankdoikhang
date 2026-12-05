import { SoundProfile, WeaponDef } from '../types/game';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private menuTimer: number | null = null;
  private menuStep = 0;
  private victoryTimer: number | null = null;
  private victoryStep = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.7;
      this.masterGain.connect(this.ctx.destination);
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private buildNoiseBuffer() {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.16,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType = 'lowpass',
    volume = 0.25,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, filterFreq * 0.25), now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  // =========================================================================
  // WAR-STYLE BACKGROUND MARCH (Stopped completely during Battle)
  // =========================================================================
  public startMenuMusic() {
    this.stopVictoryMusic();
    if (this.menuTimer !== null) return;
    this.ensureContext();

    // Heavy cinematic D-minor war march: brass horns + martial snare + timpani bass
    const hornMelody = [
      293.66, 0, 293.66, 349.23, 440, 0, 392, 349.23,
      329.63, 0, 293.66, 261.63, 293.66, 0, 220, 0,
      293.66, 0, 349.23, 440, 523.25, 0, 466.16, 440,
      392, 0, 349.23, 329.63, 293.66, 293.66, 220, 0,
    ];
    const timpaniBass = [
      73.42, 0, 73.42, 0, 110, 0, 73.42, 110,
      87.31, 0, 87.31, 0, 73.42, 0, 55, 73.42,
      73.42, 0, 87.31, 0, 110, 0, 98, 87.31,
      98, 0, 82.41, 0, 73.42, 73.42, 55, 0,
    ];
    // Military snare cadence (1 = tap, 2 = accented flam/roll)
    const snarePattern = [
      2, 1, 1, 0, 2, 0, 1, 1,
      2, 1, 1, 0, 2, 1, 2, 1,
      2, 1, 1, 0, 2, 0, 1, 1,
      2, 1, 2, 1, 2, 2, 1, 0,
    ];

    this.menuStep = 0;
    const tick = () => {
      if (this.menuTimer === null) return;
      if (!this.muted && this.ctx && this.ctx.state === 'running') {
        const idx = this.menuStep % hornMelody.length;
        const m = hornMelody[idx];
        const b = timpaniBass[idx];
        const snare = snarePattern[idx];

        if (m > 0) {
          // Layered war horn brass (octave + fifth undertone)
          this.playTone(m, m * 0.995, 0.22, 'sawtooth', 0.042);
          this.playTone(m * 0.5, m * 0.498, 0.24, 'triangle', 0.065);
        }
        if (b > 0) {
          // Deep timpani / war drum boom
          this.playTone(b * 1.3, b * 0.72, 0.19, 'sine', 0.13);
        }
        if (snare > 0) {
          // Crisp military snare drum hit
          this.playNoise(snare === 2 ? 0.11 : 0.06, 2600, 'bandpass', snare === 2 ? 0.085 : 0.045);
          if (snare === 2) {
            this.playNoise(0.05, 3400, 'highpass', 0.04, 0.055);
          }
        }
      }
      this.menuStep++;
    };

    this.menuTimer = window.setInterval(tick, 175);
  }

  public stopMenuMusic() {
    if (this.menuTimer !== null) {
      window.clearInterval(this.menuTimer);
      this.menuTimer = null;
    }
  }

  // =========================================================================
  // VICTORY MILITARY MARCH & AIRCRAFT FLYBY SFX
  // =========================================================================
  public startVictoryMusic() {
    this.stopMenuMusic();
    if (this.victoryTimer !== null) return;
    this.ensureContext();

    // Triumphant military brass victory march + snare cadence
    const notes = [
      523.25, 523.25, 523.25, 659.25, 783.99, 0, 659.25, 783.99,
      1046.5, 0, 783.99, 659.25, 587.33, 659.25, 783.99, 0,
      587.33, 659.25, 698.46, 783.99, 880, 0, 783.99, 698.46,
      659.25, 783.99, 1046.5, 1046.5, 1046.5, 0, 0, 0,
    ];
    const bass = [
      130.81, 196, 261.63, 196, 130.81, 196, 261.63, 196,
      174.61, 220, 261.63, 220, 146.83, 196, 246.94, 196,
      146.83, 196, 246.94, 196, 174.61, 220, 261.63, 220,
      130.81, 196, 261.63, 196, 261.63, 0, 0, 0,
    ];

    this.victoryStep = 0;
    const tick = () => {
      if (this.victoryTimer === null) return;
      if (!this.muted && this.ctx && this.ctx.state === 'running') {
        const idx = this.victoryStep % notes.length;
        const n = notes[idx];
        const b = bass[idx];
        if (n > 0) {
          this.playTone(n, n, 0.2, 'sawtooth', 0.055);
          this.playTone(n * 0.5, n * 0.5, 0.2, 'triangle', 0.065);
        }
        if (b > 0) {
          this.playTone(b, b * 0.85, 0.18, 'triangle', 0.09);
        }
        if (idx % 2 === 0) {
          this.playNoise(0.065, 2900, 'bandpass', 0.055);
        }
      }
      this.victoryStep++;
    };
    this.victoryTimer = window.setInterval(tick, 175);
  }

  public stopVictoryMusic() {
    if (this.victoryTimer !== null) {
      window.clearInterval(this.victoryTimer);
      this.victoryTimer = null;
    }
  }

  public playJetFlyby() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = ctx.currentTime;
    const dur = 2.2;

    // Swept supersonic jet turbine roar + Doppler whine
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.4, now);
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1950, now + 0.95);
    filter.frequency.exponentialRampToValueAtTime(280, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.002, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.002, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.05);

    // Turbine Doppler whistle
    this.playTone(620, 980, 0.95, 'sine', 0.045, 0.05);
    this.playTone(980, 360, 1.15, 'sine', 0.04, 1.0);
  }

  public playHelicopterPass() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const pulses = 16;
    for (let i = 0; i < pulses; i++) {
      const t = i / (pulses - 1);
      // Bell-curve volume swell as chopper passes overhead
      const env = Math.sin(t * Math.PI);
      const vol = 0.04 + env * 0.14;
      const delay = i * 0.105;
      this.playNoise(0.068, 420 + env * 220, 'lowpass', vol, delay);
      if (i % 2 === 0) {
        this.playTone(72 + env * 14, 54, 0.08, 'triangle', 0.03 + env * 0.05, delay);
      }
    }
  }

  public playFireworkSound() {
    // Launch whoosh
    this.playTone(320, 1280, 0.28, 'sine', 0.055);
    this.playNoise(0.24, 1800, 'bandpass', 0.09, 0.02);
    // High-altitude shell burst thump + crisp crackle scatter
    this.playTone(135, 38, 0.22, 'triangle', 0.14, 0.28);
    this.playNoise(0.32, 2600, 'bandpass', 0.16, 0.28);
    this.playNoise(0.14, 4800, 'highpass', 0.1, 0.36);
    this.playNoise(0.12, 5200, 'highpass', 0.08, 0.44);
  }

  // =========================================================================
  // UI & DAMAGE FEEDBACK
  // =========================================================================
  public playUiClick() {
    this.playTone(620, 820, 0.055, 'triangle', 0.09);
  }

  public playTankMove() {
    this.playNoise(0.16, 420, 'lowpass', 0.16);
    this.playTone(95, 72, 0.15, 'sawtooth', 0.08);
  }

  public playBlockedBump() {
    this.playTone(130, 85, 0.09, 'square', 0.07);
  }

  public playRouletteTick(stepIndex = 0) {
    const pitch = 520 + (stepIndex % 8) * 65;
    this.playTone(pitch, pitch * 1.15, 0.045, 'triangle', 0.08);
  }

  public playRouletteLock() {
    this.playTone(523.25, 523.25, 0.14, 'triangle', 0.14, 0);
    this.playTone(659.25, 659.25, 0.14, 'triangle', 0.14, 0.07);
    this.playTone(783.99, 1046.5, 0.24, 'sine', 0.16, 0.14);
  }

  public playAbyssFallSound() {
    this.playTone(880, 140, 0.55, 'sine', 0.18);
    this.playTone(420, 620, 0.14, 'triangle', 0.15, 0.45);
    this.playTone(540, 760, 0.18, 'triangle', 0.15, 0.58);
  }

  public playSelfHitPenalty() {
    this.playTone(220, 140, 0.16, 'sawtooth', 0.15);
    this.playTone(180, 110, 0.18, 'sawtooth', 0.14, 0.1);
  }

  public playDamageHit(damage: number) {
    const pitch = Math.min(920, 420 + damage * 4.5);
    this.playTone(pitch, pitch * 1.35, 0.14, 'sine', 0.14);
    this.playTone(pitch * 1.5, pitch * 1.8, 0.12, 'triangle', 0.08, 0.05);
  }

  // =========================================================================
  // 80-WEAPON SPECIFIC FIRING, FLIGHT, BOUNCE, AND EXPLOSION SFX
  // =========================================================================
  public playWeaponFire(profile: SoundProfile, weaponId = 1) {
    const mod = 0.88 + ((weaponId % 9) * 0.032);
    switch (profile) {
      case 'rocket':
      case 'homing':
      case 'mirv':
      case 'swarm':
        this.playTone(170 * mod, 540 * mod, 0.24, 'sawtooth', 0.14);
        this.playNoise(0.28, 1200 * mod, 'bandpass', 0.22);
        break;
      case 'grenade':
      case 'banana':
      case 'bouncy':
        this.playTone(280 * mod, 520 * mod, 0.12, 'sine', 0.15);
        this.playNoise(0.08, 900 * mod, 'lowpass', 0.12);
        break;
      case 'cluster':
      case 'mortar':
        this.playTone(140 * mod, 75 * mod, 0.22, 'triangle', 0.24);
        this.playNoise(0.22, 650 * mod, 'lowpass', 0.25);
        break;
      case 'sheep':
        this.playTone(340 * mod, 310 * mod, 0.16, 'sawtooth', 0.12);
        this.playTone(360 * mod, 290 * mod, 0.18, 'sawtooth', 0.11, 0.14);
        break;
      case 'supersheep':
        this.playTone(320, 960, 0.3, 'sawtooth', 0.12);
        this.playTone(640, 1280, 0.25, 'sine', 0.1, 0.06);
        break;
      case 'holy':
        this.playTone(523.25, 523.25, 0.25, 'sine', 0.11);
        this.playTone(659.25, 659.25, 0.25, 'sine', 0.11, 0.08);
        this.playTone(783.99, 783.99, 0.35, 'sine', 0.12, 0.16);
        break;
      case 'pigeon':
        this.playTone(900, 1450, 0.08, 'sine', 0.1);
        this.playTone(1100, 1600, 0.08, 'sine', 0.1, 0.11);
        break;
      case 'oldwoman':
        this.playTone(580, 410, 0.14, 'square', 0.08);
        this.playTone(520, 720, 0.14, 'square', 0.08, 0.12);
        break;
      case 'cow':
        this.playTone(150, 110, 0.32, 'sawtooth', 0.16);
        break;
      case 'donkey':
        this.playTone(460, 580, 0.14, 'sawtooth', 0.12);
        this.playTone(320, 220, 0.24, 'sawtooth', 0.13, 0.16);
        break;
      case 'flare':
      case 'napalm':
      case 'meteor':
        this.playTone(420 * mod, 1300 * mod, 0.32, 'sine', 0.11);
        this.playNoise(0.25, 2200, 'bandpass', 0.16);
        break;
      case 'drill':
      case 'quake':
      case 'shovel':
      case 'excavate':
      case 'tectonic':
        this.playTone(120 * mod, 82 * mod, 0.28, 'sawtooth', 0.17);
        this.playNoise(0.24, 520 * mod, 'lowpass', 0.22);
        break;
      case 'dirt':
        this.playTone(180 * mod, 290 * mod, 0.16, 'triangle', 0.16);
        this.playNoise(0.14, 700, 'lowpass', 0.15);
        break;
      case 'teleport':
        this.playTone(440, 1520, 0.26, 'sine', 0.13);
        this.playTone(880, 2200, 0.2, 'triangle', 0.09, 0.06);
        break;
      case 'leap':
        this.playTone(180, 720, 0.24, 'sawtooth', 0.14);
        this.playNoise(0.18, 1600, 'bandpass', 0.18);
        break;
      case 'knockback':
      case 'sonic':
        this.playTone(380 * mod, 110, 0.24, 'sine', 0.2);
        this.playNoise(0.2, 2100, 'bandpass', 0.22);
        break;
      case 'pull':
        this.playTone(620 * mod, 180, 0.3, 'sine', 0.15);
        this.playNoise(0.24, 1400, 'bandpass', 0.16);
        break;
      case 'brick':
      case 'appliance':
        this.playTone(190 * mod, 95, 0.22, 'square', 0.16);
        this.playNoise(0.18, 900, 'lowpass', 0.2);
        break;
      case 'boomerang':
        this.playTone(720, 480, 0.14, 'triangle', 0.12);
        this.playTone(480, 760, 0.14, 'triangle', 0.12, 0.1);
        break;
      case 'slingshot':
        this.playTone(360, 860, 0.11, 'triangle', 0.16);
        this.playNoise(0.08, 2800, 'highpass', 0.12);
        break;
      case 'spider':
      case 'nail':
        this.playNoise(0.14, 3400 * mod, 'highpass', 0.22);
        this.playTone(540 * mod, 210, 0.12, 'square', 0.12);
        break;
      case 'magma':
        this.playTone(140, 280, 0.26, 'sawtooth', 0.16);
        this.playNoise(0.3, 850, 'lowpass', 0.24);
        break;
      case 'mine':
      case 'dynamite':
        this.playTone(880, 880, 0.06, 'square', 0.1);
        this.playTone(1100, 1100, 0.06, 'square', 0.1, 0.1);
        break;
      case 'pistol':
        this.playNoise(0.1, 2400, 'highpass', 0.24);
        this.playTone(420, 90, 0.09, 'triangle', 0.2);
        break;
      case 'shotgun':
        this.playNoise(0.22, 1600, 'bandpass', 0.34);
        this.playTone(220, 55, 0.18, 'sawtooth', 0.24);
        break;
      case 'uzi':
        this.playNoise(0.06, 3000, 'bandpass', 0.18);
        this.playTone(520, 160, 0.05, 'square', 0.12);
        break;
      case 'minigun':
        this.playNoise(0.07, 2200, 'bandpass', 0.22);
        this.playTone(320, 110, 0.06, 'sawtooth', 0.15);
        break;
      case 'bow':
        this.playTone(620, 260, 0.15, 'triangle', 0.15);
        this.playNoise(0.14, 1800, 'highpass', 0.12);
        break;
      case 'piercer':
        this.playTone(1200, 240, 0.16, 'sawtooth', 0.16);
        this.playNoise(0.14, 3400, 'highpass', 0.2);
        break;
      case 'flame':
      case 'petrol':
        this.playNoise(0.35, 1100, 'bandpass', 0.24);
        this.playTone(220, 120, 0.22, 'sawtooth', 0.08);
        break;
      case 'darkorb':
        this.playTone(260, 90, 0.32, 'sine', 0.18);
        this.playTone(520, 180, 0.32, 'triangle', 0.1);
        break;
      case 'laser':
        this.playTone(1750 * mod, 260, 0.24, 'sawtooth', 0.16);
        this.playTone(2200 * mod, 440, 0.18, 'sine', 0.12);
        break;
      case 'lightning':
        this.playNoise(0.24, 3600, 'highpass', 0.28);
        this.playTone(900, 120, 0.2, 'sawtooth', 0.16);
        break;
      case 'frost':
        this.playTone(1046 * mod, 1568, 0.22, 'sine', 0.12);
        this.playNoise(0.18, 3200, 'highpass', 0.12);
        break;
      case 'toxin':
        this.playTone(240, 480, 0.2, 'triangle', 0.11);
        this.playNoise(0.22, 1800, 'bandpass', 0.16);
        break;
      case 'ufo':
        this.playTone(480, 820, 0.2, 'sine', 0.12);
        this.playTone(820, 480, 0.2, 'sine', 0.12, 0.18);
        break;
      case 'hammer':
        this.playTone(320, 110, 0.22, 'square', 0.15);
        this.playTone(880, 440, 0.16, 'triangle', 0.1);
        break;
      case 'firework':
        this.playTone(340, 1400, 0.34, 'sine', 0.1);
        this.playNoise(0.3, 2800, 'bandpass', 0.14);
        break;
      case 'nuke':
      case 'star':
        this.playTone(160 * mod, 56, 0.35, 'sawtooth', 0.2);
        this.playNoise(0.35, 950, 'lowpass', 0.26);
        break;
    }
  }

  public playBounceSound(profile: SoundProfile) {
    if (profile === 'sheep' || profile === 'supersheep') {
      this.playTone(380, 310, 0.12, 'sawtooth', 0.1);
    } else if (profile === 'cow') {
      this.playTone(140, 95, 0.16, 'sawtooth', 0.14);
    } else if (profile === 'bouncy' || profile === 'slingshot') {
      this.playTone(320, 740, 0.11, 'sine', 0.14);
    } else if (profile === 'brick' || profile === 'appliance') {
      this.playTone(160, 75, 0.11, 'square', 0.14);
    } else {
      this.playTone(240, 130, 0.08, 'triangle', 0.12);
    }
  }

  public playSplitSound(profile: SoundProfile) {
    if (profile === 'firework' || profile === 'star') {
      this.playNoise(0.25, 3600, 'highpass', 0.18);
      this.playTone(900, 1600, 0.1, 'sine', 0.1);
    } else {
      this.playTone(540, 220, 0.12, 'square', 0.12);
      this.playNoise(0.1, 1800, 'bandpass', 0.16);
    }
  }

  public playDrillSound() {
    this.playTone(110, 85, 0.12, 'sawtooth', 0.1);
    this.playNoise(0.1, 600, 'lowpass', 0.12);
  }

  public playWeaponExplosion(weapon: WeaponDef) {
    const scale = Math.min(1.6, Math.max(0.55, weapon.blastRadius / 45));
    const theme = weapon.explosionTheme;
    const idMod = 0.88 + ((weapon.id % 11) * 0.025);

    if (weapon.knockbackMode === 'teleport_self') {
      this.playTone(880, 1760, 0.22, 'sine', 0.16);
      this.playNoise(0.18, 2800, 'highpass', 0.14);
      return;
    }

    if (weapon.terrainAction === 'add_small' || weapon.terrainAction === 'add_medium' || weapon.terrainAction === 'add_large') {
      this.playTone(165 * idMod, 58, 0.35, 'triangle', 0.25);
      this.playNoise(0.32, 420, 'lowpass', 0.28);
      return;
    }

    if (weapon.terrainAction === 'shovel_tunnel' || weapon.terrainAction === 'mega_excavate') {
      this.playTone(125 * idMod, 34, 0.55, 'sawtooth', 0.26);
      this.playNoise(0.55, 580, 'lowpass', 0.36);
      return;
    }

    if (weapon.knockbackMode === 'pull_in') {
      this.playTone(460, 95, 0.4, 'sine', 0.24);
      this.playNoise(0.32, 1200, 'bandpass', 0.24);
      return;
    }

    if (weapon.knockbackMode === 'push_away' || weapon.knockbackMode === 'launch_up') {
      this.playTone(220 * idMod, 48, 0.38, 'triangle', 0.28);
      this.playNoise(0.34, 2100, 'bandpass', 0.3);
    }

    if (theme === 'holy') {
      this.playTone(523.25, 261.63, 0.45, 'sine', 0.16);
      this.playTone(659.25, 329.63, 0.45, 'triangle', 0.12);
      this.playNoise(0.65 * scale, 900, 'lowpass', 0.35);
      this.playTone(110, 34, 0.65, 'sine', 0.3);
      return;
    }

    if (theme === 'ice') {
      this.playNoise(0.32, 4200 * idMod, 'highpass', 0.24);
      this.playTone(1320 * idMod, 440, 0.22, 'sine', 0.14);
      this.playTone(160, 50, 0.28, 'triangle', 0.18);
      return;
    }

    if (theme === 'toxic') {
      this.playNoise(0.4, 1500 * idMod, 'bandpass', 0.24);
      this.playTone(260 * idMod, 120, 0.28, 'sawtooth', 0.14);
      return;
    }

    if (theme === 'electric') {
      this.playNoise(0.3, 3200 * idMod, 'highpass', 0.28);
      this.playTone(760 * idMod, 95, 0.26, 'sawtooth', 0.2);
      this.playTone(120, 42, 0.32, 'triangle', 0.22);
      return;
    }

    if (theme === 'void') {
      this.playTone(320 * idMod, 42, 0.48, 'sine', 0.25);
      this.playNoise(0.42, 700, 'lowpass', 0.28);
      return;
    }

    if (theme === 'nuke') {
      this.playTone(95 * idMod, 28, 0.95, 'sawtooth', 0.32);
      this.playNoise(0.95, 650, 'lowpass', 0.42);
      this.playNoise(0.5, 2400, 'bandpass', 0.2, 0.12);
      return;
    }

    if (theme === 'confetti') {
      this.playNoise(0.28, 3400, 'highpass', 0.22);
      this.playTone(720 * idMod, 1240, 0.14, 'triangle', 0.14);
      this.playTone(180, 55, 0.24, 'triangle', 0.2);
      return;
    }

    this.playTone(118 * idMod * (1.2 / scale), 28, 0.42 * scale, 'triangle', 0.3);
    this.playNoise(0.45 * scale, 780 * idMod, 'lowpass', Math.min(0.44, 0.28 * scale));
    this.playNoise(0.22 * scale, 2900, 'bandpass', Math.min(0.26, 0.16 * scale), 0.02);
    this.playNoise(0.26 * scale, 1600, 'highpass', Math.min(0.16, 0.1 * scale), 0.12);
  }
}

export const soundEngine = new SoundEngine();
