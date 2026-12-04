export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.enabled = true;
    this.musicEnabled = true;
    this.started = false;
    this.noiseBuffer = null;
    this.musicGain = null;
    this.musicMode = null;
    this.musicTimer = null;
    this.musicStep = 0;
  }

  init() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.7 : 0;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.0001;
    this.musicGain.connect(this.master);
    this.noiseBuffer = this.createNoiseBuffer();
  }

  createNoiseBuffer() {
    if (!this.ctx) return null;
    const size = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  async resume() {
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      try { await this.ctx.resume(); } catch {}
    }
    this.started = true;
    if (this.musicMode) this.startMusic(this.musicMode);
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.7 : 0, this.ctx.currentTime, 0.05);
    }
  }

  setMusicEnabled(on) {
    this.musicEnabled = !!on;
    if (!this.musicEnabled) this.stopMusic();
    else if (this.musicMode) this.startMusic(this.musicMode);
  }

  ensureEngine() {
    if (!this.ctx || !this.master || this.engineGain) return;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0001;
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 500;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.detune.value = 8;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.18;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(g2); g2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  updateEngine(speedRatio, throttle, drifting, nitro) {
    if (!this.enabled || !this.ctx || !this.started) return;
    this.ensureEngine();
    if (!this.engineGain) return;
    const t = this.ctx.currentTime;
    const base = 55 + speedRatio * 180 + throttle * 40 + (nitro ? 60 : 0);
    this.engineOsc.frequency.setTargetAtTime(base, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(base * 0.5, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(400 + speedRatio * 2200 + (nitro ? 800 : 0), t, 0.08);
    const vol = 0.03 + speedRatio * 0.07 + throttle * 0.04 + (drifting ? 0.015 : 0);
    this.engineGain.gain.setTargetAtTime(vol, t, 0.08);
  }

  stopEngine() {
    if (!this.engineGain || !this.ctx) return;
    this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.1);
  }

  playNoise({ duration=0.2, freq=800, type='bandpass', gain=0.2, sweep=0.5 }) {
    if (!this.enabled || !this.ctx || !this.started || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, this.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, freq * sweep), this.ctx.currentTime + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start();
    src.stop(this.ctx.currentTime + duration);
  }

  playCollision(strength=1) {
    const s = Math.max(0.2, Math.min(1.5, strength));
    this.playNoise({ duration: 0.18 + s * 0.08, freq: 220, type: 'lowpass', gain: 0.18 * s, sweep: 0.3 });
    if (!this.enabled || !this.ctx || !this.started) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120 + s * 40, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, this.ctx.currentTime + 0.2);
    g.gain.setValueAtTime(0.12 * s, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.22);
    osc.connect(g); g.connect(this.master);
    osc.start(); osc.stop(this.ctx.currentTime + 0.23);
  }

  playSkid(intensity=1) {
    const i = Math.max(0.1, Math.min(1, intensity));
    this.playNoise({ duration: 0.08, freq: 1800, type: 'highpass', gain: 0.025 * i, sweep: 0.8 });
  }

  playUi() {
    if (!this.enabled || !this.ctx || !this.started) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.07);
    g.gain.setValueAtTime(0.04, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.09);
    osc.connect(g); g.connect(this.master);
    osc.start(); osc.stop(this.ctx.currentTime + 0.1);
  }

  playReward() {
    if (!this.enabled || !this.ctx || !this.started) return;
    [523, 659, 784].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const t = this.ctx.currentTime + i * 0.07;
      osc.type = 'sine'; osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.23);
    });
  }

  _musicNote(freq, start, dur, gain=0.03, type='triangle') {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(gain, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g); g.connect(this.musicGain);
    osc.start(start); osc.stop(start + dur + 0.02);
  }

  startMusic(mode='menu') {
    if (this.musicMode === mode && this.musicTimer && this.enabled && this.musicEnabled && this.started) return;
    this.musicMode = mode;
    if (!this.enabled || !this.musicEnabled || !this.ctx || !this.started) return;
    if (!this.musicGain) this.init();
    if (!this.ctx || !this.musicGain) return;
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicStep = 0;
    const bpm = mode === 'race' ? 136 : 96;
    const stepDur = 60 / bpm / 2; // 8th notes
    const menuLead = [220, 262, 330, 262, 349, 330, 262, 196, 220, 262, 330, 392, 330, 262, 294, 262];
    const menuBass = [110, 110, 131, 131, 98, 98, 131, 131];
    const raceLead = [330, 330, 392, 440, 392, 330, 294, 330, 440, 440, 523, 440, 392, 330, 294, 262];
    const raceBass = [165, 165, 165, 165, 196, 196, 196, 196, 220, 220, 220, 220, 196, 196, 165, 165];
    const lead = mode === 'race' ? raceLead : menuLead;
    const bass = mode === 'race' ? raceBass : menuBass;
    const leadGain = mode === 'race' ? 0.028 : 0.022;
    const bassGain = mode === 'race' ? 0.03 : 0.024;
    this.musicGain.gain.setTargetAtTime(mode === 'race' ? 0.22 : 0.18, this.ctx.currentTime, 0.08);
    const tick = () => {
      if (!this.enabled || !this.musicEnabled || !this.ctx || !this.started) return;
      const t0 = this.ctx.currentTime + 0.02;
      const i = this.musicStep;
      const lf = lead[i % lead.length];
      const bf = bass[i % bass.length];
      this._musicNote(lf, t0, stepDur * 0.9, leadGain, mode === 'race' ? 'sawtooth' : 'triangle');
      if (i % 2 === 0) this._musicNote(bf, t0, stepDur * 1.8, bassGain, 'triangle');
      if (mode === 'race' && i % 4 === 0) this.playNoise({ duration: 0.04, freq: 2200, type: 'highpass', gain: 0.01, sweep: 0.6 });
      this.musicStep = (i + 1) % 64;
    };
    tick();
    this.musicTimer = setInterval(tick, stepDur * 1000);
  }

  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
  }
}
