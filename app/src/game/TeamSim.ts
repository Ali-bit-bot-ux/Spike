import {
  COURT,
  WIN_SCORE,
  type BallState,
  type InputState,
  type Phase,
  type PlayerState,
  type Quality,
  type Side,
  type SimEvent,
} from './Sim';
import {
  HAND_APEX_Y, RECEIVE_BUFFER, RECEIVE_RADIUS, SET_APEX_Y, setTo, SPIKE_POWER, WHIFF_RANGE, attackX, driveTo,
  partnerAttackX, receiveQuality, serveQuality, setterX, spikeQuality,
} from './Timing';
import { AbilityEngine, type ActionKind } from './Abilities';
import { TeamAi } from './TeamAi';
import { heroLoadout } from './content';

export interface TeamPlayer extends PlayerState {
  slot: 0 | 1;
  role: 'front' | 'back';
  homeX: number;
  blocking: boolean;
  /** Last touch for the renderer's animation choice. */
  action: 'receive' | 'set' | 'spike' | 'block' | 'serve' | 'shot' | 'whiff' | null;
}

export interface TeamState {
  phase: Phase;
  timer: number;
  score: Record<Side, number>;
  server: Side;
  pointWinner: Side | null;
  matchWinner: Side | null;
  ball: BallState;
  teams: Record<Side, [TeamPlayer, TeamPlayer]>;
  active: Record<Side, 0 | 1>;
  touches: Record<Side, number>;
  lastHitter: { side: Side; slot: 0 | 1 } | null;
  switchTimer: Record<Side, number>;
  rallyHits: number;
  events: SimEvent[];
}

const BALL_R = 14;
const GRAVITY = 1800;
const PLAYER_GRAVITY = 2400;
const MOVE_SPEED = 430;
const JUMP_V = -880;
const HIT_RANGE = 96;

/** AI skill per team (TZ §4.3); values come from difficulty.json. */
export interface AiProfile {
  /** Move speed as a share of the human move speed. */
  speed: number;
  /** Seconds before reacting to a new ball. */
  reaction: number;
  /** Chance to whiff the next touch. */
  miss: number;
  /** Hit reach in px. */
  reach: number;
  /** Chance the front player goes up to block an attack. */
  block: number;
}

export const AI_MEDIUM: AiProfile = { speed: 0.78, reaction: 0.22, miss: 0.15, reach: 70, block: 0.45 };
const HIT_COOLDOWN = 0.28;
const SWITCH_DELAY = 0.12;

const IDLE: InputState = { left: false, right: false, jump: false, hit: false };
const SIDES: Side[] = ['left', 'right'];

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

const approach = (v: number, target: number, step: number): number => {
  if (v < target) return Math.min(v + step, target);
  if (v > target) return Math.max(v - step, target);
  return v;
};

/** Hero stats nudge reach/power by half their deviation; full strength swung matches too hard. */
const damp = (stat: number): number => 1 + (stat - 1) * 0.5;

const backSlot = (side: Side): 0 | 1 => (side === 'left' ? 0 : 1);

/** Hard cap from GAME_LOOP: set to 11, win by 2, but the first to 15 always wins. */
export const MAX_SCORE = 15;

const winsSet = (own: number, other: number): boolean =>
  own >= MAX_SCORE || (own >= WIN_SCORE && own - other >= 2);

export class TeamSim {
  state: TeamState;
  /** @internal shared with TeamAi */
  humanSide: Side | null = 'left';
  private input: InputState = { left: false, right: false, jump: false, hit: false };
  /** @internal shared with TeamAi */
  aiDelay: Record<Side, number> = { left: 0, right: 0 };
  /** @internal shared with TeamAi */
  aiMiss: Record<Side, boolean> = { left: false, right: false };
  /** @internal shared with TeamAi */
  aiBlockTry: Record<Side, boolean> = { left: false, right: false };
  private rng = 0x9e3779b9;
  private seedValue = 0x9e3779b9;
  aiProfile: Record<Side, AiProfile> = { left: { ...AI_MEDIUM }, right: { ...AI_MEDIUM } };
  /** Training: the human server launches with serveWithPower() instead of the timer. */
  manualServe = false;
  /** Relative random spread of automatic serves (0.12 = ±6%). */
  serveSpread = 0.12;
  private secondChance: Record<Side, boolean> = { left: false, right: false };
  /** The human always plays this slot (no auto-switch); the other slot is the AI partner. */
  readonly humanSlot: 0 | 1 = 1;
  /** Seconds since the human pressed HIT for a receive; -1 = no pending press. */
  private pressAge = -1;
  /** The buffered receive press was PASS (set for the partner) instead of HIT. */
  private pressPass = false;
  /** The human passed: the AI partner attacks this ball. */
  partnerAttack = false;
  /** Receive drill: the AI partner leaves every fresh ball to the human. */
  partnerPassive = false;
  /** Hero ids per side (Kaito's tip against blocks). */
  heroIds: Record<Side, string> = { left: 'kira', right: 'ren' };
  /** Unlocked by beating Kaito: PASS in the air at the net is a tip over the block. */
  tipUnlocked = false;
  /** A tip is in the air: it floats over the hands, so blocks cannot touch it. */
  private tipFlight = false;
  /** Float serve (Kaito, and the human after beating him): 50% to receive, 3 per match per side. */
  floatUnlocked = false;
  floatsLeft: Record<Side, number> = { left: 0, right: 0 };
  /** The serve in the air is a float: it wobbles and the first touch may shank. */
  private floatServe = false;
  private floatT = 0;
  static readonly FLOATS_PER_MATCH = 3;
  static readonly FLOAT_RECEIVE = 0.5;
  /** Human serve toss clock (seconds since the toss started). */
  tossT = 0;
  /** Human serve: the toss repeats until HIT or this many seconds pass (then an auto serve). */
  static readonly SERVE_WAIT = 3.2;
  abilities = new AbilityEngine(heroLoadout('kira'), heroLoadout('ren'));
  private ai = new TeamAi(this);
  /** @internal shared with TeamAi */
  aiSpecialTimer: Record<Side, number> = { left: 0, right: 0 };
  /** Pivot R1 timing core (graded human touches + human serve toss); legacy bots/training keep it off. */
  timingCore = false;
  /** Pivot R1: hero specials are off in the match (PERFECT spike is the super hit). */
  specialsEnabled = true;
  /** Topspin from a power serve: extra gravity until the first touch. */
  private spin = 0;
  /** Power spike rolled to break through a normal block. */
  private pierceThrough = false;

