import type * as Phaser from 'phaser';
import type { TeamSim } from '../game/TeamSim';
import type { SaveData, Services } from '../services/types';

export interface SpikeDebug {
  game: Phaser.Game;
  scene?: Phaser.Scene;
  services?: Services;
  save?: SaveData;
  sim?: TeamSim;
  selfTest?: () => unknown;
  careerCheck?: (runs?: number) => unknown;
  renderMusic?: (track: 'title' | 'match', seconds: number) => Promise<AudioBuffer>;
  blockRun?: (opp: string, seconds?: number) => unknown;
  botRun?: (seconds: number, seed?: number, sloppy?: number, passer?: boolean, tipper?: boolean, opp?: string, floater?: boolean) => unknown;
}

declare global {
  interface Window {
    __spike?: SpikeDebug;
  }
}

/** QA build hooks: only with ?debug=1 (cheats, mock ads) or ?qa=1 (automation hooks, no cheats). */
const params = new URLSearchParams(location.search);
export const QA_MODE = params.get('debug') === '1' || params.get('qa') === '1';

/** Publishes the automation hook (window.__spike) in QA mode only; release players never get it. */
export const exposeDebug = (hook: SpikeDebug): void => {
  if (QA_MODE) window.__spike = hook;
};

/** A QA-only URL flag (e.g. ?scene=, ?freeze): ignored in normal play. */
export const qaParam = (name: string): string | null => (QA_MODE ? params.get(name) : null);
