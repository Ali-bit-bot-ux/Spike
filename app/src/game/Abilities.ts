import type { Side } from './Sim';
import { METER, type AbilityDef, type ChargeKind, type HeroStats } from './content';

/** An armed one-shot effect expires if unused (GAME_LOOP §8: 3–6 s or one action). */
export const ARMED_WINDOW = 6;

/** Action kinds an armed one-shot ability can attach to. */
/** attack = spike; shot = any other ball sent over the net. */
export type ActionKind = 'receive' | 'attack' | 'shot' | 'block' | 'serve';

export interface SideAbility {
  def: AbilityDef | undefined;
  stats: HeroStats;
  meter: number;
  cooldown: number;
  /** One-shot effect waiting for its action. */
  armed: boolean;
  /** Seconds left before an unused armed effect expires. */
  armedLeft: number;
  /** Remaining seconds of a timed effect (movement/team). */
  active: number;
  /** Rewarded refill already used this match. */
  refilled: boolean;
}

/** Modifiers handed to the sim when an action consumes an armed ability. */
export interface ActionBoost {
  power: number;
  pierce: number;
  feint: boolean;
  perfect: boolean;
  width: number;
  curve: number;
}

const NO_BOOST: ActionBoost = { power: 1, pierce: 0, feint: false, perfect: false, width: 1, curve: 0 };

const MATCHES: Record<AbilityDef['type'], ActionKind[]> = {
  next_hit: ['attack'],
  next_receive: ['receive'],
  next_block: ['block'],
  next_serve: ['serve'],
  next_action: ['receive', 'attack', 'shot', 'block', 'serve'],
  movement: [],
  team: [],
};

export type AbilityEvent =
  | { type: 'activated'; side: Side; id: string }
  | { type: 'consumed'; side: Side; id: string }
  | { type: 'expired'; side: Side; id: string }
  | { type: 'refilled'; side: Side };

const fresh = (def: AbilityDef | undefined, stats: HeroStats): SideAbility => ({
  def, stats, meter: 0, cooldown: 0, armed: false, armedLeft: 0, active: 0, refilled: false,
});

/** Per-match special meter and abilities for both sides; data-driven by abilities.json. */
export class AbilityEngine {
  sides: Record<Side, SideAbility>;
  events: AbilityEvent[] = [];
  /** Bosses charge faster (difficulty.json boss.chargeMul); survives reset(). */
  private chargeMul: Record<Side, number> = { left: 1, right: 1 };

  constructor(left: { def: AbilityDef | undefined; stats: HeroStats }, right: { def: AbilityDef | undefined; stats: HeroStats }) {
    this.sides = { left: fresh(left.def, left.stats), right: fresh(right.def, right.stats) };
  }

  reset(): void {
    for (const side of ['left', 'right'] as const) {
      const s = this.sides[side];
      this.sides[side] = fresh(s.def, s.stats);
    }
    this.events.length = 0;
  }

  /** `live` = ball in play: effect timers only run then, so a press between points is not wasted. */
  step(dt: number, live = true): void {
    for (const side of ['left', 'right'] as const) {
      const s = this.sides[side];
      if (s.active > 0) {
        if (!live) continue;
        s.active = Math.max(0, s.active - dt);
        if (s.active === 0 && s.def) s.cooldown = s.def.cooldown;
      } else if (s.armed) {
        if (!live) continue;
        s.armedLeft -= dt;
        if (s.armedLeft <= 0 && s.def) {
          s.armed = false;
          s.cooldown = s.def.cooldown;
          this.events.push({ type: 'expired', side, id: s.def.id });
        }
      } else {
        s.cooldown = Math.max(0, s.cooldown - dt);
      }
    }
  }

  charge(side: Side, kind: ChargeKind): void {
    const s = this.sides[side];
    // No charging while an effect is armed or running, so the meter reads as a fresh cycle.
    if (s.armed || s.active > 0) return;
    s.meter = Math.min(METER.max, s.meter + METER.charge[kind] * this.chargeMul[side]);
  }

  setChargeMultiplier(side: Side, value: number): void {
    this.chargeMul[side] = value;
  }

  ready(side: Side): boolean {
    const s = this.sides[side];
    return !!s.def && s.meter >= METER.max && s.cooldown <= 0 && !s.armed && s.active <= 0;
  }

  activate(side: Side): boolean {
    if (!this.ready(side)) return false;
    const s = this.sides[side];
    const def = s.def!;
    s.meter = 0;
    if (def.type === 'movement' || def.type === 'team') s.active = def.duration;
    else { s.armed = true; s.armedLeft = ARMED_WINDOW; }
    this.events.push({ type: 'activated', side, id: def.id });
    return true;
  }

  /** Rewarded refill: instantly fills the meter, once per match. */
  refill(side: Side): boolean {
    const s = this.sides[side];
    if (s.refilled || !s.def) return false;
    s.refilled = true;
    s.meter = METER.max;
    this.events.push({ type: 'refilled', side });
    return true;
  }

  /** Consumes an armed one-shot ability if it applies to this action. */
  consume(side: Side, action: ActionKind): ActionBoost {
    const s = this.sides[side];
    if (!s.armed || !s.def || !this.applies(s.def, action)) return NO_BOOST;
    s.armed = false;
    s.cooldown = s.def.cooldown;
    this.events.push({ type: 'consumed', side, id: s.def.id });
    const p = s.def.params;
    const quality = s.def.type === 'next_action' ? p.quality ?? 1 : 1;
    return {
      power: (p.power ?? 1) * quality,
      pierce: p.pierceBlock ?? 0,
      feint: p.short === true,
      perfect: s.def.type === 'next_receive' || (s.def.type === 'next_action' && action === 'receive'),
      width: (p.width ?? 1) * quality,
      curve: p.curve ?? 0,
    };
  }

  /** Power spike waits for a real spike; a feint also works on any shot over the net. */
  private applies(def: AbilityDef, action: ActionKind): boolean {
    if (def.type === 'next_hit' && def.params.short === true && action === 'shot') return true;
    return MATCHES[def.type].includes(action);
  }

  /** Width multiplier for an armed block that has not been consumed yet. */
  pendingBlockWidth(side: Side): number {
    const s = this.sides[side];
    if (!s.armed || !s.def || !MATCHES[s.def.type].includes('block')) return 1;
    return (s.def.params.width ?? 1) * (s.def.type === 'next_action' ? s.def.params.quality ?? 1 : 1);
  }

  /** Reach bonus for an armed receive (perfect receive pulls the ball in). */
  pendingReceiveReach(side: Side): number {
    const s = this.sides[side];
    if (!s.armed || !s.def || !MATCHES[s.def.type].includes('receive')) return 1;
    return 1.2;
  }

  /** Speed multiplier from timed effects; movement abilities only boost the controlled player. */
  speed(side: Side, controlled: boolean): number {
    const s = this.sides[side];
    const base = s.stats.speed;
    if (s.active <= 0 || !s.def) return base;
    if (s.def.type === 'team') return base * (s.def.params.speed ?? 1);
    if (s.def.type === 'movement' && controlled) return base * (s.def.params.speed ?? 1);
    return base;
  }

  /** Reach multiplier from a running team buff ("faster and more precise"). */
  reach(side: Side): number {
    const s = this.sides[side];
    return s.active > 0 && s.def?.type === 'team' ? 1.1 : 1;
  }
}
