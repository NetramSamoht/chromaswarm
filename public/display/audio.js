// Audio analysis. Produces the small, stable feature set that visuals consume.
// Source is either the microphone (music in the room) or a local audio file.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.freq = null;
    this.prevFlux = 0;
    this.fluxAvg = 0;
    this.beat = 0;
    this.prevSpectrum = null;
    this.out = { level: 0, bass: 0, mid: 0, high: 0, beat: 0, onset: false };
  }

  get active() { return !!this.analyser; }

  async _prepare() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.6;
      this.freq = new Uint8Array(this.analyser.frequencyBinCount);
      this.prevSpectrum = new Float32Array(this.analyser.frequencyBinCount);
    }
  }

  async useMicrophone() {
    await this._prepare();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    this._connect(this.ctx.createMediaStreamSource(stream));
    return 'Mikrofon';
  }

  async useFile(file) {
    await this._prepare();
    const el = new Audio(URL.createObjectURL(file));
    el.loop = true;
    el.crossOrigin = 'anonymous';
    const src = this.ctx.createMediaElementSource(el);
    src.connect(this.ctx.destination); // so you can actually hear it
    this._connect(src);
    await el.play();
    this.element = el;
    return file.name;
  }

  _connect(node) {
    if (this.source) try { this.source.disconnect(this.analyser); } catch {}
    this.source = node;
    node.connect(this.analyser);
  }

  // Silent fallback so the visual still breathes with no audio at all.
  _idle(time) {
    const o = this.out;
    o.level = 0.35 + 0.15 * Math.sin(time * 0.7);
    o.bass = 0.4 + 0.35 * Math.sin(time * 1.9);
    o.mid = 0.3 + 0.2 * Math.sin(time * 1.3 + 1);
    o.high = 0.25 + 0.2 * Math.sin(time * 2.7 + 2);
    const phase = (time * 2) % 1;          // steady 120 bpm
    o.onset = phase < 0.02 && this.beat < 0.5;
    this.beat = o.onset ? 1 : this.beat * 0.92;
    o.beat = this.beat;
    return o;
  }

  sample(time) {
    if (!this.analyser) return this._idle(time);

    this.analyser.getByteFrequencyData(this.freq);
    const n = this.freq.length;
    const band = (a, b) => {
      let s = 0;
      const from = Math.floor(a * n), to = Math.floor(b * n);
      for (let i = from; i < to; i++) s += this.freq[i];
      return s / ((to - from) * 255);
    };

    const o = this.out;
    o.bass = band(0.00, 0.06);
    o.mid  = band(0.06, 0.25);
    o.high = band(0.25, 0.70);
    o.level = band(0.00, 0.70);

    // Spectral flux over the low half -> onset detection.
    let flux = 0;
    const half = Math.floor(n * 0.25);
    for (let i = 0; i < half; i++) {
      const v = this.freq[i] / 255;
      const d = v - this.prevSpectrum[i];
      if (d > 0) flux += d;
      this.prevSpectrum[i] = v;
    }
    flux /= half;
    this.fluxAvg = this.fluxAvg * 0.96 + flux * 0.04;

    const isOnset = flux > this.fluxAvg * 1.6 + 0.004 && this.beat < 0.55;
    this.beat = isOnset ? 1 : this.beat * 0.90;
    o.onset = isOnset;
    o.beat = this.beat;
    return o;
  }
}
