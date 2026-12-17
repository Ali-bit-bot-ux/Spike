import { setMusicMuted, setMusicVolume } from './Music';
import { setSfxMuted, setSfxVolume } from './Sfx';
import { CrazyAdsService, CrazyPlatformService, crazyStorage, type CrazySdk } from './crazy';
import en from '../data/i18n/en.json';
import ru from '../data/i18n/ru.json';
import { SAVE_KEY } from '../core/Config';
import { DEFAULT_BINDINGS, sanitizeBindings } from './bindings';
import type {
  AdsPlacement,
  AdsService,
  AudioService,
  I18nService,
  Lang,
  PlatformService,
  SaveData,
  SaveService,
  Services,
} from './types';

const DICTS: Record<Lang, Record<string, string>> = { en, ru };

const asLang = (value: unknown): Lang => (value === 'ru' ? 'ru' : 'en');

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

const asRecord = (value: unknown): Record<string, string> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string') out[key] = item;
  }
  return out;
};

const asStars = (value: unknown): Record<string, number> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      out[key] = Math.max(0, Math.min(3, Math.round(item)));
    }
  }
  return out;
};

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
};

const defaultSave = (): SaveData => ({
  schemaVersion: 1,
  settings: {
    lang: 'en',
    music: 70,
    sfx: 90,
    hints: true,
    bindings: { p1: { ...DEFAULT_BINDINGS }, p2: {} },
  },
  progress: {
    stars: {},
    cleared: [],
  },
  economy: {
    coins: 0,
    ownedSkins: [],
    equipped: { hero: 'kira', skin: 'default', ball: 'default', court: 'gym' },
    rewardedSkin: false,
  },
  training: { serve: 0, spike: 0, receive: 0 },
  stats: { matches: 0, wins: 0, rallies: 0 },
  unlocks: {
    heroes: ['kira', 'ren', 'taro'],
    courts: ['gym'],
  },
});

const normalize = (input: Partial<SaveData>): SaveData => {
  const base = defaultSave();
  const settings = input.settings ?? base.settings;
  const progress = input.progress ?? base.progress;
  const economy = input.economy ?? base.economy;
  const training = input.training ?? base.training;
  const stats = input.stats ?? base.stats;
  const unlocks = input.unlocks ?? base.unlocks;

  const cleared = asStringArray(progress.cleared);
  const heroes = new Set([...base.unlocks.heroes, ...asStringArray(unlocks.heroes)]);
  if (cleared.includes('c5')) heroes.add('mika');
  if (cleared.includes('c10')) heroes.add('kaito');

  const courts = new Set([...base.unlocks.courts, ...asStringArray(unlocks.courts)]);

  return {
    ...input,
    schemaVersion: 1,
    settings: {
      ...settings,
      lang: asLang(settings.lang),
      music: clampInt(settings.music, 0, 100, base.settings.music),
      sfx: clampInt(settings.sfx, 0, 100, base.settings.sfx),
      hints: typeof settings.hints === 'boolean' ? settings.hints : base.settings.hints,
      bindings: {
        p1: sanitizeBindings(settings.bindings?.p1),
        p2: asRecord(settings.bindings?.p2),
      },
    },
    progress: {
      ...progress,
      stars: asStars(progress.stars),
      cleared,
    },
    economy: {
      ...economy,
      coins: clampInt(economy.coins, 0, 1_000_000_000, 0),
      ownedSkins: asStringArray(economy.ownedSkins),
      equipped: {
        hero: typeof economy.equipped?.hero === 'string' ? economy.equipped.hero : base.economy.equipped.hero,
        skin: typeof economy.equipped?.skin === 'string' ? economy.equipped.skin : base.economy.equipped.skin,
        ball: typeof economy.equipped?.ball === 'string' ? economy.equipped.ball : base.economy.equipped.ball,
        court: typeof economy.equipped?.court === 'string' ? economy.equipped.court : base.economy.equipped.court,
      },
      rewardedSkin: economy.rewardedSkin === true,
    },
    training: {
      serve: clampInt(training.serve, 0, 3, 0),
      spike: clampInt(training.spike, 0, 3, 0),
      receive: clampInt(training.receive, 0, 3, 0),
    },
    stats: {
      matches: clampInt(stats.matches, 0, 1_000_000_000, 0),
      wins: clampInt(stats.wins, 0, 1_000_000_000, 0),
      rallies: clampInt(stats.rallies, 0, 1_000_000_000, 0),
    },
    unlocks: {
      heroes: [...heroes],
      courts: [...courts],
    },
  };
};

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage with every call guarded (private mode, disabled storage). */
const browserStorage: KeyValue = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};

