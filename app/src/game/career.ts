import careerJson from '../data/career.json';
import economyJson from '../data/economy.json';
import difficultyJson from '../data/difficulty.json';
import type { SaveData } from '../services/types';
import type { MatchStatsSnapshot } from './MatchStats';
import { AI_MEDIUM, type AiProfile } from './TeamSim';

export type CourtId = 'gym' | 'beach' | 'night';
export type ObjectiveKind = 'win' | 'diff' | 'aces' | 'blocks' | 'spikes' | 'streak' | 'special';

export interface CareerNode {
  id: string;
  order: number;
  court: CourtId;
  opponent: string;
  difficulty: number;
  boss: boolean;
  objectives: string[];
  unlocks?: string;
}

export interface Objective {
  kind: ObjectiveKind;
  value: number;
  /** i18n key, `{n}` is replaced by value. */
  key: string;
}

export type NodeStatus = 'available' | 'cleared' | 'locked-prev' | 'locked-stars';

export interface MatchOutcome {
  won: boolean;
  score: { left: number; right: number };
  stats: MatchStatsSnapshot;
}

export interface CareerReport {
  nodeId: string;
  won: boolean;
  stars: number;
  met: boolean[];
  objectives: Objective[];
  coins: number;
  firstClear: boolean;
  newHeroes: string[];
  newCourts: string[];
  bossHero: string | null;
}

export const CAREER = careerJson as CareerNode[];
const ECONOMY = economyJson as {
  careerFirst: { base: number; perStar: number };
  careerRepeat: { base: number; perStar: number };
  starUnlocks: Record<string, number>;
};
const DIFFICULTY = difficultyJson as {
  quick: Record<'low' | 'medium' | 'hard', AiProfile>;
  career: { levels: number; from: 'low' | 'medium' | 'hard'; to: 'low' | 'medium' | 'hard' };
  partner: 'low' | 'medium' | 'hard';
  boss: { reach: number; chargeMul: number };
  playerProxy: AiProfile;
};

const COURTS: CourtId[] = ['gym', 'beach', 'night'];
const HERO_IDS = ['sora', 'yui', 'aoi'];

export const nodeById = (id: string | null | undefined): CareerNode | undefined => CAREER.find((node) => node.id === id);

export const parseObjective = (raw: string): Objective => {
  const [kind, value] = raw.split(':');
  const n = Number(value ?? 0);
  return { kind: kind as ObjectiveKind, value: Number.isFinite(n) ? n : 0, key: `objective.${kind}` };
};

export const totalStars = (save: SaveData): number =>
  Object.values(save.progress.stars).reduce((sum, value) => sum + value, 0);

/** Stars needed to open a court (gym is free). */
export const courtThreshold = (court: CourtId): number => (court === 'gym' ? 0 : ECONOMY.starUnlocks[court] ?? 0);

export const nodeStatus = (save: SaveData, node: CareerNode): NodeStatus => {
  if (save.progress.cleared.includes(node.id)) return 'cleared';
  const prev = CAREER.find((item) => item.order === node.order - 1);
  if (prev && !save.progress.cleared.includes(prev.id)) return 'locked-prev';
  if (totalStars(save) < courtThreshold(node.court)) return 'locked-stars';
  return 'available';
};

