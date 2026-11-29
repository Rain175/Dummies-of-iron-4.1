// Sound effects, synthesised with the Web Audio API so no sound files are needed.
// The browser only allows audio after a click, so the context is made on the first play.

const TONES = {
  march:      [[220, 0.12, "sawtooth", 0.05, 0.0]],
  ship:       [[110, 0.5, "sine", 0.08, 0.0], [165, 0.5, "sine", 0.05, 0.1]],
  win:        [[523, 0.12, "triangle", 0.2, 0], [784, 0.2, "triangle", 0.2, 0.1]],
  lose:       [[196, 0.25, "square", 0.12, 0], [147, 0.35, "square", 0.12, 0.15]],
  riot:       [[90, 0.45, "sawtooth", 0.18, 0], [70, 0.45, "sawtooth", 0.15, 0.2]],
  propaganda: [[660, 0.1, "square", 0.08, 0], [880, 0.1, "square", 0.08, 0.1], [1040, 0.2, "square", 0.08, 0.2]],
  surrender:  [[330, 0.4, "triangle", 0.18, 0], [262, 0.5, "triangle", 0.18, 0.3], [196, 0.8, "triangle", 0.18, 0.6]],
  stage:      [[392, 0.2, "triangle", 0.2, 0], [523, 0.2, "triangle", 0.2, 0.2], [659, 0.4, "triangle", 0.2, 0.4]],
  event:      [[740, 0.15, "sine", 0.12, 0], [622, 0.25, "sine", 0.12, 0.15]],
};

export class Sound {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }
  ensure() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      return this.ctx;
    } catch (_) {
      return null;
    }
  }
  play(name) {
    if (!this.enabled) return;
    const tones = TONES[name];
    if (!tones) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    for (const [freq, dur, type, vol, delay] of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + delay);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + delay + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + delay);
      osc.stop(t0 + delay + dur + 0.05);
    }
  }
}