export class LocalSaveService implements SaveService {
  private current = defaultSave();

  /** `store` = CrazyGames Data module on the platform, localStorage elsewhere. */
  constructor(private store: KeyValue = browserStorage) {}

  load(): SaveData {
    let raw = '';
    try {
      raw = this.store.getItem(SAVE_KEY) ?? '';
      if (!raw) {
        const fresh = defaultSave();
        this.save(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || (typeof parsed.schemaVersion === 'number' && parsed.schemaVersion > 1)) throw new Error('Invalid save version');
      const data = normalize(parsed);
      this.save(data);
      return data;
    } catch {
      try {
        if (raw) this.store.setItem('spike_save_corrupt', raw);
      } catch {
        // Storage can be unavailable in private mode; the default save still works.
      }
      const fresh = raw ? defaultSave() : this.current;
      this.save(fresh);
      return fresh;
    }
  }

  save(data: SaveData): void {
    this.current = data;
    try {
      this.store.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Storage unavailable; keep the in-memory save.
    }
  }

  reset(): SaveData {
    try { this.store.setItem('spike_save_backup', JSON.stringify(this.current)); } catch { /* Storage may be unavailable. */ }
    const fresh = defaultSave();
    this.save(fresh);
    return fresh;
  }
}

export class MockPlatformService implements PlatformService {
  async init(): Promise<void> {
    return;
  }

  loadingStart(): void {}
  loadingStop(): void {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  happytime(): void {}

  getLocale(): Lang {
    if (typeof navigator === 'undefined') return 'en';
    return navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en';
  }
}

export class MockAdsService implements AdsService {
  private playing = false;
  constructor(private outcome: 'success' | 'closed' | 'error' | 'blocked' = 'success') {}

  async isAvailable(): Promise<boolean> {
    return this.outcome !== 'blocked' && !this.playing;
  }

  async showRewarded(_placement: AdsPlacement, onStart?: () => void): Promise<boolean> {
    if (this.playing || this.outcome === 'blocked') return false;
    this.playing = true;
    try {
      if (this.outcome !== 'error') onStart?.();
      await new Promise<void>((resolve) => setTimeout(resolve, 250));
      return this.outcome === 'success';
    } finally {
      this.playing = false;
    }
  }
}

/** Routes settings to the WebAudio music/SFX modules; mute reasons stack (ad, platform). */
export class WebAudioService implements AudioService {
  private reasons = new Set<string>();
  unlock(): void {}
  play(_key: string): void {}
  setMuted(muted: boolean, reason: 'ad' | 'platform' = 'ad'): void {
    if (muted) this.reasons.add(reason);
    else this.reasons.delete(reason);
    const on = this.reasons.size > 0;
    setSfxMuted(on);
    setMusicMuted(on);
  }
  setMusicVolume(value: number): void {
    setMusicVolume(value);
  }
  setSfxVolume(value: number): void {
    setSfxVolume(value);
  }
}

export class LocalI18nService implements I18nService {
  private current: Lang;

  constructor(lang: Lang) {
    this.current = lang;
    this.applyLang();
  }

  get lang(): Lang {
    return this.current;
  }

  setLang(lang: Lang): void {
    this.current = lang;
    this.applyLang();
  }

  t(key: string): string {
    return DICTS[this.current][key] ?? DICTS.en[key] ?? key;
  }

  private applyLang(): void {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = this.current;
    }
  }
}

/** CrazyGames SDK when present (hosted build), mocks otherwise (dev, smoke, ?debug=1&ads=...). */
export const createServices = (sdk: CrazySdk | null = null): Services => {
  const save = new LocalSaveService(sdk ? crazyStorage(sdk) : browserStorage);
  const data = save.load();
  const audio = new WebAudioService();
  if (sdk) {
    return {
      platform: new CrazyPlatformService(sdk, (muted) => audio.setMuted(muted, 'platform')),
      ads: new CrazyAdsService(sdk),
      save,
      audio,
      i18n: new LocalI18nService(data.settings.lang),
    };
  }
  return {
    platform: new MockPlatformService(),
    ads: new MockAdsService(new URLSearchParams(location.search).get('debug') === '1'
      ? (new URLSearchParams(location.search).get('ads') === 'closed' ? 'closed' : new URLSearchParams(location.search).get('ads') === 'error' ? 'error' : new URLSearchParams(location.search).get('ads') === 'blocked' ? 'blocked' : 'success')
      : 'blocked'),
    save,
    audio,
    i18n: new LocalI18nService(data.settings.lang),
  };
};