  constructor() {
    this.state = this.freshState();
  }

  /** Hero loadouts for both teams; stats and ability come from heroes/abilities JSON. */
  setHeroes(left: string, right: string): void {
    this.heroIds = { left, right };
    this.abilities = new AbilityEngine(heroLoadout(left), heroLoadout(right));
  }

  /** SPECIAL button: allowed any time before the match ends (between points it arms for the next rally). */
  activateSpecial(side: Side): boolean {
    if (!this.specialsEnabled) return false;
    const s = this.state;
    if (s.phase === 'match') return false;
    if (!this.abilities.activate(side)) return false;
    const def = this.abilities.sides[side].def;
    if (def?.type === 'movement' && s.ball.active) {
      // Dash: burst the controlled player toward the predicted landing spot.
      const player = s.teams[side][s.active[side]];
      const dir = Math.sign(this.predictLandingX(s.ball) - player.x) || (side === 'left' ? 1 : -1);
      player.vx = dir * MOVE_SPEED * 2.2;
    }
    return true;
  }

  reset(): void {
    this.state = this.freshState();
    this.aiDelay.left = 0;
    this.aiDelay.right = 0;
    this.aiMiss.left = false;
    this.aiMiss.right = false;
    this.aiBlockTry.left = false;
    this.aiBlockTry.right = false;
    this.rng = this.seedValue;
    this.secondChance.left = false;
    this.secondChance.right = false;
    this.abilities.reset();
    this.aiSpecialTimer.left = 0;
    this.aiSpecialTimer.right = 0;
    this.spin = 0;
    this.pierceThrough = false;
    this.floatsLeft = {
      left: this.floatUnlocked ? TeamSim.FLOATS_PER_MATCH : 0,
      right: this.heroIds.right === 'kaito' ? TeamSim.FLOATS_PER_MATCH : 0,
    };
    this.resetForServe();
    this.state.timer = 1.6;
  }

  /** True when the next point won by `side` ends the match. */
  isMatchPoint(side: Side): boolean {
    const s = this.state;
    if (s.phase === 'match') return false;
    const other = side === 'left' ? 'right' : 'left';
    return winsSet(s.score[side] + 1, s.score[other]);
  }

  /** Rewarded continue: the opponent's next match-winning point is cancelled once. */
  grantSecondChance(side: Side): void {
    this.secondChance[side] = true;
  }

  hasSecondChance(side: Side): boolean {
    return this.secondChance[side];
  }

  setAiProfile(side: Side, profile: AiProfile): void {
    this.aiProfile[side] = { ...profile };
  }

  /** Seeds the AI/serve randomness; applied on the next reset(). */
  seed(value: number): void {
    this.seedValue = (value >>> 0) || 1;
  }

  setHumanSide(side: Side | null): void {
    this.humanSide = side;
  }

  setInput(input: InputState): void {
    this.input.left = input.left;
    this.input.right = input.right;
    this.input.jump = input.jump;
    this.input.hit = input.hit;
    this.input.block = input.block === true;
    this.input.pass = input.pass === true;
  }

  step(dt: number): void {
    const s = this.state;
    if (s.phase === 'match') return;

    this.abilities.step(dt, this.state.phase === 'rally');
    if (this.specialsEnabled) this.ai.stepSpecials(dt);

    if (s.phase === 'point') {
      s.timer -= dt;
      if (s.timer <= 0) this.resetForServe();
      return;
    }

    if (s.phase === 'serve') {
      s.timer -= dt;
      if (this.timingCore && s.server === this.humanSide && !this.manualServe) this.stepHumanServe(dt);
      else {
        const waitForHuman = this.manualServe && s.server === this.humanSide;
        if (s.timer <= 0 && !waitForHuman) this.launchServe();
      }
    }

    this.aiDelay.left = Math.max(0, this.aiDelay.left - dt);
    this.aiDelay.right = Math.max(0, this.aiDelay.right - dt);

    const rally = s.phase === 'rally';
    if (rally) {
      this.updateActive('left', dt);
      this.updateActive('right', dt);
    }

    for (const side of SIDES) {
      const team = s.teams[side];
      for (const slot of [0, 1] as const) {
        const player = team[slot];
        const isHuman = side === this.humanSide && slot === s.active[side];
        const input = rally ? (isHuman ? this.input : this.ai.input(player, slot === s.active[side])) : IDLE;
        this.stepPlayer(player, input, dt);
      }
    }

    if (rally) this.stepBall(dt);
  }

