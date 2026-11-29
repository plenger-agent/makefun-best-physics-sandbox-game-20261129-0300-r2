// Synthesized yard sounds: no audio files, everything is oscillators
// and filtered noise shaped in code, so the game stays a folder of
// static files with no network request and no borrowed samples.
//
// The vocabulary is small on purpose: a thud whose weight follows the
// impact, a wooden knock, a glass tinkle, a snap when a joint gives way,
// a deep boom for bombs, a rising whistle-fanfare when a challenge is
// won. A browser only lets audio start after a gesture, so the context
// wakes on the first pointer press and every call before that is a
// quiet no-op.

export class YardAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.lastThud = 0;
  }

  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  /** A burst of filtered noise: the raw material of thuds and booms. */
  noise(duration, filterFreq, gain, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    source.connect(filter).connect(g).connect(this.master);
    source.start(t);
  }

  /** A short pitched blip with a falling envelope. */
  tone(freqFrom, freqTo, duration, gain, type = 'sine', when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Impact sound, throttled so a collapsing tower does not clip. */
  impact(speed, materialKey) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastThud < 45) return;
    this.lastThud = now;
    const weight = Math.min(1, speed / 700);
    if (materialKey === 'glass') {
      this.tone(2100 + speed, 1400, 0.12, 0.12 * weight + 0.03, 'triangle');
      this.noise(0.08, 5200, 0.1 * weight);
    } else if (materialKey === 'steel' || materialKey === 'gold') {
      this.tone(320 + speed * 0.2, 190, 0.16, 0.14 * weight + 0.02, 'square');
      this.noise(0.06, 2600, 0.08 * weight);
    } else {
      this.noise(0.13, 320 + weight * 300, 0.28 * weight + 0.04);
      this.tone(120, 55, 0.13, 0.2 * weight, 'sine');
    }
  }

  shatter() {
    this.tone(2600, 900, 0.22, 0.12, 'triangle');
    this.tone(3400, 1500, 0.18, 0.08, 'triangle', 0.03);
    this.noise(0.2, 6000, 0.12);
  }

  snap() {
    this.noise(0.07, 1800, 0.22);
    this.tone(240, 70, 0.09, 0.16, 'sawtooth');
  }

  boom() {
    this.noise(0.7, 220, 0.7);
    this.tone(90, 30, 0.65, 0.5, 'sine');
  }

  pop() {
    this.tone(500, 900, 0.08, 0.12, 'sine');
  }

  /** Three rising notes: the yard's little victory jingle. */
  fanfare() {
    this.tone(523, 523, 0.14, 0.16, 'triangle');
    this.tone(659, 659, 0.14, 0.16, 'triangle', 0.12);
    this.tone(784, 784, 0.3, 0.2, 'triangle', 0.24);
  }
}
