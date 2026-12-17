import { COURT, type InputState, type Quality } from './Sim';
import { HAND_APEX_Y, JUMP_TIME, attackX, timeToY } from './Timing';
import type { TeamSim } from './TeamSim';

/**
 * QA bot that plays the human slot like a good player (R1.3 check): stands in the
 * landing marker, presses HIT just before receive contact, runs to the set and spikes
 * at the hand. Debug only (?debug=1&bot=1 and smoke).
 */
export const humanBotInput = (sim: TeamSim, passer = false, tipper = false): InputState => {
  const out: InputState = { left: false, right: false, jump: false, hit: false };
  const s = sim.state;
  const b = s.ball;
  const me = s.teams.left[sim.humanSlot];
  const partner = s.teams.left[sim.humanSlot === 0 ? 1 : 0];
  const go = (x: number): void => {
    if (me.x < x - 6) out.right = true;
    else if (me.x > x + 6) out.left = true;
  };
  if (s.phase === 'serve') {
    if (s.server === 'left') {
      const handY = me.y - me.h - 14;
      out.hit = sim.tossT > 0.5 && Math.abs(b.y - handY) < 9;
      if (s.timer > 0.4) out.hit = false;
      if (s.timer <= 0 && s.timer > -0.05) out.hit = true;
      // Floater bot (unlocked float serve): PASS at the hand while charges last.
      if (sim.floatUnlocked && sim.floatsLeft.left > 0 && out.hit && sim.tossT > 0.5) { out.pass = true; out.hit = false; }
    }
    return out;
  }
  if (s.phase !== 'rally' || !b.active) { go(COURT.NET_X - 230); return out; }
  const landing = sim.predictLandingX(b);
  const fresh = s.touches.left === 0 && b.lastHitBy === 'right';
  const partnerTakes = !sim.partnerPassive && Math.abs(landing - partner.x) + 40 < Math.abs(landing - me.x);
  const setUp = s.lastHitter?.side === 'left' && s.lastHitter.slot !== sim.humanSlot && b.x < COURT.NET_X;
  if (setUp) {
    const t = timeToY(b.y, b.vy, HAND_APEX_Y);
    const meetX = t !== null ? b.x + b.vx * t - 10 : attackX('left');
    go(Math.min(COURT.NET_X - 50, meetX));
    if (me.onGround && t !== null && t <= JUMP_TIME + 0.01 && Math.abs(me.x - meetX) < 40) out.jump = true;
    if (!me.onGround) {
      const hy = me.y - me.h * 0.98;
      out.hit = Math.abs(b.y - hy) < 14 && Math.abs(b.x - me.x - 10) < 45;
      // Tipper bot: PASS in the air at the net (a tip once Kaito is beaten).
      if ((tipper || passer) && out.hit) { out.pass = true; out.hit = false; }
    }
    return out;
  }
  if (fresh && landing < COURT.NET_X && !partnerTakes) {
    go(Math.max(70, Math.min(COURT.NET_X - 50, landing)));
    const platY = me.y - me.h * 0.42;
    const d = Math.hypot(b.x - me.x, b.y - platY);
    const speed = Math.hypot(b.vx, b.vy);
    out.hit = d < 54 + speed * 0.06 && d > 54;
    // Passer bot: receives straight into a set for the AI partner.
    if (passer && out.hit) { out.pass = true; out.hit = false; }
    return out;
  }
  go(COURT.NET_X - 230);
  return out;
};

export interface BotReport {
  floats: { left: number; right: number };
  shanks: { left: number; right: number };
  /** Touched floats that held, per receiving side. */
  held: { left: number; right: number };
  seconds: number;
  score: { left: number; right: number };
  timing: Record<string, Partial<Record<Quality, number>>>;
  sets: number;
}