  private freshState(): TeamState {
    return {
      phase: 'serve',
      timer: 1.6,
      score: { left: 0, right: 0 },
      server: 'left',
      pointWinner: null,
      matchWinner: null,
      ball: { x: 220, y: 420, vx: 0, vy: 0, r: BALL_R, active: false, lastHitBy: null },
      teams: {
        left: [
          this.freshPlayer('left', 0, 'back', 240),
          this.freshPlayer('left', 1, 'front', 460),
        ],
        right: [
          this.freshPlayer('right', 0, 'front', 820),
          this.freshPlayer('right', 1, 'back', 1040),
        ],
      },
      active: { left: 0, right: 1 },
      touches: { left: 0, right: 0 },
      lastHitter: null,
      switchTimer: { left: SWITCH_DELAY, right: SWITCH_DELAY },
      rallyHits: 0,
      events: [],
    };
  }

  private freshPlayer(side: Side, slot: 0 | 1, role: 'front' | 'back', homeX: number): TeamPlayer {
    return {
      side,
      slot,
      role,
      homeX,
      x: homeX,
      y: COURT.FLOOR,
      vx: 0,
      vy: 0,
      w: 44,
      h: 96,
      onGround: true,
      hitCooldown: 0,
      anim: 'idle',
      animT: 0,
      blocking: false,
      action: null,
    };
  }

  private resetPlayer(player: TeamPlayer, x: number): void {
    player.x = x;
    player.y = COURT.FLOOR;
    player.vx = 0;
    player.vy = 0;
    player.onGround = true;
    player.hitCooldown = 0;
    player.anim = 'idle';
    player.animT = 0;
    player.blocking = false;
    player.action = null;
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
    s.touches = { left: 0, right: 0 };
    s.lastHitter = null;
    s.switchTimer = { left: SWITCH_DELAY, right: SWITCH_DELAY };
    s.rallyHits = 0;

    this.resetPlayer(s.teams.left[0], 240);
    this.resetPlayer(s.teams.left[1], 460);
    this.resetPlayer(s.teams.right[0], 820);
    this.resetPlayer(s.teams.right[1], 1040);

    const receiver: Side = s.server === 'left' ? 'right' : 'left';
    s.active[s.server] = backSlot(s.server);
    s.active[receiver] = backSlot(receiver);

    const serveX = s.server === 'left' ? 220 : 1060;
    const human = this.humanSide;
    if (human && this.timingCore) {
      // The human keeps one player for the whole match and serves for the team.
      s.active[human] = this.humanSlot;
      const partner = s.teams[human][this.humanSlot === 0 ? 1 : 0];
      const k = human === 'left' ? 1 : -1;
      this.resetPlayer(s.teams[human][this.humanSlot], COURT.NET_X - k * 230);
      this.resetPlayer(partner, COURT.NET_X - k * (s.server === human ? 300 : 400));
    }
    this.resetPlayer(s.teams[s.server][s.active[s.server]], serveX);
    this.tossT = 0;
    this.pressAge = -1;
    this.tipFlight = false;
    this.floatServe = false;
    this.floatServe = false;
    this.partnerAttack = false;

    s.ball.x = serveX;
    s.ball.y = 420;
    this.aiDelay.left = 0;
    this.aiDelay.right = 0;
    this.aiMiss.left = false;
    this.aiMiss.right = false;
    this.aiBlockTry.left = false;
    this.aiBlockTry.right = false;
  }

  /** Training serve: power 0..1 maps to a short-to-deep serve, no random spread. */
  serveWithPower(power: number): boolean {
    const s = this.state;
    if (s.phase !== 'serve' || s.server !== this.humanSide) return false;
    this.launchServe(0.62 + Math.max(0, Math.min(1, power)) * 0.6);
    return true;
  }

  /** Training: start a fresh rally with the given server (no score change). */
  resetRally(server: Side, delay = 1.2): void {
    this.state.server = server;
    this.resetForServe();
    this.state.timer = delay;
  }

  /**
   * Training: partner sets the ball from `fromX` so its apex is at `toX`, `apexY`
   * (it hangs there for the spiker); counts as the team's first touch.
   */
  feedSet(side: Side, fromX: number, toX: number, apexY: number): void {
    const s = this.state;
    const b = s.ball;
    s.phase = 'rally';
    s.server = side;
    s.touches = { left: 0, right: 0 };
    s.touches[side] = 1;
    b.active = true;
    b.x = fromX;
    b.y = COURT.FLOOR - 130;
    b.lastHitBy = side;
    b.vy = -Math.sqrt(2 * GRAVITY * Math.max(40, b.y - apexY));
    b.vx = (toX - fromX) / (-b.vy / GRAVITY);
    this.spin = 0;
    this.pierceThrough = false;
    s.lastHitter = { side, slot: s.active[side] === 0 ? 1 : 0 };
  }

  /** Hand height the human hits the serve toss at. */
  private serveHitY(): number {
    const s = this.state;
    const p = s.teams[s.server][s.active[s.server]];
    return p.y - p.h - 14;
  }

  /** Human serve: hold, then a repeating toss; HIT grades against the hand, else an auto serve. */
  private stepHumanServe(dt: number): void {
    const s = this.state;
    const b = s.ball;
    const p = s.teams[s.server][s.active[s.server]];
    const dir = s.server === 'left' ? 1 : -1;
    b.x = p.x + dir * 8;
    const press = this.input.hit || this.input.pass === true;
    if (press && s.timer > 0) s.timer = 0;
    if (s.timer > 0) { b.y = p.y - 52; return; }
    this.tossT += dt;
    if (this.tossT > 1.0) this.tossT = 0;
    const t = this.tossT;
    b.y = p.y - 52 - (560 * t - 560 * t * t);
    p.action = 'serve';
    if (press && this.tossT > 0.12) {
      const q = serveQuality(b.y - this.serveHitY());
      // PASS on the serve = float serve while charges last; otherwise a normal serve.
      const float = this.input.pass === true && !this.input.hit && this.floatsLeft[s.server] > 0;
      this.launchServe(undefined, q, float);
    } else if (s.timer < -TeamSim.SERVE_WAIT && Math.abs(b.y - this.serveHitY()) < 12) {
      this.launchServe(undefined, 'OK');
    }
  }

