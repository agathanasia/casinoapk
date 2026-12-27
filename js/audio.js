/* Small Web Audio synthesizer: no audio files or network requests. */
(function (global) {
  'use strict';

  class AudioEngine {
    constructor() {
      const state = global.AppState ? global.AppState.get() : {};
      this.ctx = null;
      this.master = null;
      this.sfxGain = null;
      this.asmrGain = null;
      this.muted = Boolean(state.muted);
      this.sfx = state.sfx == null ? 0.8 : state.sfx;
      this.asmr = state.asmr == null ? 0.4 : state.asmr;
      this.mode = state.asmrMode || 'rain';
      this.asmrNodes = [];
      this.crashOsc = null;
      this.crashGain = null;
    }

    ensure() {
      if (!this.ctx) {
        const Context = global.AudioContext || global.webkitAudioContext;
        if (!Context) return null;
        try {
          this.ctx = new Context();
          this.master = this.ctx.createGain();
          this.sfxGain = this.ctx.createGain();
          this.asmrGain = this.ctx.createGain();
          this.master.gain.value = this.muted ? 0 : 1;
          this.sfxGain.gain.value = this.sfx;
          this.asmrGain.gain.value = this.asmr * 0.12;
          this.sfxGain.connect(this.master);
          this.asmrGain.connect(this.master);
          this.master.connect(this.ctx.destination);
          this.startAsmr();
        } catch (error) {
          this.ctx = null;
          return null;
        }
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }

    setMuted(value, activate) {
      this.muted = Boolean(value);
      if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.02);
      if (!this.muted && activate !== false) {
        this.ensure();
        this.startAsmr();
      } else if (this.muted) {
        this.stopCrashHum();
      }
    }

    setSfx(value) {
      this.sfx = Math.max(0, Math.min(1, Number(value) || 0));
      if (this.sfxGain && this.ctx) this.sfxGain.gain.setTargetAtTime(this.sfx, this.ctx.currentTime, 0.03);
    }

    setAsmr(value) {
      this.asmr = Math.max(0, Math.min(1, Number(value) || 0));
      if (this.asmrGain && this.ctx) this.asmrGain.gain.setTargetAtTime(this.asmr * 0.12, this.ctx.currentTime, 0.05);
    }

    setMode(mode) {
      this.mode = ['rain', 'pad', 'off'].includes(mode) ? mode : 'off';
      if (this.ctx) this.startAsmr();
    }

    stopAsmr() {
      this.asmrNodes.forEach(node => {
        try { if (typeof node.stop === 'function') node.stop(); } catch (error) { /* already stopped */ }
        try { node.disconnect(); } catch (error) { /* no-op */ }
      });
      this.asmrNodes = [];
    }

    startAsmr() {
      if (!this.ctx || !this.asmrGain) return;
      this.stopAsmr();
      if (this.muted || this.mode === 'off' || this.asmr <= 0) return;
      const ctx = this.ctx;
      if (this.mode === 'rain') {
        const length = ctx.sampleRate * 2;
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const channel = buffer.getChannelData(0);
        let last = 0;
        for (let i = 0; i < length; i += 1) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.02 * white) / 1.02;
          channel[i] = last * 2.5;
        }
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1800;
        const gain = ctx.createGain();
        gain.gain.value = 0.32;
        source.connect(filter); filter.connect(gain); gain.connect(this.asmrGain);
        source.start();
        this.asmrNodes.push(source, filter, gain);
      } else {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass'; filter.frequency.value = 700;
        filter.connect(this.asmrGain);
        this.asmrNodes.push(filter);
        [110, 164.81, 220].forEach((frequency, index) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine'; osc.frequency.value = frequency;
          gain.gain.value = index === 0 ? 0.12 : 0.055;
          osc.connect(gain); gain.connect(filter);
          osc.start();
          this.asmrNodes.push(osc, gain);
        });
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.08; lfoGain.gain.value = 0.025;
        lfo.connect(lfoGain); lfoGain.connect(filter.frequency);
        lfo.start();
        this.asmrNodes.push(lfo, lfoGain);
      }
    }

    tone(frequency, duration, type, volume, delay, endFrequency) {
      const ctx = this.ensure();
      if (!ctx || this.muted || this.sfx <= 0) return;
      const start = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, frequency), start);
      if (endFrequency) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
      const level = Math.max(0.0001, (volume == null ? 0.12 : volume));
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(level, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain); gain.connect(this.sfxGain);
      osc.start(start); osc.stop(start + duration + 0.03);
    }

    noise(duration, volume, frequency) {
      const ctx = this.ensure();
      if (!ctx || this.muted || this.sfx <= 0) return;
      const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) channel[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = ctx.createBufferSource(); source.buffer = buffer;
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = frequency || 1200;
      const gain = ctx.createGain(); gain.gain.value = volume == null ? 0.08 : volume;
      source.connect(filter); filter.connect(gain); gain.connect(this.sfxGain);
      source.start();
    }

    click() { this.tone(520, 0.055, 'triangle', 0.07, 0, 340); }
    tap() { this.tone(740, 0.07, 'sine', 0.06, 0, 980); }
    tick() { this.tone(1100 + Math.random() * 250, 0.035, 'square', 0.025, 0, 700); }
    slot() { this.tone(180 + Math.random() * 80, 0.045, 'triangle', 0.055, 0, 120); }
    coin() { this.tone(880, 0.12, 'sine', 0.08); this.tone(1320, 0.16, 'sine', 0.05, 0.06); }
    dice() { this.noise(0.09, 0.07, 900); this.tone(240, 0.08, 'triangle', 0.05); }
    gem() { this.tone(1568, 0.22, 'sine', 0.075); this.tone(2093, 0.28, 'sine', 0.045, 0.035); }
    mine() { this.noise(0.32, 0.16, 240); this.tone(90, 0.35, 'sawtooth', 0.09, 0, 42); }
    lose() { this.tone(220, 0.22, 'triangle', 0.07, 0, 130); }
    cash() { [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.25, 'sine', 0.065, i * 0.07)); }
    win() { [392, 523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.38, 'sine', 0.075, i * 0.075)); }

    startCrashHum() {
      const ctx = this.ensure();
      if (!ctx || this.muted || this.sfx <= 0 || this.crashOsc) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = 90;
      gain.gain.value = 0.018;
      osc.connect(gain); gain.connect(this.sfxGain); osc.start();
      this.crashOsc = osc; this.crashGain = gain;
    }

    updateCrashHum(multiplier) {
      if (!this.ctx || !this.crashOsc) return;
      this.crashOsc.frequency.setTargetAtTime(90 + Math.min(220, multiplier * 18), this.ctx.currentTime, 0.08);
      if (this.crashGain) this.crashGain.gain.setTargetAtTime(0.018 + Math.min(0.025, multiplier * 0.002), this.ctx.currentTime, 0.1);
    }

    stopCrashHum() {
      if (!this.ctx || !this.crashOsc) return;
      const osc = this.crashOsc; const gain = this.crashGain;
      this.crashOsc = null; this.crashGain = null;
      try {
        gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
        osc.stop(this.ctx.currentTime + 0.25);
      } catch (error) { /* no-op */ }
    }

    crashStart() { this.startCrashHum(); this.tone(160, 0.18, 'sine', 0.05, 0, 260); }
    crashStop() { this.stopCrashHum(); this.tone(130, 0.4, 'sawtooth', 0.08, 0, 45); this.noise(0.25, 0.08, 300); }
  }

  global.AudioEngine = new AudioEngine();
})(typeof window !== 'undefined' ? window : globalThis);
