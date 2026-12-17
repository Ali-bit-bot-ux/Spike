import Phaser from 'phaser';
import { exposeDebug } from '../dev/Debug';
import { SCENE } from '../core/Config';
import { createServices } from '../services/mocks';
import { loadCrazySdk } from '../services/crazy';

/**
 * Boot: load the CrazyGames SDK on hosted builds (mocks in dev), then services and
 * save (the save lives in the SDK Data module there), then hand over to Preload.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE.BOOT);
  }

  create(): void {
    void this.boot();
  }

  private async boot(): Promise<void> {
    const sdk = await loadCrazySdk();
    const services = createServices(sdk);
    services.platform.loadingStart();
    await services.platform.init();
    const save = services.save.load();

    // QA-only flag: ?lang=en|ru.
    const forcedLang = new URLSearchParams(location.search).get('lang');
    if (forcedLang === 'en' || forcedLang === 'ru') save.settings.lang = forcedLang;

    services.i18n.setLang(save.settings.lang);
    services.audio.setMusicVolume(save.settings.music);
    services.audio.setSfxVolume(save.settings.sfx);

    this.registry.set('services', services);
    this.registry.set('save', save);
    exposeDebug({ game: this.game, scene: this, services, save });
    await document.fonts.ready;
    this.scene.start(SCENE.PRELOAD);
  }
}