  private launchServe(manualPower?: number, quality?: Quality, floatServe = false): void {
    const s = this.state;
    const dir = s.server === 'left' ? 1 : -1;
    const receiver: Side = s.server === 'left' ? 'right' : 'left';
    if (!quality) {
      s.ball.x = s.server === 'left' ? 220 : 1060;
      s.ball.y = 420;
    }
    const boost = this.abilities.consume(s.server, 'serve');
    // Small seeded spread so consecutive serves are not identical.
    const spread = manualPower ?? 1 + (this.rand() - 0.5) * this.serveSpread;
    s.ball.vx = dir * 850 * boost.power * spread;
    s.ball.vy = -650 * (manualPower ? 1 : 1 + (this.rand() - 0.5) * this.serveSpread * 0.5);
    if (quality) {
      const server = s.teams[s.server][s.active[s.server]];
      server.anim = 'hit';
      server.animT = 0.3;
      server.action = 'serve';
      // The serve press must not also count as a touch in the same step.
      server.hitCooldown = HIT_COOLDOWN;
      // PERFECT = a flat hard serve to the back line; EARLY/LATE float in softly.
      const target = COURT.NET_X + dir * (quality === 'PERFECT' ? 460 : quality === 'GOOD' ? 360 : 300);
      if (quality === 'PERFECT') driveTo(s.ball, dir as 1 | -1, target, 880);
      else this.aimShot(s.ball, target, COURT.NET_TOP - (quality === 'GOOD' ? 120 : 150));
      s.events.push({ type: 'timing', side: s.server, quality, kind: 'serve', x: s.ball.x, y: s.ball.y });
    }
    this.spin = boost.curve;
    // Kaito floats about every other serve while he has charges.
    const aiFloat = !quality && s.server !== this.humanSide && this.heroIds[s.server] === 'kaito'
      && this.floatsLeft[s.server] > 0 && this.rand() < 0.5;
    this.floatServe = floatServe || aiFloat;
    if (this.floatServe) {
      this.floatsLeft[s.server] -= 1;
      this.floatT = 0;
      this.spin = 0;
      // Slow, flat-ish knuckleball into the middle of the court.
      this.aimShot(s.ball, COURT.NET_X + dir * (260 + this.rand() * 120), COURT.NET_TOP - 120);
      s.events.push({ type: 'timing', side: s.server, quality: 'GOOD', kind: 'float', x: s.ball.x, y: s.ball.y });
    }
    this.pierceThrough = false;
    s.ball.active = true;
    s.ball.lastHitBy = s.server;
    s.phase = 'rally';
    s.touches = { left: 0, right: 0 };
    s.lastHitter = { side: s.server, slot: s.active[s.server] };
    s.rallyHits = 0;
    this.aiDelay[receiver] = this.aiProfile[receiver].reaction;
    this.aiMiss[receiver] = this.rand() < this.aiProfile[receiver].miss;
    s.events.push({ type: 'serve', side: s.server });
  }

  private updateActive(side: Side, dt: number): void {
    const s = this.state;
    const b = s.ball;
    if (s.phase !== 'rally' || !b.active) return;
    const onMySide = side === 'left' ? b.x < COURT.NET_X : b.x > COURT.NET_X;
    if (!onMySide || (this.timingCore && side === this.humanSide)) return;

    const landing = this.predictLandingX(b);
    const target = side === 'left' ? clamp(landing, 80, COURT.NET_X - 50) : clamp(landing, COURT.NET_X + 50, COURT.W - 80);
    const team = s.teams[side];
    const desired: 0 | 1 = Math.abs(team[0].x - target) <= Math.abs(team[1].x - target) ? 0 : 1;

    if (desired === s.active[side]) {
      s.switchTimer[side] = SWITCH_DELAY;
      return;
    }
    s.switchTimer[side] -= dt;
    if (s.switchTimer[side] <= 0) {
      s.active[side] = desired;
      s.switchTimer[side] = SWITCH_DELAY;
    }
  }

  private stepPlayer(player: TeamPlayer, input: InputState, dt: number): void {
    player.hitCooldown = Math.max(0, player.hitCooldown - dt);
    // Block = hands up; jumping at the net is how a block reaches the ball.
    player.blocking = input.block === true;
    if (player.animT > 0) {
      player.animT -= dt;
      if (player.animT <= 0) player.anim = 'idle';
    }

    const humanActive =
      player.side === this.humanSide && player.slot === this.state.active[player.side];
    const controlled = player.slot === this.state.active[player.side];
    const base = humanActive ? MOVE_SPEED : MOVE_SPEED * this.aiProfile[player.side].speed;
    const speed = base * this.abilities.speed(player.side, controlled);
    const target = input.left ? -speed : input.right ? speed : 0;
    if (target !== 0) player.vx = approach(player.vx, target, 2800 * dt);
    else player.vx = approach(player.vx, 0, 2600 * dt);

    if (input.jump && player.onGround) {
      player.vy = JUMP_V * this.abilities.sides[player.side].stats.jump;
      player.onGround = false;
      this.state.events.push({ type: 'jump', side: player.side });
    }

    player.vy += PLAYER_GRAVITY * dt;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    if (player.y >= COURT.FLOOR) {
      player.y = COURT.FLOOR;
      player.vy = 0;
      player.onGround = true;
    } else {
      player.onGround = false;
    }

    const minX = player.side === 'left' ? 60 : COURT.NET_X + 44;
    const maxX = player.side === 'left' ? COURT.NET_X - 44 : COURT.W - 60;
    player.x = clamp(player.x, minX, maxX);

    if (player.anim !== 'hit' && player.anim !== 'spike') {
      if (!player.onGround) player.anim = 'jump';
      else player.anim = Math.abs(player.vx) > 40 ? 'run' : 'idle';
    }

    if (player.blocking) {
      if (player.hitCooldown <= 0 && this.canBlock(player)) this.hitBall(player);
    } else if (humanActive && this.timingCore) {
      this.humanTouch(player, input, dt);
    } else if (input.hit && player.hitCooldown <= 0 && this.canHit(player)) {
      this.hitBall(player);
    }
  }

