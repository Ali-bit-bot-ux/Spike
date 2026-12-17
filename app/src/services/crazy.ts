import type { AdsPlacement, AdsService, Lang, PlatformService } from './types';

/**
 * CrazyGames HTML5 SDK v3 adapter (AGENTS §5: the only allowed external script).
 * Loaded only on CrazyGames domains (or with ?sdk=1 for the SDK's local mode), so
 * local dev, smoke runs and other hosts never request anything external.
 */
interface SdkError { code: string; message: string }
interface SdkSettings { muteAudio?: boolean; disableChat?: boolean }

export interface CrazySdk {
  environment: 'uninitialized' | 'local' | 'crazygames' | 'disabled';
  init(): Promise<void>;
  game: {
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
    happytime(): void;
    settings: SdkSettings;
    addSettingsChangeListener(listener: (settings: SdkSettings) => void): void;
  };
  ad: {
    requestAd(type: 'rewarded' | 'midgame', callbacks: { adStarted: () => void; adFinished: () => void; adError: (error: SdkError) => void }): void;
    hasAdblock(): Promise<boolean>;
  };
  data: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySdk };
  }
}

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';

/**
 * Every hosted build loads the SDK (CrazyGames serves games from several network domains);
 * local dev and smoke (localhost / 127.0.0.1 / file) do not, unless ?sdk=1 (SDK local mode).
 */
export const wantsCrazySdk = (): boolean => {
  const flag = new URLSearchParams(location.search).get('sdk');
  if (flag === '1') return true;
  if (flag === '0') return false;
  const host = location.hostname;
  // GitHub Pages is only the phone-test mirror: no SDK there (it would wait for init).
  return host !== '' && host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]' && !host.endsWith('github.io');
};

/** SDK init on a foreign host waits ~7 s before "disabled"; never hold the boot that long. */
const INIT_TIMEOUT_MS = 4000;

/** Loads and initialises the SDK; resolves null when it is not wanted, fails or is disabled. */
export const loadCrazySdk = async (): Promise<CrazySdk | null> => {
  if (!wantsCrazySdk()) return null;
  try {
    if (!window.CrazyGames) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SDK_URL;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('CrazyGames SDK failed to load'));
        document.head.append(script);
      });
    }
    const sdk = window.CrazyGames?.SDK;
    if (!sdk) return null;
    const ready = await Promise.race([
      sdk.init().then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), INIT_TIMEOUT_MS)),
    ]);
    if (!ready) return null;
    return sdk.environment === 'local' || sdk.environment === 'crazygames' ? sdk : null;
  } catch {
    // No SDK (offline, blocked script): the game stays fully playable without ads.
    return null;
  }
};

/** Calls an SDK method; the SDK may throw (e.g. disabled modules) and must never break the game. */
const safe = (fn: () => void): void => {
  try { fn(); } catch { /* SDK call failed: ignore, gameplay continues. */ }
};

export class CrazyPlatformService implements PlatformService {
  private playing = false;

  constructor(private sdk: CrazySdk, private onMute: (muted: boolean) => void) {}

  async init(): Promise<void> {
    this.onMute(this.sdk.game.settings?.muteAudio === true);
    safe(() => this.sdk.game.addSettingsChangeListener((settings) => this.onMute(settings.muteAudio === true)));
  }

  loadingStart(): void { safe(() => this.sdk.game.loadingStart()); }
  loadingStop(): void { safe(() => this.sdk.game.loadingStop()); }

  /** Deduplicated: scenes may call start/stop more than once around the same break. */
  gameplayStart(): void {
    if (this.playing) return;
    this.playing = true;
    safe(() => this.sdk.game.gameplayStart());
  }

  gameplayStop(): void {
    if (!this.playing) return;
    this.playing = false;
    safe(() => this.sdk.game.gameplayStop());
  }

  happytime(): void { safe(() => this.sdk.game.happytime()); }

  getLocale(): Lang {
    return navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en';
  }
}

export class CrazyAdsService implements AdsService {
  private playing = false;

  constructor(private sdk: CrazySdk) {}

  async isAvailable(): Promise<boolean> {
    if (this.playing) return false;
    try {
      return !(await this.sdk.ad.hasAdblock());
    } catch {
      return false;
    }
  }

  /** Resolves true only on adFinished (reward); adError of any kind = no reward. */
  showRewarded(_placement: AdsPlacement, onStart?: () => void): Promise<boolean> {
    if (this.playing) return Promise.resolve(false);
    this.playing = true;
    return new Promise<boolean>((resolve) => {
      const done = (ok: boolean): void => { this.playing = false; resolve(ok); };
      try {
        this.sdk.ad.requestAd('rewarded', {
          adStarted: () => onStart?.(),
          adFinished: () => done(true),
          adError: () => done(false),
        });
      } catch {
        done(false);
      }
    });
  }
}

/** Save storage on the SDK Data module (cross-device for logged-in players); falls back to localStorage. */
export const crazyStorage = (sdk: CrazySdk): Pick<Storage, 'getItem' | 'setItem'> => ({
  getItem: (key) => {
    try { return sdk.data.getItem(key); } catch { return localStorage.getItem(key); }
  },
  setItem: (key, value) => {
    try { sdk.data.setItem(key, value); } catch { localStorage.setItem(key, value); }
  },
});
