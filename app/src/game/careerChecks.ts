import { MatchStats } from './MatchStats';
import { TeamSim } from './TeamSim';
import {
  CAREER, applyCareerResult, bossChargeMul, careerProfile, nodeById, parseObjective, playerProxyProfile,
  type CareerNode,
} from './career';
import type { SaveData } from '../services/types';

export interface CareerNodeCheck {
  node: string;
  wins: number;
  runs: number;
  bestStars: number;
  /** How many runs met each objective (index matches node.objectives). */
  objectiveHits: number[];
  avgScore: string;
}

const STEP = 1 / 60;

/** One AI-vs-AI match: left plays as a skilled-human stand-in (difficulty.json playerProxy). */
export const simulateCareerMatch = (node: CareerNode, seed: number, hero = 'kira') => {
  const sim = new TeamSim();
  sim.setHeroes(hero, node.opponent);
  sim.abilities.setChargeMultiplier('right', bossChargeMul(node));
  sim.setHumanSide(null);
  sim.setAiProfile('left', playerProxyProfile());
  sim.setAiProfile('right', careerProfile(node));
  sim.seed(seed);
  sim.reset();
  const stats = new MatchStats('left');
  for (let i = 0; i < 60 * 600 && sim.state.phase !== 'match'; i += 1) {
    sim.step(STEP);
    for (const event of sim.state.events) stats.onEvent(event);
    for (const event of sim.abilities.events) if (event.type === 'activated') stats.onSpecial(event.side);
    sim.state.events.length = 0;
    sim.abilities.events.length = 0;
  }
  const score = { ...sim.state.score };
  return { won: sim.state.matchWinner === 'left', score, stats: stats.snapshot };
};

/** "All 10 passable" proxy (ROADMAP 2.2): every node is won at least once over `runs` seeds. */
export const runCareerChecks = (runs = 6): CareerNodeCheck[] => CAREER.map((node) => {
  let wins = 0;
  let bestStars = 0;
  let left = 0;
  let right = 0;
  const objectiveHits = node.objectives.map(() => 0);
  for (let r = 0; r < runs; r += 1) {
    const outcome = simulateCareerMatch(node, 1000 + r * 7919);
    left += outcome.score.left;
    right += outcome.score.right;
    if (outcome.won) wins += 1;
    const { report } = applyCareerResult(emptySave(), node, outcome);
    bestStars = Math.max(bestStars, report.stars);
    report.met.forEach((hit, i) => { if (hit) objectiveHits[i] += 1; });
  }
  return { node: node.id, wins, runs, bestStars, objectiveHits, avgScore: `${(left / runs).toFixed(1)}:${(right / runs).toFixed(1)}` };
});

/** Save-flow check: clearing c1..c10 in order unlocks courts, star heroes and both bosses. */
export const runCareerFlowCheck = (): { ok: boolean; detail: string } => {
  let save = emptySave();
  const outcome = { won: true, score: { left: 11, right: 3 }, stats: { points: 11, aces: 5, blocks: 5, spikePoints: 5, bestStreak: 6, specials: 3, rallies: 14 } };
  for (const node of CAREER) save = applyCareerResult(save, node, outcome).save;
  const objectivesParsed = CAREER.every((node) => node.objectives.map(parseObjective).every((o) => o.kind && Number.isFinite(o.value)));
  const ok = save.progress.cleared.length === 10 && ['mika', 'kaito', 'sora', 'yui', 'aoi'].every((h) => save.unlocks.heroes.includes(h))
    && ['beach', 'night'].every((c) => save.unlocks.courts.includes(c)) && objectivesParsed && !!nodeById('c10');
  return { ok, detail: `stars ${Object.values(save.progress.stars).reduce((a, b) => a + b, 0)}, coins ${save.economy.coins}, heroes ${save.unlocks.heroes.length}` };
};

const emptySave = (): SaveData => ({
  schemaVersion: 1,
  settings: { lang: 'en', music: 70, sfx: 90, hints: true, bindings: { p1: {}, p2: {} } },
  progress: { stars: {}, cleared: [] },
  economy: { coins: 0, ownedSkins: [], equipped: { hero: 'kira', skin: 'default', ball: 'default', court: 'gym' }, rewardedSkin: false },
  training: { serve: 0, spike: 0, receive: 0 },
  stats: { matches: 0, wins: 0, rallies: 0 },
  unlocks: { heroes: ['kira', 'ren', 'taro'], courts: ['gym'] },
});
