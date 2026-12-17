export type Lang = 'en' | 'ru';
export type AdsPlacement = 'skin' | 'continue' | 'ability';

export interface PlatformService {
  init(): Promise<void>;
  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  /** Celebration moment (boss beaten, cup won); no-op off-platform. */
  happytime(): void;
  getLocale(): Lang;
}

export interface AdsService {
  isAvailable(): Promise<boolean>;
  /** `onStart` fires when the ad really starts (mute audio then, not on request). */
  showRewarded(placement: AdsPlacement, onStart?: () => void): Promise<boolean>;
}

export interface SaveData {
  schemaVersion: number;
  settings: {
    lang: Lang;
    music: number;
    sfx: number;
    hints: boolean;
    bindings: {
      p1: Record<string, string>;
      p2: Record<string, string>;
    };
  };
  progress: {
    stars: Record<string, number>;
    cleared: string[];
  };
  economy: {
    coins: number;
    ownedSkins: string[];
    equipped: {
      hero: string;
      skin: string;
      ball: string;
      court: string;
    };
    rewardedSkin: boolean;
  };
  training: {
    serve: number;
    spike: number;
    receive: number;
  };
  stats: {
    matches: number;
    wins: number;
    rallies: number;
  };
  unlocks: {
    heroes: string[];
    courts: string[];
  };
}

export interface SaveService {
  load(): SaveData;
  save(data: SaveData): void;
  reset(): SaveData;
}

export interface AudioService {
  unlock(): void;
  play(key: string): void;
  /** Mute reasons stack: an ad playing, or the platform's muteAudio setting. */
  setMuted(muted: boolean, reason?: 'ad' | 'platform'): void;
  setMusicVolume(value: number): void;
  setSfxVolume(value: number): void;
}

export interface I18nService {
  readonly lang: Lang;
  setLang(lang: Lang): void;
  t(key: string): string;
}

export interface Services {
  platform: PlatformService;
  ads: AdsService;
  save: SaveService;
  audio: AudioService;
  i18n: I18nService;
}