  /** Visible answer to every HIT press that touches nothing: a short arm swing, no penalty. */
  private swing(player: TeamPlayer): void {
    if (player.animT > 0.05) return;
    player.anim = player.onGround ? 'hit' : 'spike';
    player.action = player.onGround ? 'receive' : 'whiff';
    player.animT = 0.18;
  }

  /** Max touches per side: the human's team plays receive -> set -> attack. */
  maxTouches(side: Side): number {
    return side === this.humanSide ? 3 : 2;
  }

  /**
   * Human touches with timing: in the air HIT is a graded spike (or a whiff); on the
   * ground HIT is buffered and the receive happens on contact (automatic OK without it).
   */
  private humanTouch(player: TeamPlayer, input: InputState, dt: number): void {
    const s = this.state;
    const b = s.ball;
    if (this.pressAge >= 0) {
      this.pressAge += dt;
      if (this.pressAge > RECEIVE_BUFFER) this.pressAge = -1;
    }
    if (!b.active || s.phase !== 'rally') return;
    const side = player.side;
    const own = side === 'left' ? b.x < COURT.NET_X : b.x > COURT.NET_X;
    const firstTouch = own && s.touches[side] === 0 && b.lastHitBy !== side;
    const pass = input.pass === true && !input.hit;
    if ((input.hit || pass) && player.hitCooldown <= 0) {
      if (!player.onGround) {
        const dir = side === 'left' ? 1 : -1;
        const hx = player.x + dir * 10;
        const hy = player.y - player.h * 0.98;
        const quality = own && s.touches[side] < this.maxTouches(side) ? spikeQuality(b.x - hx, b.y - hy) : null;
        const atNet = Math.abs(player.x - COURT.NET_X) < 170;
        if (quality && pass && this.tipUnlocked && atNet) { this.hitBall(player, quality, false, true); return; }
        if (quality) { this.hitBall(player, pass ? 'GOOD' : quality, pass); return; }
        if (Math.hypot(b.x - hx, b.y - hy) < WHIFF_RANGE) {
          player.anim = 'spike';
          player.animT = 0.25;
          player.action = 'whiff';
          player.hitCooldown = 0.3;
          s.events.push({ type: 'whiff', side, x: player.x, y: hy });
          return;
        }
        this.swing(player);
      } else if (firstTouch) {
        this.pressAge = 0;
        this.pressPass = pass;
        this.swing(player);
      } else if (this.canHit(player)) {
        this.hitBall(player, pass ? 'GOOD' : undefined, pass);
        return;
      } else {
        this.swing(player);
      }
    }
    if (firstTouch && player.onGround && player.hitCooldown <= 0) {
      const platY = player.y - player.h * 0.42;
      if (Math.hypot(b.x - player.x, b.y - platY) <= RECEIVE_RADIUS && b.vy > -200) {
        const quality = receiveQuality(this.pressAge >= 0 ? this.pressAge : null);
        const passed = this.pressAge >= 0 && this.pressPass;
        this.pressAge = -1;
        this.hitBall(player, quality, passed);
      }
    }
  }

  private canBlock(player: TeamPlayer): boolean {
    const s = this.state;
    const b = s.ball;
    if (!player.blocking || !b.active) return false;
    if (b.lastHitBy === player.side || this.tipFlight) return false;
    const width = this.blockWidth(player.side);
    if (Math.abs(b.x - COURT.NET_X) > 140 * width) return false;
    // A pierced power spike beats a normal block; a widened block still holds.
    if (this.pierceThrough && this.abilities.pendingBlockWidth(player.side) <= 1) return false;
    if (s.phase !== 'rally' || s.touches[player.side] >= this.maxTouches(player.side)) return false;
    const own = player.side === 'left' ? b.x < COURT.NET_X : b.x > COURT.NET_X;
    if (!own) return false;
    const human = player.side === this.humanSide && player.slot === s.active[player.side];
    const reach = (human ? HIT_RANGE : this.aiProfile[player.side].reach + 20) * width * this.abilities.reach(player.side);
    // Reach is measured from the hands above the head.
    return Math.hypot(b.x - player.x, b.y - (player.y - player.h * 0.95)) <= reach;
  }

