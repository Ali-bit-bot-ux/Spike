export type Side = 'left' | 'right';
export type Phase = 'serve' | 'rally' | 'point' | 'match';
export type Anim = 'idle' | 'run' | 'jump' | 'hit' | 'spike';
export type SimEventType = 'hit' | 'spike' | 'jump' | 'point' | 'serve' | 'match' | 'saved' | 'block' | 'timing' | 'whiff' | 'set' | 'net' | 'shank';
/** Timing grade of a human touch (GAME_LOOP pivot); OK = automatic receive. */
export type Quality = 'PERFECT' | 'GOOD' | 'EARLY' | 'LATE' | 'OK';

export interface InputState {
  left: boolean;
  right: boolean;
  jump: boolean;
  hit: boolean;
  block?: boolean;
  /** Human only: set the ball up for the AI partner to attack. */
  pass?: boolean;
}

export interface PlayerState {
  side: Side;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  onGround: boolean;
  hitCooldown: number;
  anim: Anim;
  animT: number;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  active: boolean;
  lastHitBy: Side | null;
}

export interface SimEvent {
  type: SimEventType;
  side?: Side;
  quality?: Quality;
  /** What was graded: spike, receive or serve. */
  kind?: 'spike' | 'receive' | 'serve' | 'pass' | 'tip' | 'float';
  x?: number;
  y?: number;
}

export interface MatchState {
  phase: Phase;
  timer: number;
  score: Record<Side, number>;
  server: Side;
  pointWinner: Side | null;
  matchWinner: Side | null;
  ball: BallState;
  players: Record<Side, PlayerState>;
  rallyHits: number;
  events: SimEvent[];
}

export const COURT = {
  W: 1280,
  H: 720,
  FLOOR: 610,
  NET_X: 640,
  NET_TOP: 390,
} as const;

export const WIN_SCORE = 11;

const BALL_R = 14;
const GRAVITY = 1800;
const PLAYER_GRAVITY = 2400;
const MOVE_SPEED = 430;
const AI_SPEED = MOVE_SPEED * 0.78;
const JUMP_V = -880;
const HIT_RANGE = 96;
const AI_HIT_RANGE = 70;
const AI_REACTION = 0.22;
const AI_MISS_CHANCE = 0.15;
const HIT_COOLDOWN = 0.28;

const IDLE: InputState = { left: false, right: false, jump: false, hit: false };

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

const approach = (v: number, target: number, step: number): number => {
  if (v < target) return Math.min(v + step, target);
  if (v > target) return Math.max(v - step, target);
  return target;
};

export class Sim {
  state: MatchState;
  private humanSide: Side | null = 'left';
  private input: InputState = { left: false, right: false, jump: false, hit: false };
  private aiDelay: Record<Side, number> = { left: 0, right: 0 };
  private aiMiss: Record<Side, boolean> = { left: false, right: false };
  private rng = 0x9e3779b9;

  constructor() {
    this.state = this.freshState();
  }

  reset(): void {
    this.state = this.freshState();
    this.aiDelay.left = 0;
    this.aiDelay.right = 0;
    this.aiMiss.left = false;
    this.aiMiss.right = false;
    this.rng = 0x9e3779b9;
  }

  setHumanSide(side: Side | null): void {
    this.humanSide = side;
  }

  setInput(input: InputState): void {
    this.input.left = input.left;
    this.input.right = input.right;
    this.input.jump = input.jump;
    this.input.hit = input.hit;
  }

  step(dt: number): void {
    const s = this.state;
    if (s.phase === 'match') return;

    if (s.phase === 'point') {
      s.timer -= dt;
      if (s.timer <= 0) this.resetForServe();
      return;
    }

    if (s.phase === 'serve') {
      s.timer -= dt;
      if (s.timer <= 0) this.launchServe();
    }

    this.aiDelay.left = Math.max(0, this.aiDelay.left - dt);
    this.aiDelay.right = Math.max(0, this.aiDelay.right - dt);

    const active = s.phase === 'rally';
    this.stepPlayer(s.players.left, active ? this.inputFor('left') : IDLE, dt);
    this.stepPlayer(s.players.right, active ? this.inputFor('right') : IDLE, dt);

    if (active) this.stepBall(dt);
  }

  private freshState(): MatchState {
    return {
      phase: 'serve',
      timer: 1.6,
      score: { left: 0, right: 0 },
      server: 'left',
      pointWinner: null,
      matchWinner: null,
      ball: { x: 220, y: 420, vx: 0, vy: 0, r: BALL_R, active: false, lastHitBy: null },
      players: {
        left: this.freshPlayer('left', 220),
        right: this.freshPlayer('right', 960),
      },
      rallyHits: 0,
      events: [],
    };
  }

