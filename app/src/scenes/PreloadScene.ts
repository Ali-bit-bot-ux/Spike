import Phaser from 'phaser';
import { qaParam } from '../dev/Debug';
import { COLORS, FONT, GAME_HEIGHT, GAME_WIDTH, SCENE } from '../core/Config';
import type { Services } from '../services/types';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super(SCENE.PRELOAD);
  }

  /** Pixel art is generated in code (art/*, ui/px/*); nothing to download besides the bundle. */
  preload(): void {
    const services = this.registry.get('services') as Services;
    const t = (key: string): string => services.i18n.t(key);

    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, COLORS.bg, 1);
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 34, t('common.loading'), {
        fontFamily: FONT,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#9AA6BB',
      })
      .setOrigin(0.5);

    const track = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 420, 10, COLORS.panel);
    const bar = this.add
      .rectangle(GAME_WIDTH / 2 - 210, GAME_HEIGHT / 2, 0, 10, COLORS.gold)
      .setOrigin(0, 0.5);
    track.setStrokeStyle(2, COLORS.line, 1);

    this.load.on('progress', (value: number) => {
      bar.width = 420 * value;
    });

  }

  create(): void {
    const services = this.registry.get('services') as Services;
    services.platform.loadingStop();
    const scene = qaParam('scene');
    const target = scene === 'match' ? SCENE.MATCH : scene === 'settings' ? SCENE.SETTINGS : scene === 'hub' ? SCENE.HUB : scene === 'training' ? SCENE.TRAINING : scene === 'pixeltest' ? SCENE.PIXELTEST : scene === 'cover' ? SCENE.COVER : SCENE.TITLE;
    this.scene.start(target);
  }
}
