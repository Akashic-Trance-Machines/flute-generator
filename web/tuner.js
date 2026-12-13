// Microphone tuner: pitch (McLeod pitch method) and the strength of each harmonic.
// The analysis functions are pure so the self test can check them on synthetic sound.

/**
 * Fundamental frequency of a block of samples, or null when there is no clear pitch.
 * McLeod's normalised square difference function with parabolic peak interpolation.
 * @returns {freq, clarity} clarity 0..1 (1 = perfectly periodic)
 */
export function detectPitch(buf, sampleRate, minF = 55, maxF = 2600) {
  const n = buf.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += buf[i];
  mean /= n;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = buf[i] - mean;
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / minF));
  const minLag = Math.max(2, Math.floor(sampleRate / maxF));
  const W = n - maxLag;
  const nsdf = new Float32Array(maxLag + 2);
  for (let tau = 0; tau <= maxLag + 1 && tau + W <= n; tau++) {
    let acf = 0;
    let m = 0;
    for (let i = 0; i < W; i++) {
      const a = x[i];
      const b = x[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }
  // Key maxima: the highest point of each positive lobe after the first zero crossing.
  const peaks = [];
  let tau = 1;
  while (tau < maxLag && nsdf[tau] > 0) tau++; // leave the lobe round lag 0
  while (tau < maxLag) {
    while (tau < maxLag && nsdf[tau] <= 0) tau++;
    let best = tau;
    while (tau < maxLag && nsdf[tau] > 0) {
      if (nsdf[tau] > nsdf[best]) best = tau;
      tau++;
    }
    if (best >= minLag && best < maxLag) peaks.push(best);
  }
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map((p) => nsdf[p]));
  const pick = peaks.find((p) => nsdf[p] >= 0.9 * top);
  const a = nsdf[pick - 1];
  const b = nsdf[pick];
  const c = nsdf[pick + 1];
  const den = a - 2 * b + c;
  const shift = den !== 0 ? (0.5 * (a - c)) / den : 0;
  const lag = pick + Math.max(-0.5, Math.min(0.5, shift));
  return { freq: sampleRate / lag, clarity: b - 0.25 * (a - c) * shift };
}

/**
 * Level of harmonics 1..count of f0 in a dB spectrum (bin k = k * sampleRate / fftSize).
 * @returns [{n, freq, db, rel, cents, present}] rel = dB against the fundamental,
 *          cents = how far the peak sits from n × f0, present = clearly above the noise
 */
export function harmonics(spectrumDb, sampleRate, fftSize, f0, count = 10) {
  const binHz = sampleRate / fftSize;
  const out = [];
  for (let n = 1; n <= count; n++) {
    const f = n * f0;
    if (f > sampleRate / 2 - 4 * binHz) break;
    const span = Math.max(2, Math.round((f * 0.03) / binHz));
    const c = Math.round(f / binHz);
    let best = c;
    for (let k = Math.max(1, c - span); k <= Math.min(spectrumDb.length - 2, c + span); k++) if (spectrumDb[k] > spectrumDb[best]) best = k;
    const a = spectrumDb[best - 1];
    const b = spectrumDb[best];
    const d = spectrumDb[best + 1];
    const den = a - 2 * b + d;
    const shift = den !== 0 ? (0.5 * (a - d)) / den : 0;
    const freq = (best + Math.max(-0.5, Math.min(0.5, shift))) * binHz;
    out.push({ n, freq, db: b - 0.25 * (a - d) * shift, cents: 1200 * Math.log2(freq / f) });
  }
  const ref = out[0]?.db ?? 0;
  for (const h of out) {
    h.rel = h.db - ref;
    h.present = h.n === 1 || (h.rel > -60 && h.db > -105);
  }
  return out;
}

/** Microphone input with a rolling analysis, handed to `onFrame` about 20 times a second. */
export class Tuner {
  constructor(onFrame) {
    this.onFrame = onFrame;
    this.ctx = null;
    this.timer = null;
  }

  get running() {
    return !!this.ctx;
  }

  /** Start listening. `test` = {freq, partials} plays a synthetic tone instead (for checking). */
  async start(test = null) {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 16384; // ~3 Hz per bin at 48 kHz: harmonics of low notes stay apart
    analyser.smoothingTimeConstant = 0.5;
    this.analyser = analyser;
    if (test) {
      const gain = ctx.createGain();
      gain.gain.value = 0.2;
      gain.connect(analyser);
      this.oscs = (test.partials || [1, 0.4, 0.15, 0.08]).map((amp, i) => {
        const o = ctx.createOscillator();
        o.frequency.value = test.freq * (i + 1);
        const g = ctx.createGain();
        g.gain.value = amp;
        o.connect(g).connect(gain);
        o.start();
        return o;
      });
    } else {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      } catch (err) {
        ctx.close();
        this.ctx = null;
        throw err;
      }
      ctx.createMediaStreamSource(this.stream).connect(analyser);
    }
    if (ctx.state === 'suspended') await ctx.resume();
    const time = new Float32Array(4096);
    const spec = new Float32Array(analyser.frequencyBinCount);
    this.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(time);
      analyser.getFloatFrequencyData(spec);
      let sum = 0;
      for (let i = 0; i < time.length; i++) sum += time[i] * time[i];
      const rms = Math.sqrt(sum / time.length);
      const level = 20 * Math.log10(rms + 1e-9);
      let pitch = level > -55 ? detectPitch(time, ctx.sampleRate) : null;
      if (pitch && pitch.clarity < 0.75) pitch = null;
      const harm = pitch ? harmonics(spec, ctx.sampleRate, analyser.fftSize, pitch.freq) : [];
      this.onFrame({ level, pitch, harmonics: harm, spectrum: spec, sampleRate: ctx.sampleRate, fftSize: analyser.fftSize, time: performance.now() });
    }, 50);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    for (const o of this.oscs || []) o.stop();
    this.oscs = null;
    for (const t of this.stream?.getTracks() || []) t.stop();
    this.stream = null;
    this.ctx?.close();
    this.ctx = null;
  }
}