/** Runs the sim headless with the bot as the human for `seconds` of game time. */
export const runHumanBot = (sim: TeamSim, seconds: number, sloppy = 0, passer = false, tipper = false): BotReport => {
  const timing: BotReport['timing'] = { spike: {}, receive: {}, serve: {}, pass: {}, partner: {}, tip: {}, float: {} };
  let sets = 0;
  const floats = { left: 0, right: 0 };
  const shanks = { left: 0, right: 0 };
  const held = { left: 0, right: 0 };
  let floatBy: 'left' | 'right' | null = null;
  const dt = 1 / 60;
  // Sloppy bot: each intended press lands 0..sloppy frames late (a human-like spread).
  let wait = -1;
  let rng = 12345;
  for (let i = 0; i < seconds * 60 && sim.state.phase !== 'match'; i += 1) {
    const input = humanBotInput(sim, passer, tipper);
    if (sloppy > 0) {
      if (input.hit && wait < 0) { rng = (rng * 1664525 + 1013904223) >>> 0; wait = Math.floor((rng / 0x100000000) * (sloppy + 1)); }
      input.hit = wait === 0;
      if (wait >= 0) wait -= 1;
    }
    sim.setInput(input);
    sim.step(dt);
    for (const e of sim.state.events) {
      if (e.type === 'timing' && e.side === 'left' && e.kind && e.quality) {
        const bucket = timing[e.kind === 'spike' && sim.state.lastHitter?.slot !== sim.humanSlot ? 'partner' : e.kind];
        bucket[e.quality] = (bucket[e.quality] ?? 0) + 1;
      }
      if (e.type === 'set' && e.side === 'left') sets += 1;
      if (e.type === 'timing' && e.kind === 'float' && e.side) { floats[e.side] += 1; floatBy = e.side; }
      else if (floatBy && e.type === 'shank' && e.side && e.side !== floatBy) { shanks[e.side] += 1; floatBy = null; }
      else if (floatBy && e.type === 'hit' && e.side && e.side !== floatBy && !sim.state.events.some((x) => x.type === 'shank')) { held[e.side] += 1; floatBy = null; }
      else if (floatBy && e.type === 'point') floatBy = null;
    }
    sim.state.events.length = 0;
  }
  return { seconds, score: { ...sim.state.score }, timing, sets, floats, shanks, held };
};

/**
 * QA: the "endless block" exploit from the playtest — the human camps at the net
 * and blocks every attack. Returns the score and how often the opponent tipped.
 */
export const runBlockBot = (sim: TeamSim, seconds: number): { score: { left: number; right: number }; tips: number; blocks: number; after: Record<string, number> } => {
  let tips = 0;
  let blocks = 0;
  let watching = false;
  const after: Record<string, number> = {};
  for (let i = 0; i < seconds * 60 && sim.state.phase !== 'match'; i += 1) {
    const s = sim.state;
    const b = s.ball;
    const me = s.teams.left[sim.humanSlot];
    const input: InputState = { left: false, right: false, jump: false, hit: false, block: true };
    if (s.phase === 'serve' && s.server === 'left') input.hit = sim.tossT > 0.5 || s.timer <= 0;
    const spot = COURT.NET_X - 60;
    if (me.x < spot - 6) input.right = true;
    else if (me.x > spot + 6) input.left = true;
    if (b.active && b.x > COURT.NET_X && b.x < COURT.NET_X + 260 && b.y < COURT.NET_TOP - 40 && me.onGround) input.jump = true;
    sim.setInput(input);
    sim.step(1 / 60);
    let tipNow = false;
    for (const e of s.events) {
      if (e.type === 'timing' && e.kind === 'tip' && e.side === 'right') { tips += 1; tipNow = true; continue; }
      if (e.type === 'block' && e.side === 'left') blocks += 1;
      if (watching && (e.type === 'hit' || e.type === 'block' || e.type === 'point' || e.type === 'net')) {
        const k = `${e.type}:${e.side ?? '-'}:${e.type === 'hit' && e.side === 'left' ? s.lastHitter?.slot : ''}`;
        after[k] = (after[k] ?? 0) + 1;
        watching = false;
      }
    }
    if (tipNow) watching = true;
    s.events.length = 0;
  }
  return { score: { ...sim.state.score }, tips, blocks, after };
};
