import { withAudio } from './Sfx';

/**
 * Synthesised chiptune loops (no audio files): a lookahead step sequencer on the
 * shared AudioContext. Starts only after a user gesture; pauses with the tab
 * (the context is suspended while hidden). Volume comes from settings.music.
 */
export type Track = 'title' | 'match' | 'none';

interface Song {
  bpm: number;
  /** Bass root (MIDI) per bar; chord tones per bar for the arpeggio/lead. */
  bass: number[];
  chords: number[][];
  /** 16 steps per bar: lead note index into the chord (+12 = octave up), -1 = rest. */
  lead: number[];
  drums: boolean;
}

const SONGS: Record<Exclude<Track, 'none'>, Song> = {
  title: {
    bpm: 108,
    bass: [45, 41, 48, 43],
    chords: [[69, 72, 76], [65, 69, 72], [67, 72, 76], [67, 71, 74]],
    lead: [0, -1, 1, -1, 2, -1, 1, -1, 0, -1, 1, -1, 2, -1, 14, -1],
    drums: false,
  },
  match: {
    bpm: 132,
    bass: [45, 41, 48, 43],
    chords: [[69, 72, 76], [65, 69, 72], [67, 72, 76], [67, 71, 74]],
    lead: [12, -1, 2, 12, -1, 1, 2, -1, 14, -1, 13, 12, -1, 2, 1, -1],
    drums: true,
  },
};

const LOOKAHEAD = 0.12;
const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12);

let volume = 0.7;
let muted = false;
let current: Track = 'none';
let gain: GainNode | null = null;
let noise: AudioBuffer | null = null;
let timer: number | null = null;
let step = 0;
let nextTime = 0;

const note = (ctx: AudioContext, out: AudioNode, type: OscillatorType, freq: number, t: number, dur: number, level: number): void => {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.02);
};

const hit = (ctx: AudioContext, out: AudioNode, t: number, dur: number, level: number, freq: number, type: BiquadFilterType): void => {
  if (!noise) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + dur + 0.02);
};

const kick = (ctx: AudioContext, out: AudioNode, t: number): void => {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.frequency.setValueAtTime(140, t);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(0.9, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + 0.2);
};

/** Schedules one 16th-note step of the song at time t. */
const playStep = (ctx: AudioContext, out: AudioNode, song: Song, s: number, t: number, len: number): void => {
  const bar = Math.floor(s / 16) % song.bass.length;
  const pos = s % 16;
  const chord = song.chords[bar];
  if (pos % 2 === 0) note(ctx, out, 'triangle', midi(song.bass[bar] + (pos % 8 === 4 ? 12 : 0)), t, len * 1.6, 0.42);
  const lead = song.lead[pos];
  if (lead >= 0) {
    const tone = chord[lead % 12] + (lead >= 12 ? 12 : 0);
    note(ctx, out, 'square', midi(tone), t, len * (song.drums ? 0.9 : 1.8), song.drums ? 0.07 : 0.09);
  }
  if (!song.drums) {
    // Soft arpeggio pad for the menu.
    if (pos % 4 === 2) note(ctx, out, 'sine', midi(chord[(pos / 4) % 3 | 0] - 12), t, len * 3, 0.15);
    return;
  }
  if (pos % 4 === 0) kick(ctx, out, t);
  if (pos === 4 || pos === 12) hit(ctx, out, t, 0.12, 0.35, 1800, 'bandpass');
  if (pos % 2 === 1) hit(ctx, out, t, 0.03, 0.12, 7000, 'highpass');
};

const stopTimer = (): void => {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
};

const start = (ctx: AudioContext, track: Exclude<Track, 'none'>): void => {
  if (!gain) {
    gain = ctx.createGain();
    gain.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 7654321;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
  }
  gain.gain.value = muted ? 0 : volume * 0.35;
  const song = SONGS[track];
  const len = 60 / song.bpm / 4;
  const out = gain;
  stopTimer();
  step = 0;
  nextTime = ctx.currentTime + 0.05;
  timer = window.setInterval(() => {
    if (current !== track || ctx.state !== 'running') return;
    // A throttled timer must not burst-schedule old steps.
    if (nextTime < ctx.currentTime - 0.2) nextTime = ctx.currentTime + 0.02;
    while (nextTime < ctx.currentTime + LOOKAHEAD) {
      playStep(ctx, out, song, step, nextTime, len);
      step += 1;
      nextTime += len;
    }
  }, 25);
};

/** Switches the loop; the same track keeps playing without a restart. */
export const playMusic = (track: Track): void => {
  if (track === current) return;
  current = track;
  if (track === 'none') { stopTimer(); return; }
  withAudio((ctx) => { if (current === track) start(ctx, track); });
};

/** 0..100 from settings. */
export const setMusicVolume = (value: number): void => {
  volume = Math.max(0, Math.min(1, value / 100));
  if (gain) gain.gain.value = muted ? 0 : volume * 0.35;
};

/** Hard mute (ads, platform muteAudio); the volume setting is kept. */
export const setMusicMuted = (value: boolean): void => {
  muted = value;
  if (gain) gain.gain.value = muted ? 0 : volume * 0.35;
};

/** QA: renders `seconds` of a track offline (no speakers, no gesture needed). */
export const renderTrack = async (track: Exclude<Track, 'none'>, seconds: number): Promise<AudioBuffer> => {
  const ctx = new OfflineAudioContext(1, Math.ceil(44100 * seconds), 44100);
  noise = noise ?? ctx.createBuffer(1, 44100 * 0.3, 44100);
  const data = noise.getChannelData(0);
  for (let i = 0, seed = 7654321; i < data.length; i += 1) { seed = (seed * 1103515245 + 12345) >>> 0; data[i] = (seed / 0xffffffff) * 2 - 1; }
  const out = ctx.createGain();
  out.gain.value = 0.35;
  out.connect(ctx.destination);
  const song = SONGS[track];
  const len = 60 / song.bpm / 4;
  for (let s = 0, t = 0; t < seconds; s += 1, t += len) playStep(ctx as unknown as AudioContext, out, song, s, t, len);
  return ctx.startRendering();
};
