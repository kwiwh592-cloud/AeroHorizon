import { FlightState, SimulatorSettings } from '../types/aviation';

export class FlightAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private n1Osc1: OscillatorNode | null = null;
  private n1Osc2: OscillatorNode | null = null;
  private jetFilter: BiquadFilterNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private started = false;

  private lastCalloutFt = 9999;
  private lastWarningTime = 0;
  private wasOnGround = true;

  public init(): void {
    if (this.started) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    this.masterGain = master;

    // White/Pink noise buffer for jet exhaust & windrush
    const bufSize = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.16;
    }

    // Jet Exhaust Rumble
    const jetSrc = ctx.createBufferSource();
    jetSrc.buffer = noiseBuf;
    jetSrc.loop = true;

    const jetFilter = ctx.createBiquadFilter();
    jetFilter.type = 'lowpass';
    jetFilter.frequency.value = 180;
    this.jetFilter = jetFilter;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.001;
    this.engineGain = engineGain;

    jetSrc.connect(jetFilter);
    jetFilter.connect(engineGain);
    engineGain.connect(master);
    jetSrc.start();

    // Twin N1 Fan Spool Whine Oscillators
    const n1Gain = ctx.createGain();
    n1Gain.gain.value = 0.08;
    n1Gain.connect(engineGain);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 110;
    const osc1Filter = ctx.createBiquadFilter();
    osc1Filter.type = 'bandpass';
    osc1Filter.frequency.value = 420;
    osc1Filter.Q.value = 3.5;
    osc1.connect(osc1Filter);
    osc1Filter.connect(n1Gain);
    osc1.start();
    this.n1Osc1 = osc1;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 224;
    osc2.connect(n1Gain);
    osc2.start();
    this.n1Osc2 = osc2;

    // Aerodynamic Windrush
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 500;
    windFilter.Q.value = 0.9;
    this.windFilter = windFilter;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.001;
    this.windGain = windGain;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();

    this.started = true;
  }

  public update(state: FlightState, settings: SimulatorSettings, isInterior: boolean, nowSec: number): void {
    if (!this.started || !this.ctx || !this.masterGain || !this.engineGain || !this.windGain) return;

    const now = this.ctx.currentTime;
    const mVol = settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(mVol, now, 0.05);

    const interiorDamp = isInterior ? 0.52 : 1.0;
    const avgN1 = (state.eng1N1 + state.eng2N1) * 0.5;
    const starterOrApu = Math.max(
      state.eng1N2 * 0.22,
      state.eng2N2 * 0.22,
      state.apuN1 * 0.12,
    );
    const effectiveN1 = Math.max(avgN1, starterOrApu);
    const engActive = state.eng1Running || state.eng2Running || effectiveN1 > 1;

    if (engActive) {
      const n1Norm = effectiveN1 / 100;
      const targetEngGain = (0.04 + n1Norm * 0.42) * settings.engineVolume * interiorDamp;
      this.engineGain.gain.setTargetAtTime(targetEngGain, now, 0.08);
      this.jetFilter?.frequency.setTargetAtTime(140 + n1Norm * 650, now, 0.08);
      this.n1Osc1?.frequency.setTargetAtTime(85 + n1Norm * 310, now, 0.08);
      this.n1Osc2?.frequency.setTargetAtTime(172 + n1Norm * 620, now, 0.08);
    } else {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.15);
    }

    // Wind noise scales with IAS + gear/flaps drag
    const spdNorm = Math.min(1.2, state.iasKts / 320);
    const dragBoost = 1 + state.gearPosition * 0.3 + state.flapsActual * 0.2;
    const targetWind = Math.max(0.0001, Math.pow(spdNorm, 1.5) * 0.28 * dragBoost * interiorDamp);
    this.windGain.gain.setTargetAtTime(targetWind, now, 0.08);
    this.windFilter?.frequency.setTargetAtTime(320 + spdNorm * 1100, now, 0.08);

    // Touchdown tire thud & chirp
    if (state.onGround && !this.wasOnGround && state.groundSpeedKts > 40) {
      this.playTouchdownEffect(settings.alertsVolume);
    }
    this.wasOnGround = state.onGround;

    // Cockpit GPWS / Stall / Overspeed Alerts
    if (state.batteryOn && state.avionicsOn && settings.alertsVolume > 0.02) {
      if ((state.stallWarning || state.overspeedWarning) && nowSec - this.lastWarningTime > 1.1) {
        this.lastWarningTime = nowSec;
        this.playWarningTone(state.stallWarning ? 'stall' : 'overspeed', settings.alertsVolume);
      }

      // Radio altitude callouts on descent
      if (!state.onGround && state.verticalSpeedFpm < -120) {
        const ra = state.radioAltFt;
        for (const threshold of [500, 200, 100, 50, 30, 20, 10]) {
          if (this.lastCalloutFt > threshold && ra <= threshold) {
            this.playCalloutBeep(threshold, settings.alertsVolume);
            break;
          }
        }
        this.lastCalloutFt = ra;
      } else if (state.radioAltFt > 600) {
        this.lastCalloutFt = state.radioAltFt;
      }
    }
  }

  public playSwitchClick(volume = 0.6): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.04);
    g.gain.setValueAtTime(0.18 * volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playApDisconnectChime(volume = 0.7): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 880 : 660, now + i * 0.13);
      g.gain.setValueAtTime(0.16 * volume, now + i * 0.13);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.13 + 0.11);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.13);
      osc.stop(now + i * 0.13 + 0.12);
    }
  }

  private playWarningTone(kind: 'stall' | 'overspeed', volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(kind === 'stall' ? 540 : 1280, now);
    osc.frequency.setValueAtTime(kind === 'stall' ? 420 : 960, now + 0.12);
    g.gain.setValueAtTime(0.11 * volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  private playCalloutBeep(altFt: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(altFt <= 20 ? 920 : 720, now);
    g.gain.setValueAtTime(0.12 * volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playTouchdownEffect(volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Low thump
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.22);
    g.gain.setValueAtTime(0.45 * volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.started = false;
  }
}