  /** @internal shared with TeamAi */
  canHit(player: TeamPlayer): boolean {
    const s = this.state;
    const b = s.ball;
    if (!b.active || s.phase !== 'rally') return false;
    if (s.touches[player.side] >= this.maxTouches(player.side)) return false;
    if (player.side === 'left' && b.x >= COURT.NET_X) return false;
    if (player.side === 'right' && b.x <= COURT.NET_X) return false;
    const humanActive =
      player.side === this.humanSide && player.slot === s.active[player.side];
    const side = this.abilities.sides[player.side];
    // A pierced power spike beats a normal block even when hit is held too.
    if (player.blocking && this.pierceThrough && this.abilities.pendingBlockWidth(player.side) <= 1) return false;
    const lowFirstTouch = s.touches[player.side] === 0 && b.y > player.y - player.h * 0.7;
    const receive = lowFirstTouch ? damp(side.stats.receive) * this.abilities.pendingReceiveReach(player.side) : 1;
    const block = player.blocking ? this.blockWidth(player.side) : 1;
    const base = humanActive ? HIT_RANGE + (player.blocking ? 24 : 0) : this.aiProfile[player.side].reach;
    const range = base * receive * block * this.abilities.reach(player.side);
    const cx = player.x;
    // In the air the arm is up: reach is measured from above the head, which opens a real spike window.
    const cy = player.y - player.h * (player.onGround ? 0.55 : 0.95);
    return Math.hypot(b.x - cx, b.y - cy) <= range;
  }

