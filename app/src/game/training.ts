import trainingJson from '../data/training.json';
import difficultyJson from '../data/difficulty.json';
import type { SaveData } from '../services/types';
import { COURT, type Quality } from './Sim';
import { TeamSim, type AiProfile } from './TeamSim';
import { SET_APEX_Y, attackX, setterX } from './Timing';

export type DrillId = 'serve' | 'spike' | 'receive';

export interface DrillDef {
  id: DrillId;
  nameKey: string;
  hintKey: string;
  shots: number;
  /** Hits needed for 1/2/3 stars. */
  stars: [number, number, number];
  /** PERFECT touches also required for 3 stars. */
  strongFor3: number;
  reward: number;
}

export interface ShotResult { hit: boolean; strong: boolean; quality: Quality | null }

export const DRILLS = trainingJson as DrillDef[];
const PASSIVE = (difficultyJson as { passive: AiProfile }).passive;
const HARD = (difficultyJson as { quick: Record<string, AiProfile> }).quick.hard;

const SHOT_TIMEOUT = 6;
const NEXT_DELAY = 0.9;
const GOOD: Quality[] = ['GOOD', 'PERFECT'];

export const drillById = (id: string | null | undefined): DrillDef | undefined => DRILLS.find((drill) => drill.id === id);

export const starsFor = (def: DrillDef, hits: number, strong: number): number => {
  let stars = 0;
  def.stars.forEach((need, i) => { if (hits >= need && (i < 2 || strong >= def.strongFor3)) stars = i + 1; });
  return stars;
};

/** Best stars are kept; the first star-earning run pays the reward (TZ §5.5). */
export const applyTrainingResult = (save: SaveData, def: DrillDef, stars: number): { save: SaveData; coins: number; firstClear: boolean } => {
  const prev = save.training[def.id] ?? 0;
  const firstClear = prev === 0 && stars > 0;
  const coins = firstClear ? def.reward : 0;
  if (stars <= prev && !coins) return { save, coins, firstClear };
  return {
    save: {
      ...save,
      training: { ...save.training, [def.id]: Math.max(prev, stars) },
      economy: { ...save.economy, coins: save.economy.coins + coins },
    },
    coins,
    firstClear,
  };
};

/**
 * Drills on the match's timing core (R1): the same toss serve, partner set + spike
 * and graded receive as in a match. A hit is a GOOD/PERFECT touch that works (serve
 * or spike scores, receive is clean); PERFECT also counts as strong.
 */
export class DrillRunner {
  shot = 0;
  hits = 0;
  strong = 0;
  last: ShotResult | null = null;
  private wait = 0;
  private elapsed = 0;
  private live = false;
  private quality: Quality | null = null;

  constructor(readonly def: DrillDef, readonly sim: TeamSim) {
    sim.setHumanSide('left');
    sim.timingCore = true;
    sim.specialsEnabled = false;
    sim.partnerPassive = def.id === 'receive';
    sim.serveSpread = def.id === 'receive' ? 0.3 : 0.12;
    sim.setAiProfile('right', def.id === 'receive' ? { ...PASSIVE, reaction: HARD.reaction } : PASSIVE);
    sim.reset();
    this.nextShot();
  }

  get done(): boolean {
    return this.shot >= this.def.shots && !this.live && this.wait <= 0;
  }

  get stars(): number {
    return starsFor(this.def, this.hits, this.strong);
  }

  /** True while a shot is in play. */
  get active(): boolean {
    return this.live;
  }

  /** Call after each sim.step(), before the caller clears sim events. */
  update(dt: number): void {
    const s = this.sim.state;
    if (!this.live) {
      if (this.wait > 0) {
        this.wait -= dt;
        if (this.wait <= 0 && this.shot < this.def.shots) this.nextShot();
      }
      return;
    }
    // The shot clock waits while the player lines up the serve toss.
    if (!(this.def.id === 'serve' && s.phase === 'serve')) this.elapsed += dt;
    let ended: ShotResult | null = null;
    for (const event of s.events) {
      if (event.type === 'timing' && event.side === 'left' && event.kind === this.def.id && event.quality) this.quality = event.quality;
      if (this.def.id === 'receive' && event.type === 'timing' && event.kind === 'receive' && event.side === 'left') {
        ended = this.result(GOOD.includes(event.quality ?? 'OK'));
      }
      if (event.type === 'point' && !ended) {
        // AI serve into the net in the receive drill: re-serve, the shot does not count.
        if (this.def.id === 'receive' && event.side === 'left') { this.reserve(); return; }
        ended = this.result(event.side === 'left' && this.quality !== null && GOOD.includes(this.quality));
      }
    }
    if (!ended && this.elapsed > SHOT_TIMEOUT) ended = this.result(false);
    if (ended) this.endShot(ended);
  }

  private result(hit: boolean): ShotResult {
    return { hit, strong: hit && this.quality === 'PERFECT', quality: this.quality };
  }

  private reserve(): void {
    this.elapsed = 0;
    this.sim.resetRally('right', 1.0);
  }

  private endShot(result: ShotResult): void {
    this.live = false;
    this.last = result;
    this.shot += 1;
    if (result.hit) this.hits += 1;
    if (result.strong) this.strong += 1;
    this.wait = NEXT_DELAY;
    // Park the sim: nobody serves until the next shot is set up.
    this.sim.manualServe = true;
    this.sim.resetRally('left', 99);
  }

  private nextShot(): void {
    this.elapsed = 0;
    this.quality = null;
    this.live = true;
    if (this.def.id === 'serve') {
      this.sim.manualServe = false;
      this.sim.resetRally('left', 0.4);
    } else if (this.def.id === 'spike') {
      // The partner sets from the setter spot to the attack spot; the player starts a step back.
      this.sim.manualServe = true;
      this.sim.resetRally('left', 99);
      const s = this.sim.state;
      const partner = s.teams.left[this.sim.humanSlot === 0 ? 1 : 0];
      partner.x = setterX('left');
      s.teams.left[this.sim.humanSlot].x = COURT.NET_X - 230;
      this.sim.feedSet('left', partner.x, attackX('left') - 25, SET_APEX_Y);
      partner.action = 'set';
    } else {
      this.sim.manualServe = false;
      this.sim.resetRally('right', 1.0);
    }
  }
}