  private freshPlayer(side: Side, x: number): PlayerState {
    return {
      side,
      x,
      y: COURT.FLOOR,
      vx: 0,
      vy: 0,
      w: 44,
      h: 96,
      onGround: true,
      hitCooldown: 0,
      anim: 'idle',
      animT: 0,
    };
  }

  private resetForServe(): void {
    const s = this.state;
    s.phase = 'serve';
    s.timer = 1.5;
    s.pointWinner = null;
    s.ball.active = false;
    s.ball.vx = 0;
    s.ball.vy = 0;
    s.ball.lastHitBy = null;
    s.rallyHits = 0;

    const serveX = s.server === 'left' ? 220 : 1060;
    const receiveX = s.server === 'left' ? 960 : 320;
    this.resetPlayer(s.players[s.server], serveX);
    this.resetPlayer(s.players[s.server === 'left' ? 'right' : 'left'], receiveX);
    s.ball.x = serveX;
    s.ball.y = 420;
    this.aiDelay.left = 0;
    this.aiDelay.right = 0;
    this.aiMiss.left = false;
    this.aiMiss.right = false;
  }

  private resetPlayer(p: PlayerState, x: number): void {
    p.x = x;
    p.y = COURT.FLOOR;
    p.vx = 0;
    p.vy = 0;
    p.onGround = true;
    p.hitCooldown = 0;
    p.anim = 'idle';
    p.animT = 0;
  }

  private launchServe(): void {
    const s = this.state;
    const dir = s.server === 'left' ? 1 : -1;
    s.ball.x = s.server === 'left' ? 220 : 1060;
    s.ball.y = 420;
    s.ball.vx = dir * 850;
    s.ball.vy = -650;
    s.ball.active = true;
    s.ball.lastHitBy = s.server;
    s.phase = 'rally';
    s.rallyHits = 0;
    const receiver: Side = s.server === 'left' ? 'right' : 'left';
    this.aiDelay[receiver] = AI_REACTION;
    this.aiMiss[receiver] = this.rand() < AI_MISS_CHANCE;
    s.events.push({ type: 'serve', side: s.server });
  }

  private stepPlayer(p: PlayerState, input: InputState, dt: number): void {
    p.hitCooldown = Math.max(0, p.hitCooldown - dt);
    if (p.animT > 0) {
      p.animT -= dt;
      if (p.animT <= 0) p.anim = 'idle';
    }

    const speed = p.side === this.humanSide ? MOVE_SPEED : AI_SPEED;
    const target = input.left ? -speed : input.right ? speed : 0;
    if (target !== 0) {
      p.vx = approach(p.vx, target, 2800 * dt);
    } else {
      p.vx = approach(p.vx, 0, 2600 * dt);
    }

    if (input.jump && p.onGround) {
      p.vy = JUMP_V;
      p.onGround = false;
      this.state.events.push({ type: 'jump', side: p.side });
    }

    p.vy += PLAYER_GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.y >= COURT.FLOOR) {
      p.y = COURT.FLOOR;
      p.vy = 0;
      p.onGround = true;
    } else {
      p.onGround = false;
    }

    const minX = p.side === 'left' ? 60 : COURT.NET_X + 44;
    const maxX = p.side === 'left' ? COURT.NET_X - 44 : COURT.W - 60;
    p.x = clamp(p.x, minX, maxX);

    if (p.anim !== 'hit' && p.anim !== 'spike') {
      if (!p.onGround) p.anim = 'jump';
      else p.anim = Math.abs(p.vx) > 40 ? 'run' : 'idle';
    }

