// Tiny synthesized sound: no audio files, everything is oscillators and
// filtered noise made on the first user gesture. Engine hum tracks speed,
// pickups chime, boosts whoosh, the countdown beeps and the finish plays
// a short original fanfare. M toggles mute.

let ctx = null;
let engineOsc = null;
let engineGain = null;
export let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
  } catch { ctx = null; }
}

export function toggleMute() {
  muted = !muted;
  if (engineGain) engineGain.gain.value = 0;
  return muted;
}

export function engineSound(speedRatio, racing) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, t, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.028 + speedRatio * 0.03 : 0, t, 0.1);
}

function tone(freq, dur, type = 'sine', vol = 0.12, delay = 0, slideTo = null) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  countdown(final) { tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.08); },
  pickup() { tone(660, 0.12, 'sine', 0.12); tone(990, 0.16, 'sine', 0.12, 0.08); },
  boost() { tone(220, 0.45, 'sawtooth', 0.07, 0, 880); },
  snowball() { tone(1200, 0.25, 'sine', 0.08, 0, 300); },
  spin() { tone(500, 0.5, 'triangle', 0.12, 0, 120); },
  shield() { tone(520, 0.3, 'sine', 0.1, 0, 780); },
  lap() { tone(784, 0.14, 'square', 0.07); tone(1046, 0.22, 'square', 0.07, 0.12); },
  finish() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.13, i * 0.16)); },
};
