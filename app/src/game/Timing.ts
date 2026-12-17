import { COURT, type BallState, type Quality, type Side } from './Sim';

/**
 * Timing rules of the pivot core (GAME_LOOP pivot block): spike graded by where the
 * ball is against the hand at the press, receive by how long before contact HIT went down.
 * Pure functions; TeamSim applies them.
 */
export const GRAVITY = 1800;

/** Human spike: ball within this distance of the hand can be struck. */
export const SPIKE_REACH = 112;
/** A press with the ball this close (but out of reach) is a whiff that costs a short cooldown. */
export const WHIFF_RANGE = 220;
/** Receive contact radius around the forearm platform. */
export const RECEIVE_RADIUS = 54;
/** A HIT press is remembered this long before receive contact. */
export const RECEIVE_BUFFER = 0.4;

export const spikeQuality = (dx: number, dy: number): Quality | null => {
  if (Math.hypot(dx, dy) > SPIKE_REACH) return null;
  if (Math.abs(dy) <= 15 && Math.abs(dx) <= 44) return 'PERFECT';
  if (Math.abs(dy) <= 44) return 'GOOD';
  return dy < 0 ? 'EARLY' : 'LATE';
};

/** `age` = seconds since HIT was pressed (null = no press: automatic OK receive). */
export const receiveQuality = (age: number | null): Quality => {
  if (age === null) return 'OK';
  if (age <= 0.09) return 'PERFECT';
  if (age <= 0.2) return 'GOOD';
  return 'EARLY';
};

/** Serve toss: graded by the ball height against the hitting hand. */
export const serveQuality = (dy: number): Quality => {
  if (Math.abs(dy) <= 16) return 'PERFECT';
  if (Math.abs(dy) <= 40) return 'GOOD';
  return dy < 0 ? 'EARLY' : 'LATE';
};

export const SPIKE_POWER: Record<Quality, number> = { PERFECT: 1.45, GOOD: 1.05, EARLY: 0.7, LATE: 0.75, OK: 1 };

/** Where the partner sets for the human attacker. */
export const attackX = (side: Side): number => (side === 'left' ? COURT.NET_X - 100 : COURT.NET_X + 100);
/** Where the human's receive is aimed (the partner sets from here). */
export const setterX = (side: Side): number => (side === 'left' ? COURT.NET_X - 170 : COURT.NET_X + 170);
/** Apex height of a set: the ball hangs a little above the hand at jump apex. */
export const SET_APEX_Y = 300;

/** Where the partner attacks from after the human's pass. */
export const partnerAttackX = (side: Side): number => (side === 'left' ? COURT.NET_X - 120 : COURT.NET_X + 120);

/** Hand height at the top of a jump (feet apex 161 above the floor, hand 92 above feet). */
export const HAND_APEX_Y = COURT.FLOOR - 161 - 92;
/** Seconds from take-off to the top of a jump. */
export const JUMP_TIME = 0.367;

/** Seconds until the ball falls to height y (descending root), or null. */
export const timeToY = (y0: number, vy: number, y: number): number | null => {
  const a = 0.5 * GRAVITY;
  const disc = vy * vy - 4 * a * (y0 - y);
  if (disc < 0) return null;
  const t = (-vy + Math.sqrt(disc)) / (2 * a);
  return t > 0 ? t : null;
};

/**
 * Set: the ball rises to apexY and comes down through height hitY exactly at x,
 * wherever it was played from (an apex-at-x set from deep court overshoots the net).
 */
export const setTo = (b: BallState, x: number, hitY: number, apexY: number): void => {
  const rise = Math.max(40, b.y - apexY);
  b.vy = -Math.sqrt(2 * GRAVITY * rise);
  const up = -b.vy / GRAVITY;
  const down = Math.sqrt((2 * Math.max(0, hitY - apexY)) / GRAVITY);
  b.vx = (x - b.x) / (up + down);
};

/** Launches the ball so its apex is at (ax, ay). */
export const launchToApex = (b: BallState, ax: number, ay: number): number => {
  const rise = Math.max(40, b.y - ay);
  b.vy = -Math.sqrt(2 * GRAVITY * rise);
  const t = -b.vy / GRAVITY;
  b.vx = (ax - b.x) / t;
  return t;
};

/** Height of the ball centre when it crosses the net plane, or null if it never does. */
const yAtNet = (b: BallState, vx: number, vy: number): number | null => {
  if (vx === 0) return null;
  const t = (COURT.NET_X - b.x) / vx;
  if (t <= 0) return null;
  return b.y + vy * t + 0.5 * GRAVITY * t * t;
};

/**
 * Hard driven attack toward targetX at horizontal speed `speed`; steepens only as far
 * as the net allows (lowers the speed, then pushes the target deeper).
 */
export const driveTo = (b: BallState, dir: 1 | -1, targetX: number, speed: number): void => {
  let target = targetX;
  let vx = dir * speed;
  for (let i = 0; i < 8; i += 1) {
    const t = (target - b.x) / vx;
    const vy = (COURT.FLOOR - b.r - b.y - 0.5 * GRAVITY * t * t) / t;
    const net = yAtNet(b, vx, vy);
    if (net === null || net + b.r < COURT.NET_TOP - 6) {
      b.vx = vx;
      b.vy = vy;
      return;
    }
    if (i % 2 === 0) vx *= 0.9;
    else target = Math.max(80, Math.min(COURT.W - 80, target + dir * 70));
  }
  b.vx = vx;
  b.vy = -120;
};
