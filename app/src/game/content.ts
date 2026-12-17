import heroesJson from '../data/heroes.json';
import abilitiesJson from '../data/abilities.json';
import meterJson from '../data/meter.json';
import en from '../data/i18n/en.json';
import ru from '../data/i18n/ru.json';

export type AbilityType =
  | 'next_hit' | 'next_receive' | 'next_block' | 'next_serve' | 'next_action' | 'movement' | 'team';

export const ABILITY_TYPES: readonly AbilityType[] = [
  'next_hit', 'next_receive', 'next_block', 'next_serve', 'next_action', 'movement', 'team',
];

export interface HeroStats {
  speed: number;
  power: number;
  jump: number;
  receive: number;
  block: number;
}

export interface AbilityParams {
  power?: number;
  pierceBlock?: number;
  speed?: number;
  quality?: number;
  width?: number;
  curve?: number;
  short?: boolean;
}

export interface AbilityDef {
  id: string;
  nameKey: string;
  type: AbilityType;
  /** Seconds for timed effects (movement/team); 0 = one action. */
  duration: number;
  cooldown: number;
  params: AbilityParams;
}

export interface HeroDef {
  id: string;
  nameKey: string;
  roleKey: string;
  abilityId: string;
  starter: boolean;
  unlock: { type: string; match?: string; stars?: number };
  stats: HeroStats;
  skins: string[];
}

export type ChargeKind = 'receive' | 'set' | 'spike' | 'block' | 'point';

export interface MeterRules {
  max: number;
  charge: Record<ChargeKind, number>;
  aiActivateDelay: number;
}

export const HEROES = heroesJson as HeroDef[];
export const ABILITIES = abilitiesJson as AbilityDef[];
export const METER = meterJson as MeterRules;

const STAT_KEYS: Array<keyof HeroStats> = ['speed', 'power', 'jump', 'receive', 'block'];
const inRange = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** Returns human-readable problems; empty list means content is consistent. */
export const validateContent = (): string[] => {
  const errors: string[] = [];
  const dicts: Array<Record<string, string>> = [en, ru];
  const hasKey = (key: string): boolean => dicts.every((dict) => typeof dict[key] === 'string');
  const abilityIds = new Set<string>();
  for (const ability of ABILITIES) {
    if (abilityIds.has(ability.id)) errors.push(`ability ${ability.id}: duplicate id`);
    abilityIds.add(ability.id);
    if (!ABILITY_TYPES.includes(ability.type)) errors.push(`ability ${ability.id}: unknown type ${ability.type}`);
    if (!inRange(ability.cooldown, 6, 12)) errors.push(`ability ${ability.id}: cooldown out of 6..12`);
    const timed = ability.type === 'movement' || ability.type === 'team';
    if (timed ? !inRange(ability.duration, 3, 6) : ability.duration !== 0) {
      errors.push(`ability ${ability.id}: duration must be 3..6 for timed, 0 otherwise`);
    }
    for (const [key, value] of Object.entries(ability.params)) {
      if (typeof value === 'number' && !inRange(value, 0, 2)) errors.push(`ability ${ability.id}: param ${key} out of 0..2`);
    }
    if (!hasKey(ability.nameKey)) errors.push(`ability ${ability.id}: missing i18n ${ability.nameKey}`);
  }
  const heroIds = new Set<string>();
  const used = new Set<string>();
  for (const hero of HEROES) {
    if (heroIds.has(hero.id)) errors.push(`hero ${hero.id}: duplicate id`);
    heroIds.add(hero.id);
    if (!abilityIds.has(hero.abilityId)) errors.push(`hero ${hero.id}: unknown ability ${hero.abilityId}`);
    used.add(hero.abilityId);
    for (const key of STAT_KEYS) {
      if (!inRange(hero.stats?.[key], 0.8, 1.2)) errors.push(`hero ${hero.id}: stat ${key} out of 0.8..1.2`);
    }
    for (const key of [hero.nameKey, hero.roleKey]) if (!hasKey(key)) errors.push(`hero ${hero.id}: missing i18n ${key}`);
  }
  for (const id of abilityIds) if (!used.has(id)) errors.push(`ability ${id}: not used by any hero`);
  if (HEROES.length !== 8) errors.push(`expected 8 heroes, got ${HEROES.length}`);
  if (ABILITIES.length !== 8) errors.push(`expected 8 abilities, got ${ABILITIES.length}`);
  for (const [kind, value] of Object.entries(METER.charge)) {
    if (!inRange(value, 1, METER.max)) errors.push(`meter charge ${kind} out of range`);
  }
  return errors;
};

const NEUTRAL: HeroStats = { speed: 1, power: 1, jump: 1, receive: 1, block: 1 };

export const heroById = (id: string): HeroDef => HEROES.find((hero) => hero.id === id) ?? HEROES[0];

export const abilityById = (id: string): AbilityDef | undefined => ABILITIES.find((ability) => ability.id === id);

export const heroLoadout = (heroId: string): { stats: HeroStats; def: AbilityDef | undefined } => {
  const hero = heroById(heroId);
  return { stats: hero.stats ?? NEUTRAL, def: abilityById(hero.abilityId) };
};