    if (input.hit && p.hitCooldown <= 0 && this.canHit(p)) {
      this.hitBall(p);
    }
  }

  private canHit(p: PlayerState): boolean {
    const s = this.state;
    const b = s.ball;
    if (!b.active || s.phase !== 'rally') return false;
    if (p.side === 'left' && b.x >= COURT.NET_X) return false;
    if (p.side === 'right' && b.x <= COURT.NET_X) return false;
    const cx = p.x;
    const cy = p.y - p.h * 0.55;
    const range = p.side === this.humanSide ? HIT_RANGE : AI_HIT_RANGE;
    return Math.hypot(b.x - cx, b.y - cy) <= range;
  }

  private hitBall(p: PlayerState): void {
    const b = this.state.ball;
    const dir = p.side === 'left' ? 1 : -1;
    const above = b.y < p.y - p.h * 0.72;
    const airborne = !p.onGround;

    if (airborne && above && b.y < COURT.NET_TOP - 20) {
      b.vx = dir * 980;
      b.vy = 220;
      p.anim = 'spike';
      this.state.events.push({ type: 'spike', side: p.side });
    } else {
      const distance = airborne ? 430 : 620;
      const minTarget = dir > 0 ? COURT.NET_X + 250 : 90;
      const maxTarget = dir > 0 ? COURT.W - 90 : COURT.NET_X - 250;
      const targetX = clamp(b.x + dir * distance, minTarget, maxTarget);
      const clearance = airborne ? COURT.NET_TOP - 20 : COURT.NET_TOP - 45;
      this.aimShot(b, targetX, clearance);
      p.anim = 'hit';
      this.state.events.push({ type: 'hit', side: p.side });
    }

    p.animT = 0.22;
    p.hitCooldown = HIT_COOLDOWN;
    p.vx = 0;
    b.lastHitBy = p.side;
    this.state.rallyHits += 1;
    this.aiMiss[p.side] = false;
    const receiver: Side = p.side === 'left' ? 'right' : 'left';
    this.aiDelay[receiver] = AI_REACTION;
    this.aiMiss[receiver] = this.rand() < AI_MISS_CHANCE;
  }

  private rand(): number {
    this.rng = (this.rng * 1664525 + 1013904223) >>> 0;
    return this.rng / 0x100000000;
  }

  private aimShot(b: BallState, targetX: number, netY: number): void {
    const x0 = b.x;
    const y0 = b.y;
    const x1 = targetX;
    const y1 = COURT.FLOOR - b.r;
    const k = (COURT.NET_X - x0) / (x1 - x0);
    const denom = 0.5 * GRAVITY * k * (k - 1);
    const num = netY - y0 - k * (y1 - y0);
    const t2 = denom !== 0 ? num / denom : -1;

    if (!Number.isFinite(t2) || t2 <= 0.04) {
      const fallback = 0.9;
      b.vx = (x1 - x0) / fallback;
      b.vy = (y1 - y0 - 0.5 * GRAVITY * fallback * fallback) / fallback;
      return;
    }

    const t = Math.sqrt(t2);
    b.vx = (x1 - x0) / t;
    b.vy = (y1 - y0 - 0.5 * GRAVITY * t * t) / t;
  }

  private stepBall(dt: number): void {
    const s = this.state;
    const b = s.ball;
    if (!b.active) return;

    const prevX = b.x;
    b.vy += GRAVITY * dt;
    b.vx *= Math.max(0, 1 - 0.08 * dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    const crossed =
      (prevX < COURT.NET_X && b.x >= COURT.NET_X) ||
      (prevX > COURT.NET_X && b.x <= COURT.NET_X);

    if (crossed && b.y + b.r > COURT.NET_TOP && b.y - b.r < COURT.FLOOR) {
      const fromLeft = prevX < COURT.NET_X;
      b.x = COURT.NET_X + (fromLeft ? -b.r - 2 : b.r + 2);
      b.vx = -b.vx * 0.45;
      b.vy *= 0.5;
    }

    if (b.x - b.r <= 0) {
      b.active = false;
      this.awardPoint('right');
      return;
    }
    if (b.x + b.r >= COURT.W) {
      b.active = false;
      this.awardPoint('left');
      return;
    }
    if (b.y + b.r >= COURT.FLOOR) {
      b.active = false;
      this.awardPoint(b.x < COURT.NET_X ? 'right' : 'left');
      return;
    }
    if (b.y - b.r <= 0) {
      b.y = b.r;
      b.vy = Math.abs(b.vy) * 0.4;
    }
  }

  private awardPoint(winner: Side): void {
    const s = this.state;
    s.score[winner] += 1;
    s.phase = 'point';
    s.timer = 1.35;
    s.pointWinner = winner;
    s.events.push({ type: 'point', side: winner });

    const own = s.score[winner];
    const other = s.score[winner === 'left' ? 'right' : 'left'];
    if (own >= WIN_SCORE && own - other >= 2) {
      s.phase = 'match';
      s.timer = 0;
      s.matchWinner = winner;
      s.events.push({ type: 'match', side: winner });
    } else {
      s.server = winner;
    }
  }

  private inputFor(side: Side): InputState {
    if (side === this.humanSide) return this.input;
    return this.aiInput(this.state.players[side]);
  }

  private aiInput(p: PlayerState): InputState {
    const out: InputState = { left: false, right: false, jump: false, hit: false };
    const s = this.state;
    const b = s.ball;

    if (!b.active || s.phase !== 'rally') {
      const home = p.side === 'left' ? 320 : 960;
      out.left = p.x > home + 8;
      out.right = p.x < home - 8;
      return out;
    }

    if (this.aiDelay[p.side] > 0) return out;

    const onMySide = p.side === 'left' ? b.x < COURT.NET_X : b.x > COURT.NET_X;
    const home = p.side === 'left' ? 400 : 880;
    const wobble = Math.sin(this.state.rallyHits * 1.9 + (p.side === 'left' ? 0.7 : 2.1)) * 20;
    let targetX = home;

    if (onMySide) {
      const landingX = this.predictLandingX(b);
      targetX =
        p.side === 'left'
          ? clamp(landingX, 80, COURT.NET_X - 50)
          : clamp(landingX, COURT.NET_X + 50, COURT.W - 80);
      targetX += wobble;
    }

    if (p.x < targetX - 10) out.right = true;
    else if (p.x > targetX + 10) out.left = true;

    if (this.canHit(p) && !this.aiMiss[p.side]) out.hit = true;
    return out;
  }

  private predictLandingX(b: BallState): number {
    const y1 = COURT.FLOOR - b.r;
    const disc = b.vy * b.vy + 2 * GRAVITY * (y1 - b.y);
    if (disc < 0) return b.x;
    const t = (-b.vy + Math.sqrt(disc)) / GRAVITY;
    return b.x + b.vx * t;
  }
}

