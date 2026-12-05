// Sürüş sesleri. Motor: silindir ateşlemelerinden üretilen döngü; ayrıca lastik, fren, rüzgar ve nitro katmanları.

function engineLoop(ctx, firing, seed) {
  const sr = ctx.sampleRate, seconds = 1.6;
  const len = Math.round(sr * seconds), data = new Float32Array(len);
  let n = seed;
  const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  const pattern = [1, 0.72, 0.9, 0.62, 0.97, 0.7, 0.84, 0.66]; // 8 silindirin düzensizliği
  const count = Math.round(firing * seconds), period = len / count;
  for (let k = 0; k < count; k++) {
    const start = Math.round(k * period + (rnd() - 0.5) * period * 0.05);
    const amp = pattern[k % 8] * (0.92 + rnd() * 0.16);
    const f = firing * 2.05 * (0.97 + rnd() * 0.06);
    let low = 0;
    for (let i = 0; i < Math.min(len, period * 3); i++) {
      const t = i / sr, x = t * firing;
      low += (rnd() * 2 - 1 - low) * 0.18;
      const body = Math.sin(2 * Math.PI * f * t) * Math.exp(-x * 2.6) + 0.45 * Math.sin(2 * Math.PI * f * 2.3 * t) * Math.exp(-x * 4);
      const v = amp * (body + low * 1.5 * Math.exp(-x * 5)) * Math.min(1, i / (sr * 0.0012));
      data[((start + i) % len + len) % len] += v;
    }
  }
  let mean = 0, peak = 0;
  for (const v of data) mean += v / len;
  for (let i = 0; i < len; i++) { data[i] -= mean; peak = Math.max(peak, Math.abs(data[i])); }
  for (let i = 0; i < len; i++) data[i] *= 0.85 / peak;
  const buf = ctx.createBuffer(1, len, sr);
  buf.getChannelData(0).set(data);
  return buf;
}

const GEARS = [0, 0.17, 0.32, 0.49, 0.68, 1.3];

export function buildDriveRig(ctx, out, noise) {
  const gain = (v = 0, to = out) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const loop = (buffer, to, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(); return s; };

  const engine = gain(0);
  const tone = filter('lowpass', 900, 0.8, engine);
  const bass = filter('peaking', 110, 1, tone); bass.gain.value = 6;
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(512);
  for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8); }
  shaper.curve = curve; shaper.connect(bass);
  const lowG = gain(1, shaper), highG = gain(0, shaper);
  const low = loop(engineLoop(ctx, 40, 12345), lowG);
  const high = loop(engineLoop(ctx, 100, 98765), highG);
  // emme hışırtısı
  const intakeG = gain(0, engine);
  const intakeF = filter('bandpass', 600, 0.9, intakeG);
  loop(noise, intakeF);

  // lastik çığlığı: iki dar bant + titreşim
  const skidG = gain(0);
  const s1 = filter('bandpass', 880, 11, skidG), s2 = filter('bandpass', 1340, 14, skidG);
  loop(noise, s1, 0.93); loop(noise, s2, 1.07);
  const lfo = ctx.createOscillator(); lfo.frequency.value = 13;
  const depth = ctx.createGain(); depth.gain.value = 55;
  lfo.connect(depth); depth.connect(s1.frequency); depth.connect(s2.frequency); lfo.start();
  // fren balatası sürtünmesi
  const brakeG = gain(0);
  loop(noise, filter('bandpass', 3100, 2.2, brakeG), 0.81);
  // yol uğultusu ve rüzgar
  const roadG = gain(0);
  const roadF = filter('lowpass', 300, 0.5, roadG);
  loop(noise, roadF, 0.71);
  // nitro püskürmesi
  const nitroG = gain(0);
  const nitroF = filter('bandpass', 900, 0.7, nitroG);
  loop(noise, nitroF, 1.19);

  const set = (param, v, tc = 0.06) => param.setTargetAtTime(v, ctx.currentTime, tc);

  return {
    engine,
    update({ speedRatio, throttle, drifting, nitro, brake, slip, gear }) {
      const r = Math.max(0, Math.min(1.25, speedRatio));
      let g = Math.min(gear, 4);
      while (g < 4 && r > GEARS[g + 1]) g++;
      while (g > 0 && r < GEARS[g] - 0.035) g--;
      const inGear = (r - GEARS[g]) / (GEARS[g + 1] - GEARS[g]);
      const rpm = r < 0.02 ? (throttle ? 0.3 : 0) : Math.max(0, Math.min(1, (g === 0 ? 0.08 : 0.36) + inGear * (g === 0 ? 0.85 : 0.6)));
      const firing = 34 + rpm * 128 + (nitro ? 12 : 0);
      set(low.playbackRate, firing / 40, 0.05);
      set(high.playbackRate, firing / 100, 0.05);
      const mix = Math.max(0, Math.min(1, (rpm - 0.3) / 0.5));
      set(lowG.gain, Math.cos(mix * Math.PI / 2) * 0.8);
      set(highG.gain, Math.sin(mix * Math.PI / 2) * 0.65);
      set(tone.frequency, 420 + rpm * 1500 + (throttle ? 750 : 0), 0.08);
      set(engine.gain, 0.17 + rpm * 0.1 + (throttle ? 0.09 : 0), 0.08);
      set(intakeF.frequency, 350 + rpm * 1100);
      set(intakeG.gain, throttle ? 0.1 + rpm * 0.18 : 0.02);
      const hardBrake = brake > 0 && r > 0.25;
      const squeal = drifting ? 0.9 : Math.max(Math.min(1, Math.max(0, slip - 3.5) / 7), hardBrake ? 0.4 : 0);
      set(skidG.gain, r > 0.12 ? squeal * 0.62 : 0, 0.07);
      set(brakeG.gain, brake > 0 && r > 0.04 ? 0.025 + r * 0.06 : 0, 0.04);
      set(roadF.frequency, 220 + r * 900);
      set(roadG.gain, r * r * 0.32, 0.12);
      set(nitroF.frequency, nitro ? 2100 : 700, 0.25);
      set(nitroG.gain, nitro ? 0.3 : 0, 0.09);
      return g;
    },
    silence() { for (const g of [engine, skidG, brakeG, roadG, nitroG]) set(g.gain, 0, 0.05); },
  };
}
