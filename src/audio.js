// Tiny synthesized sound engine (no audio files = zero download size).
let ctx = null, master = null;
const mute = { user: false, sdk: false, ad: false };
const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

function level() { return mute.user || mute.sdk || mute.ad ? 0 : 0.55; }
function apply() { if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.03); }

export const Audio = {
  unlock() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain();
        master.gain.value = level();
        master.connect(ctx.destination);
      }
      if (ctx.state !== 'running') ctx.resume();
    } catch (e) { /* no audio */ }
  },
  setMute(kind, v) { mute[kind] = v; apply(); },
  get userMuted() { return mute.user; },
  get silent() { return level() === 0; },

  tone(freq, t, dur, type = 'sine', vol = 0.2, attack = 0.005) {
    if (!ctx || level() === 0) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    const t0 = ctx.currentTime + t;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  },
  tap(i = 0) {
    const f = PENTA[Math.abs(i) % 6];
    this.tone(f, 0, 0.18, 'triangle', 0.16);
    this.tone(f * 2, 0, 0.08, 'sine', 0.05);
  },
  bell(i = 0) {
    const f = PENTA[4 + (Math.abs(i) % 5)];
    this.tone(f, 0, 0.9, 'sine', 0.16, 0.01);
    this.tone(f * 2.01, 0, 0.5, 'sine', 0.05, 0.01);
    this.tone(f * 3, 0, 0.25, 'sine', 0.02, 0.01);
  },
  win() {
    [0, 2, 4, 5, 7, 9].forEach((n, i) => {
      const f = PENTA[n % PENTA.length];
      this.tone(f, i * 0.09, 1.1, 'sine', 0.14, 0.01);
      this.tone(f * 2, i * 0.09, 0.5, 'triangle', 0.04, 0.01);
    });
  },
  click() { this.tone(660, 0, 0.07, 'square', 0.04); },
  hint() { [5, 7, 9].forEach((n, i) => this.tone(PENTA[n], i * 0.07, 0.4, 'sine', 0.12)); },
  star(i) { this.tone(PENTA[5 + i] * 1, 0, 0.35, 'triangle', 0.12); },
};

// iOS: AudioContext is interrupted after backgrounding; resume on a user gesture.
for (const ev of ['touchend', 'pointerdown', 'keydown']) {
  document.addEventListener(ev, () => { if (ctx && ctx.state !== 'running') ctx.resume(); }, true);
}
