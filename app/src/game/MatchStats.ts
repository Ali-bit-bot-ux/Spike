import type { Side, SimEvent } from './Sim';

export interface MatchStatsSnapshot {
  points: number;
  aces: number;
  blocks: number;
  spikePoints: number;
  bestStreak: number;
  specials: number;
  rallies: number;
}

/**
 * Per-match stats for one team, built only from sim events so the sim stays
 * unaware of objectives. Ace = point won on own serve with no touch by the receivers.
 */
export class MatchStats {
  private data: MatchStatsSnapshot = MatchStats.empty();
  private server: Side | null = null;
  private receiverTouched = false;
  /** Kind of each team's latest touch; a dig by the other team does not erase a spike. */
  private lastKind: Record<Side, 'spike' | 'other' | null> = { left: null, right: null };
  private streak = 0;

  constructor(private side: Side) {}

  static empty(): MatchStatsSnapshot {
    return { points: 0, aces: 0, blocks: 0, spikePoints: 0, bestStreak: 0, specials: 0, rallies: 0 };
  }

  reset(): void {
    this.data = MatchStats.empty();
    this.server = null;
    this.receiverTouched = false;
    this.lastKind = { left: null, right: null };
    this.streak = 0;
  }

  get snapshot(): MatchStatsSnapshot {
    return { ...this.data };
  }

  onSpecial(side: Side): void {
    if (side === this.side) this.data.specials += 1;
  }

  onEvent(event: SimEvent): void {
    const side = event.side;
    switch (event.type) {
      case 'serve':
        this.server = side ?? null;
        this.receiverTouched = false;
        this.lastKind = { left: null, right: null };
        this.data.rallies += 1;
        break;
      case 'hit':
      case 'spike':
        if (side && side !== this.server) this.receiverTouched = true;
        if (side) this.lastKind[side] = event.type === 'spike' ? 'spike' : 'other';
        break;
      case 'block':
        if (side === this.side) this.data.blocks += 1;
        break;
      case 'point':
        this.onPoint(side);
        break;
      default:
        break;
    }
  }

  private onPoint(winner: Side | undefined): void {
    if (winner !== this.side) {
      this.streak = 0;
      return;
    }
    this.data.points += 1;
    this.streak += 1;
    this.data.bestStreak = Math.max(this.data.bestStreak, this.streak);
    if (this.server === this.side && !this.receiverTouched) this.data.aces += 1;
    if (this.lastKind[this.side] === 'spike') this.data.spikePoints += 1;
  }
}