  private hitBall(player: TeamPlayer, quality?: Quality, pass = false, tip = false): void {
    const s = this.state;
    const b = s.ball;
    const dir = player.side === 'left' ? 1 : -1;
    const firstTouch = s.touches[player.side] === 0;
    const lowBall = b.y > player.y - player.h * 0.7;
    const teammate = s.teams[player.side][player.slot === 0 ? 1 : 0];
    const humanTeam = player.side === this.humanSide;
    const isHuman = humanTeam && player.slot === this.humanSlot;
    const graded = isHuman && quality !== undefined;
    // On the human's team every first touch is a receive-pass (partner never sends a chest-high ball straight back).
    const receive = graded ? player.onGround && firstTouch : firstTouch && (lowBall || (humanTeam && !player.blocking));
    const partnerAttacking = this.partnerAttack;
    this.partnerAttack = false;
    const partnerSpike = humanTeam && !isHuman && partnerAttacking && !player.onGround;
    const partnerSet = humanTeam && !isHuman && !partnerAttacking && s.touches[player.side] >= 1 && s.lastHitter?.side === player.side
      && s.lastHitter.slot === this.humanSlot;
    const spike = graded ? !player.onGround : !player.onGround && b.y < player.y - player.h * 0.72 && b.y < COURT.NET_TOP - 80
      && Math.abs(player.x - COURT.NET_X) < 180;
    const action: ActionKind = player.blocking ? 'block' : receive ? 'receive' : spike ? 'attack' : 'shot';
    const boost = this.abilities.consume(player.side, action);
    const power = damp(this.abilities.sides[player.side].stats.power) * boost.power;
    const receiver: Side = player.side === 'left' ? 'right' : 'left';
    const wasPierce = this.pierceThrough;
    this.spin = 0;
    this.pierceThrough = false;
    let event: SimEvent['type'] = 'hit';
    // AI attack near the net against a raised block: often a tip over it instead (Kaito almost always).
    const kaito = this.heroIds[player.side] === 'kaito';
    const attackingAi = player.side !== this.humanSide && !player.blocking && !(firstTouch && lowBall)
      && Math.abs(player.x - COURT.NET_X) < 320;
    const tipChance = attackingAi ? (this.blockerUp(receiver) ? (kaito ? 0.85 : 0.2) : kaito ? 0.12 : 0) : 0;
    const aiTip = tipChance > 0 && this.rand() < tipChance;
    this.tipFlight = false;
    // Float serve: the first touch holds only half the time; otherwise it shanks off the arms.
    const shank = this.floatServe && firstTouch && !player.blocking && this.rand() >= TeamSim.FLOAT_RECEIVE;
    this.floatServe = false;

    if (shank) {
      b.vx = -dir * (300 + this.rand() * 200);
      b.vy = -560;
      player.action = 'receive';
      event = 'shank';
    } else if (player.blocking) {
      const targetX = player.side === 'left' ? COURT.W - 120 : 120;
      // A wider block also returns the ball steeper and faster.
      this.aimShot(b, targetX, COURT.NET_TOP - (boost.width > 1 ? 30 : 70));
      player.action = 'block';
      s.events.push({ type: 'block', side: player.side });
      this.abilities.charge(player.side, 'block');
    } else if (tip || aiTip) {
      this.tip(b, player.side, receiver);
      this.tipFlight = true;
      player.anim = 'spike';
      player.action = 'shot';
      s.events.push({ type: 'timing', side: player.side, quality: quality ?? 'GOOD', kind: 'tip', x: b.x, y: b.y });
      this.abilities.charge(player.side, 'set');
    } else if (pass && isHuman) {
      // PASS: a high set to the partner's attack spot; the partner jumps and spikes.
      const q = quality ?? 'GOOD';
      const err = q === 'PERFECT' ? 0 : q === 'GOOD' || q === 'OK' ? 25 : 70;
      // Aimed a step in front of the partner, never past its attack spot.
      const front = partnerAttackX(player.side);
      const aim = player.side === 'left' ? clamp(teammate.x + 60, COURT.NET_X - 320, front) : clamp(teammate.x - 60, front, COURT.NET_X + 320);
      setTo(b, aim + (this.rand() - 0.5) * 2 * err, HAND_APEX_Y, SET_APEX_Y + 10);
      this.partnerAttack = true;
      player.action = 'set';
      event = 'set';
      s.events.push({ type: 'timing', side: player.side, quality: q, kind: 'pass', x: b.x, y: b.y });
      this.abilities.charge(player.side, 'set');
    } else if (partnerSpike) {
      const q: Quality = this.rand() < 0.15 ? 'PERFECT' : 'GOOD';
      driveTo(b, dir as 1 | -1, COURT.NET_X + dir * (this.rand() < 0.5 ? 300 : 460), (q === 'PERFECT' ? 1300 : 950) * power);
      if (q === 'PERFECT') this.pierceThrough = true;
      player.anim = 'spike';
      player.action = 'spike';
      event = 'spike';
      s.events.push({ type: 'timing', side: player.side, quality: q, kind: 'spike', x: b.x, y: b.y });
      this.abilities.charge(player.side, 'spike');
    } else if (receive && humanTeam) {
      // Human team: the receiver's grade decides how clean the pass is.
      const q = quality ?? (this.rand() < 0.75 ? 'GOOD' : 'OK');
      const err = q === 'PERFECT' ? 0 : q === 'GOOD' ? 30 : q === 'OK' ? 75 : 120;
      const jitter = (this.rand() - 0.5) * 2 * err;
      if (isHuman) {
        const flight = q === 'PERFECT' ? 1.05 : 0.95;
        const tx = clamp(setterX(player.side) + jitter, 80, COURT.W - 80);
        b.vx = (tx - b.x) / flight;
        b.vy = (COURT.FLOOR - 70 - b.y - 0.5 * GRAVITY * flight * flight) / flight;
      } else {
        setTo(b, attackX(player.side) + jitter * 0.5, HAND_APEX_Y, SET_APEX_Y + Math.abs(jitter) * 0.3);
        event = 'set';
      }
      if (graded) s.events.push({ type: 'timing', side: player.side, quality: q, kind: 'receive', x: b.x, y: b.y });
      player.action = 'receive';
      this.abilities.charge(player.side, 'receive');
    } else if (partnerSet) {
      // The partner always sets to the human's attack spot (GAME_LOOP pivot).
      setTo(b, attackX(player.side), HAND_APEX_Y, SET_APEX_Y);
      player.action = 'set';
      event = 'set';
      this.abilities.charge(player.side, 'set');
    } else if (firstTouch && lowBall) {
      // First touch: a pass to the partner; a perfect receive sets up right at the net.
      const attackSpot = player.side === 'left' ? COURT.NET_X - 130 : COURT.NET_X + 130;
      const targetX = boost.perfect
        ? attackSpot
        : player.side === 'left'
          ? clamp(teammate.x, 80, COURT.NET_X - 50)
          : clamp(teammate.x, COURT.NET_X + 50, COURT.W - 80);
      const flight = boost.perfect ? 1.15 : 1.0;
      this.abilities.charge(player.side, 'receive');
      b.vx = (targetX - b.x) / flight;
      b.vy =
        (COURT.FLOOR - b.r - b.y - 0.5 * GRAVITY * flight * flight) / flight;
      player.action = 'receive';
    } else if (spike) {
      const q: Quality = graded ? quality : this.rand() < 0.12 ? 'PERFECT' : 'GOOD';
      if (boost.feint) {
        this.feint(b, player.side, receiver);
      } else if (graded) {
        this.humanSpike(player, q, power);
      } else if (q === 'PERFECT') {
        driveTo(b, dir as 1 | -1, COURT.NET_X + dir * 430, 1250 * power);
      } else {
        const aim = this.spikeAim(player);
        b.vx = dir * 980 * power * (aim > 0 ? 0.75 : aim < 0 ? 1.1 : 1);
        b.vy = aim > 0 ? 420 : aim < 0 ? 60 : 220;
        this.pierceThrough = boost.pierce > 0 && this.rand() < boost.pierce;
      }
      if (q === 'PERFECT' && !boost.feint) this.pierceThrough = true;
      player.anim = 'spike';
      player.action = 'spike';
      event = 'spike';
      if (graded || q === 'PERFECT') s.events.push({ type: 'timing', side: player.side, quality: q, kind: 'spike', x: b.x, y: b.y });
      this.abilities.charge(player.side, 'spike');
    } else if (boost.feint) {
      this.feint(b, player.side, receiver);
      player.action = 'shot';
      this.abilities.charge(player.side, 'set');
    } else {
      const distance = (player.onGround ? 620 : 430) * power;
      const minTarget = dir > 0 ? COURT.NET_X + 250 : 90;
      const maxTarget = dir > 0 ? COURT.W - 90 : COURT.NET_X - 250;
      const targetX = clamp(b.x + dir * distance, minTarget, maxTarget);
      const clearance = player.onGround ? COURT.NET_TOP - 65 : COURT.NET_TOP - 60;
      this.aimShot(b, targetX, clearance);
      player.action = 'shot';
      this.abilities.charge(player.side, 'set');
    }
    if (player.anim !== 'spike') player.anim = 'hit';
    if (event !== 'hit') s.events.push({ type: 'hit', side: player.side, x: b.x, y: b.y });
    s.events.push({ type: event, side: player.side, x: b.x, y: b.y });

    s.touches[player.side] += 1;
    s.lastHitter = { side: player.side, slot: player.slot };
    s.rallyHits += 1;
    player.animT = 0.3;
    player.hitCooldown = HIT_COOLDOWN;
    player.vx = 0;
    b.lastHitBy = player.side;
    this.aiMiss[player.side] = false;

    const profile = this.aiProfile[receiver];
    this.aiDelay[receiver] = Math.max(this.aiDelay[receiver], profile.reaction);
    this.aiMiss[receiver] = this.rand() < profile.miss;
    this.aiBlockTry[receiver] = action !== 'receive' && this.rand() < profile.block;
    this.aiBlockTry[player.side] = false;
    if (wasPierce && action === 'block') this.pierceThrough = false;
  }