export interface SelfTestResult {
  ok: boolean;
  seconds: number;
  score: { left: number; right: number };
  points: number;
  rallies: number;
  serves: number;
  maxBallSpeed: number;
  finite: boolean;
  matchWinner: Side | null;
}

export interface TraceRow {
  t: number;
  phase: Phase;
  ball: { x: number; y: number; vx: number; vy: number };
  left: { x: number; y: number; anim: Anim };
  right: { x: number; y: number; anim: Anim };
  score: { left: number; right: number };
}

export function traceRally(seconds = 10): TraceRow[] {
  const sim = new Sim();
  sim.setHumanSide(null);
  const rows: TraceRow[] = [];
  const steps = Math.round(seconds * 60);

  for (let i = 0; i < steps; i += 1) {
    sim.step(1 / 60);
    if (i % 6 !== 0) continue;
    const s = sim.state;
    const b = s.ball;
    rows.push({
      t: Number((i / 60).toFixed(2)),
      phase: s.phase,
      ball: {
        x: Math.round(b.x),
        y: Math.round(b.y),
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
      },
      left: {
        x: Math.round(s.players.left.x),
        y: Math.round(s.players.left.y),
        anim: s.players.left.anim,
      },
      right: {
        x: Math.round(s.players.right.x),
        y: Math.round(s.players.right.y),
        anim: s.players.right.anim,
      },
      score: { ...s.score },
    });
  }

  return rows;
}

export function runSelfTest(seconds = 90): SelfTestResult {
  const sim = new Sim();
  sim.setHumanSide(null);
  const steps = Math.round(seconds * 60);
  let points = 0;
  let rallies = 0;
  let serves = 0;
  let maxBallSpeed = 0;
  let finite = true;
  let lastPhase: Phase = sim.state.phase;

  for (let i = 0; i < steps; i += 1) {
    sim.step(1 / 60);
    const s = sim.state;
    const b = s.ball;

    if (
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.y) ||
      !Number.isFinite(b.vx) ||
      !Number.isFinite(b.vy)
    ) {
      finite = false;
      break;
    }

    maxBallSpeed = Math.max(maxBallSpeed, Math.hypot(b.vx, b.vy));
    if (s.phase === 'point' && lastPhase !== 'point') points += 1;
    if (s.phase === 'rally' && lastPhase !== 'rally') rallies += 1;
    for (const ev of s.events) {
      if (ev.type === 'serve') serves += 1;
    }
    s.events.length = 0;
    lastPhase = s.phase;

    if (s.phase === 'match') break;
  }

  const score = { ...sim.state.score };
  return {
    ok: finite && score.left + score.right > 0,
    seconds,
    score,
    points,
    rallies,
    serves,
    maxBallSpeed: Math.round(maxBallSpeed),
    finite,
    matchWinner: sim.state.matchWinner,
  };
}
