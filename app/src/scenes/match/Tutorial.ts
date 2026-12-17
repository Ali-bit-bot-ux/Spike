import { COURT } from '../../game/Sim';
import type { TeamSim } from '../../game/TeamSim';

/**
 * 30-second onboarding (R1.6): context prompts during the first match, one line at a
 * time, never blocking play. Ends after ~30 s of rallies or once the player has a
 * clean receive and a GOOD+ spike. SKIP is shown from the first second.
 */
export class Tutorial {
  active: boolean;
  private playTime = 0;
  private receives = 0;
  private spikes = 0;
  private doneT = 0;

  constructor(enabled: boolean) {
    this.active = enabled;
  }

  /** Counts graded touches so the prompts stop once they are learnt. */
  onTiming(kind: string | undefined, quality: string | undefined): void {
    if (!this.active) return;
    if (kind === 'receive' && quality !== 'OK') this.receives += 1;
    if (kind === 'spike' && (quality === 'GOOD' || quality === 'PERFECT')) this.spikes += 1;
  }

  skip(): void {
    this.active = false;
  }

  /** Returns the i18n key of the prompt to show ('' = none). */
  update(dt: number, sim: TeamSim): string {
    if (!this.active) return '';
    if (this.doneT > 0) {
      this.doneT -= dt;
      if (this.doneT <= 0) this.active = false;
      if (!this.active) return '';
      return this.doneT > 2.2 ? 'tut.pass' : 'tut.done';
    }
    const s = sim.state;
    if (s.phase === 'rally') this.playTime += dt;
    if (this.playTime > 30 || (this.receives >= 1 && this.spikes >= 1)) {
      // Last tip before the wrap-up: the PASS alternative to attacking yourself.
      this.doneT = 5;
      return 'tut.pass';
    }
    if (s.phase === 'serve' && s.server === 'left') return 'tut.serve';
    if (s.phase !== 'rally' || !s.ball.active) return '';
    const b = s.ball;
    const ours = b.x < COURT.NET_X;
    const last = s.lastHitter;
    if (ours && last?.side === 'left' && last.slot !== sim.humanSlot) return 'tut.spike';
    if (s.touches.left === 0 && b.lastHitBy === 'right' && sim.predictLandingX(b) < COURT.NET_X) return 'tut.receive';
    return '';
  }
}