  /** Graded human spike: power and angle from the timing, aim from the stick. */
  private humanSpike(player: TeamPlayer, q: Quality, power: number): void {
    const b = this.state.ball;
    const dir = player.side === 'left' ? 1 : -1;
    const aim = this.spikeAim(player);
    const depth = aim > 0 ? 250 : aim < 0 ? 560 : 420;
    const target = clamp(COURT.NET_X + dir * depth, 80, COURT.W - 80);
    if (q === 'EARLY') {
      // Ball still above the hand: only a soft push that floats over.
      this.aimShot(b, COURT.NET_X + dir * 330, COURT.NET_TOP - 110);
      return;
    }
    driveTo(b, dir as 1 | -1, target, (q === 'LATE' ? 760 : 980) * SPIKE_POWER[q] * power);
  }

  /** Any player of `side` up in a block at the net. */
  private blockerUp(side: Side): boolean {
    return this.state.teams[side].some((p) => p.blocking && Math.abs(p.x - COURT.NET_X) < 130);
  }

  /** Tip: a soft lob over the block's hands that drops just behind it. */
  private tip(b: BallState, side: Side, receiver: Side): void {
    const dir = side === 'left' ? 1 : -1;
    this.aimShot(b, COURT.NET_X + dir * (125 + this.rand() * 60), COURT.NET_TOP - 150);
    this.aiDelay[receiver] = this.aiProfile[receiver].reaction + 0.2;
  }

  /** Short drop shot just over the net; the defenders read it late. */
  private feint(b: BallState, side: Side, receiver: Side): void {
    const targetX = side === 'left' ? COURT.NET_X + 110 : COURT.NET_X - 110;
    this.aimShot(b, targetX, COURT.NET_TOP - 25);
    this.aiDelay[receiver] = this.aiProfile[receiver].reaction + 0.25;
  }

  /** +1 toward the net, -1 away, 0 neutral; only the human aims. */
  private spikeAim(player: TeamPlayer): number {
    const human = player.side === this.humanSide && player.slot === this.state.active[player.side];
    if (!human) return 0;
    const forward = player.side === 'left' ? this.input.right : this.input.left;
    const back = player.side === 'left' ? this.input.left : this.input.right;
    return forward ? 1 : back ? -1 : 0;
  }

  private blockWidth(side: Side): number {
    return damp(this.abilities.sides[side].stats.block) * this.abilities.pendingBlockWidth(side);
  }

  /** AI sides fire their special after a short delay, a power serve only on their own serve. */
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
    if (this.floatServe) {
      // Knuckleball wobble: the ball dances on its way over.
      this.floatT += dt;
      b.y += Math.sin(this.floatT * 17) * 1.4;
      b.x += Math.cos(this.floatT * 11) * 0.8;
    }
    b.vy += GRAVITY * (1 + this.spin) * dt;
    b.vx *= Math.max(0, 1 - 0.08 * dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    const crossed =
      (prevX < COURT.NET_X && b.x >= COURT.NET_X) ||
      (prevX > COURT.NET_X && b.x <= COURT.NET_X);

    if (crossed) {
      const receiver: Side = prevX < COURT.NET_X ? 'right' : 'left';
      s.touches[receiver] = 0;
      s.lastHitter = null;
      s.switchTimer[receiver] = SWITCH_DELAY;
    }

    if (crossed && b.y + b.r > COURT.NET_TOP && b.y - b.r < COURT.FLOOR) {
      const fromLeft = prevX < COURT.NET_X;
      b.x = COURT.NET_X + (fromLeft ? -b.r - 2 : b.r + 2);
      b.vx = -b.vx * 0.45;
      b.vy *= 0.5;
      s.events.push({ type: 'net', x: b.x, y: b.y });
    }

    // Past a back wall = out: the side that touched it last loses the rally.
    if (b.x - b.r <= 0 || b.x + b.r >= COURT.W) {
      b.active = false;
      const fallback: Side = b.x - b.r <= 0 ? 'right' : 'left';
      this.awardPoint(b.lastHitBy ? (b.lastHitBy === 'left' ? 'right' : 'left') : fallback);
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
    const loser: Side = winner === 'left' ? 'right' : 'left';
    if (this.secondChance[loser] && this.isMatchPoint(winner)) {
      // Deciding point is replayed without scoring; serve stays with the saved side.
      this.secondChance[loser] = false;
      s.phase = 'point';
      s.timer = 1.35;
      s.pointWinner = null;
      s.server = loser;
      s.events.push({ type: 'saved', side: loser });
      return;
    }
    s.score[winner] += 1;
    this.abilities.charge(winner, 'point');
    s.phase = 'point';
    s.timer = 1.35;
    s.pointWinner = winner;
    s.events.push({ type: 'point', side: winner });

    const own = s.score[winner];
    const other = s.score[winner === 'left' ? 'right' : 'left'];
    if (winsSet(own, other)) {
      s.phase = 'match';
      s.timer = 0;
      s.matchWinner = winner;
      s.events.push({ type: 'match', side: winner });
    } else {
      s.server = winner;
    }
  }

  /** @internal shared with TeamAi */
  predictLandingX(b: BallState): number {
    const y1 = COURT.FLOOR - b.r;
    const g = GRAVITY * (1 + this.spin);
    const disc = b.vy * b.vy + 2 * g * (y1 - b.y);
    if (disc < 0) return b.x;
    const t = (-b.vy + Math.sqrt(disc)) / g;
    return b.x + b.vx * t;
  }

  private rand(): number {
    this.rng = (this.rng * 1664525 + 1013904223) >>> 0;
    return this.rng / 0x100000000;
  }
}
