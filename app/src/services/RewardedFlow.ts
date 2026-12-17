import type { AdsPlacement, SaveData, Services } from './types';

/** Matches a new player must finish before any rewarded offer is shown (GAME_LOOP §14). */
export const ONBOARDING_MATCHES = 2;

export type RewardedOutcome = 'rewarded' | 'no-reward';

/**
 * Per-match rewarded policy: one offer per placement, hidden during onboarding
 * and when ads are unavailable. Reward is granted only on a finished ad.
 */
export class RewardedFlow {
  private offered = new Set<AdsPlacement>();
  private busy = false;

  constructor(private services: Services, private getSave: () => SaveData, private gateOff = false) {}

  resetMatch(): void {
    this.offered.clear();
  }

  get playing(): boolean {
    return this.busy;
  }

  async canOffer(placement: AdsPlacement): Promise<boolean> {
    if (this.busy || this.offered.has(placement)) return false;
    if (!this.gateOff && this.getSave().stats.matches < ONBOARDING_MATCHES) return false;
    try {
      return await this.services.ads.isAvailable();
    } catch {
      return false;
    }
  }

  /** Marks the placement as used for this match; call when the offer is shown. */
  markOffered(placement: AdsPlacement): void {
    this.offered.add(placement);
  }

  /** `isCurrent` false means the caller left (scene shut down): gameplay is not restarted. */
  async play(placement: AdsPlacement, isCurrent: () => boolean = () => true): Promise<RewardedOutcome> {
    if (this.busy) return 'no-reward';
    this.busy = true;
    this.offered.add(placement);
    const { platform, audio } = this.services;
    platform.gameplayStop();
    try {
      // Mute only once the ad actually starts (CrazyGames ad requirements).
      const finished = await this.services.ads.showRewarded(placement, () => audio.setMuted(true, 'ad'));
      return finished ? 'rewarded' : 'no-reward';
    } catch {
      return 'no-reward';
    } finally {
      audio.setMuted(false, 'ad');
      if (isCurrent()) platform.gameplayStart();
      this.busy = false;
    }
  }
}
