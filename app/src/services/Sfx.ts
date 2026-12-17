/**
 * Synthesised WebAudio SFX (no audio files). The context starts only after a user
 * gesture (CrazyGames rule) and is suspended while the tab is hidden.
 */
export type SfxName = 'spike' | 'perfect' | 'receive' | 'set' | 'hit' | 'whiff' | 'net' | 'point' | 'lose' | 'jump' | 'serve' | 'click' | 'block' | 'land';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let volume = 0.7;
let hooked = false;
let muted = false;

const unlock = (): void => {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
  }
  if (ctx.state === 'suspended' && !document.hidden) void ctx.resume();
  for (const fn of unlockListeners.splice(0)) fn(ctx);
};

const unlockListeners: Array<(ctx: AudioContext) => void> = [];

/** The shared AudioContext once a gesture created it; else queues `fn` for that moment. */
export const withAudio = (fn: (ctx: AudioContext) => void): void => {
  hook();
  if (ctx) fn(ctx);
  else unlockListeners.push(fn);
};

const hook = (): void => {
  if (hooked) return;
  hooked = true;
  for (const type of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(type, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  });
};

/** 0..100 from settings. */
export const setSfxVolume = (value: number): void => {
  hook();
  volume = Math.max(0, Math.min(1, value / 100));
  if (master) master.gain.value = muted ? 0 : volume;
};

const tone = (type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0): void => {
  if (!ctx || !master) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
};

const hiss = (dur: number, gain: number, freq: number, q = 1, delay = 0, type: BiquadFilterType = 'bandpass'): void => {
  if (!ctx || !master || !noise) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.02);
};

/** Hard mute (ads, platform muteAudio); volume settings are kept. */
export const setSfxMuted = (value: boolean): void => {
  muted = value;
  if (master) master.gain.value = muted ? 0 : volume;
};

export const playSfx = (name: SfxName): void => {
  hook();
  if (!ctx || ctx.state !== 'running' || volume <= 0 || muted) return;
  switch (name) {
    case 'spike':
      hiss(0.09, 0.9, 2400, 0.8);
      tone('square', 220, 70, 0.12, 0.35);
      break;
    case 'perfect':
      hiss(0.16, 1.0, 3000, 0.6);
      tone('sawtooth', 160, 40, 0.35, 0.5);
      tone('sine', 90, 30, 0.45, 0.8);
      tone('square', 880, 1760, 0.18, 0.12, 0.05);
      break;
    case 'receive':
      tone('sine', 300, 140, 0.1, 0.5);
      hiss(0.05, 0.4, 900, 1.5);
      break;
    case 'set':
      tone('sine', 520, 380, 0.08, 0.35);
      break;
    case 'hit':
      tone('triangle', 260, 120, 0.09, 0.45);
      hiss(0.04, 0.3, 1400, 1);
      break;
    case 'block':
      tone('square', 140, 60, 0.12, 0.4);
      hiss(0.08, 0.6, 1800, 0.7);
      break;
    case 'whiff':
      hiss(0.14, 0.35, 1200, 2.5, 0, 'highpass');
      break;
    case 'net':
      tone('triangle', 110, 70, 0.2, 0.4);
      hiss(0.15, 0.25, 600, 3);
      break;
    case 'point':
      tone('square', 660, 660, 0.09, 0.18);
      tone('square', 990, 990, 0.14, 0.18, 0.09);
      break;
    case 'lose':
      tone('square', 330, 300, 0.12, 0.15);
      tone('square', 220, 200, 0.2, 0.15, 0.12);
      break;
    case 'jump':
      tone('sine', 200, 420, 0.08, 0.15);
      break;
    case 'land':
      hiss(0.05, 0.2, 500, 1);
      break;
    case 'serve':
      tone('triangle', 300, 150, 0.1, 0.45);
      hiss(0.06, 0.5, 2000, 1);
      break;
    case 'click':
      tone('square', 900, 700, 0.04, 0.12);
      break;
    default:
      break;
  }
};