/** PLAY target: first uncleared playable node, else the cleared node with the fewest stars. */
export const nextNode = (save: SaveData): CareerNode => {
  const open = CAREER.find((node) => nodeStatus(save, node) === 'available');
  if (open) return open;
  const cleared = CAREER.filter((node) => nodeStatus(save, node) === 'cleared');
  if (!cleared.length) return CAREER[0];
  return cleared.reduce((best, node) =>
    (save.progress.stars[node.id] ?? 0) < (save.progress.stars[best.id] ?? 0) ? node : best);
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Opponent AI for a career level 1..9 (low -> hard), bosses reach a bit further. */
export const careerProfile = (node: CareerNode): AiProfile => {
  const from = DIFFICULTY.quick[DIFFICULTY.career.from];
  const to = DIFFICULTY.quick[DIFFICULTY.career.to];
  const t = Math.max(0, Math.min(1, (node.difficulty - 1) / (DIFFICULTY.career.levels - 1)));
  const profile: AiProfile = {
    speed: lerp(from.speed, to.speed, t),
    reaction: lerp(from.reaction, to.reaction, t),
    miss: lerp(from.miss, to.miss, t),
    reach: lerp(from.reach, to.reach, t),
    block: lerp(from.block, to.block, t),
  };
  if (node.boss) profile.reach += DIFFICULTY.boss.reach;
  return profile;
};

export const partnerProfile = (): AiProfile => ({ ...(DIFFICULTY.quick[DIFFICULTY.partner] ?? AI_MEDIUM) });
export const bossChargeMul = (node: CareerNode): number => (node.boss ? DIFFICULTY.boss.chargeMul : 1);
export const playerProxyProfile = (): AiProfile => ({ ...DIFFICULTY.playerProxy });

export const objectiveMet = (objective: Objective, outcome: MatchOutcome): boolean => {
  const { stats, score } = outcome;
  if (!outcome.won) return false;
  switch (objective.kind) {
    case 'win': return true;
    case 'diff': return score.left - score.right >= objective.value;
    case 'aces': return stats.aces >= objective.value;
    case 'blocks': return stats.blocks >= objective.value;
    case 'spikes': return stats.spikePoints >= objective.value;
    case 'streak': return stats.bestStreak >= objective.value;
    case 'special': return stats.specials >= objective.value;
    default: return false;
  }
};

/** Content unlocked by a star total (courts and star heroes from economy.json). */
const starUnlocks = (stars: number): { courts: string[]; heroes: string[] } => {
  const courts = COURTS.filter((court) => stars >= courtThreshold(court));
  const heroes = HERO_IDS.filter((hero) => stars >= (ECONOMY.starUnlocks[hero] ?? Infinity));
  return { courts, heroes };
};

/** Applies a finished career match to the save without mutating it (TZ §5.4, §7). */
export const applyCareerResult = (save: SaveData, node: CareerNode, outcome: MatchOutcome): { save: SaveData; report: CareerReport } => {
  const objectives = node.objectives.map(parseObjective);
  const met = objectives.map((objective) => objectiveMet(objective, outcome));
  const extras = met.slice(1).filter(Boolean).length;
  const stars = outcome.won ? Math.min(3, 1 + extras) : 0;
  const firstClear = outcome.won && !save.progress.cleared.includes(node.id);
  const rule = firstClear ? ECONOMY.careerFirst : ECONOMY.careerRepeat;
  const coins = outcome.won ? rule.base + rule.perStar * stars : 0;
  const report: CareerReport = {
    nodeId: node.id, won: outcome.won, stars, met, objectives, coins, firstClear,
    newHeroes: [], newCourts: [], bossHero: null,
  };
  if (!outcome.won) return { save, report };

  const prevStars = save.progress.stars[node.id] ?? 0;
  const starsMap = { ...save.progress.stars, [node.id]: Math.max(prevStars, stars) };
  const cleared = firstClear ? [...save.progress.cleared, node.id] : save.progress.cleared;
  const heroes = new Set(save.unlocks.heroes);
  const courts = new Set(save.unlocks.courts);
  if (node.boss && node.unlocks && !heroes.has(node.unlocks)) {
    heroes.add(node.unlocks);
    report.bossHero = node.unlocks;
  }
  const total = Object.values(starsMap).reduce((sum, value) => sum + value, 0);
  const unlocked = starUnlocks(total);
  for (const hero of unlocked.heroes) if (!heroes.has(hero)) { heroes.add(hero); report.newHeroes.push(hero); }
  for (const court of unlocked.courts) if (!courts.has(court)) { courts.add(court); report.newCourts.push(court); }

  const next: SaveData = {
    ...save,
    progress: { ...save.progress, stars: starsMap, cleared },
    economy: { ...save.economy, coins: save.economy.coins + coins },
    unlocks: { heroes: [...heroes], courts: [...courts] },
  };
  return { save: next, report };
};
