// Audio — WebAudio synth: engine hum, wind, chimes. Silent until first gesture.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.eng = null;
    this.engGain = null;
    this.windGain = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.eng = this.ctx.createOscillator();
      this.eng.type = 'sawtooth';
      this.eng.frequency.value = 60;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      this.engGain = this.ctx.createGain();
      this.engGain.gain.value = 0;
      this.eng.connect(lp);
      lp.connect(this.engGain);
      this.engGain.connect(this.master);
      this.eng.start();
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      const wind = this.ctx.createBufferSource();
      wind.buffer = buf;
      wind.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 520;
      bp.Q.value = 0.6;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      wind.connect(bp);
      bp.connect(this.windGain);
      this.windGain.connect(this.master);
      wind.start();
    } catch (e) {
      this.ctx = null;
    }
  }

  update(throttle, speed, flying) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.eng.frequency.setTargetAtTime(50 + throttle * 90 + speed * 0.4, t, 0.1);
    this.engGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.09 : 0, t, 0.2);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.16, speed * 0.0016) : 0, t, 0.2);
  }

  blip(freq, dur, type, vol) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const gn = this.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    gn.gain.setValueAtTime(vol || 0.25, this.ctx.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    o.connect(gn);
    gn.connect(this.master);
    o.start();
    o.stop(this.ctx.currentTime + dur);
  }

  chime() {
    this.blip(880, 0.35, 'sine', 0.3);
    setTimeout(() => this.blip(1318, 0.4, 'sine', 0.25), 90);
  }

  thud() {
    this.blip(70, 0.4, 'sine', 0.5);
  }

  warn() {
    this.blip(440, 0.15, 'square', 0.12);
  }
}
