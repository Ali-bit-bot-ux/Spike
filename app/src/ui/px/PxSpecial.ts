import Phaser from 'phaser';
import { pxEdges } from '../../core/PixelMode';
import { PAL } from '../../art/Palette';
import { METER } from '../../game/content';
import type { SideAbility } from '../../game/Abilities';
import { fitPxText, pxText, setPxText } from './PxFont';
import { pxButton, showPxButton, type PxButton } from './PxUi';

const Y = 30;
const W = 70;

/**
 * Pixel SUPER meter (SCREEN_SPEC §2.2) under the left score: sky while charging,
 * gold and blinking when ready; the voluntary FILL (AD) button sits next to it.
 */
export class PxSpecial {
  readonly label: Phaser.GameObjects.BitmapText;
  readonly adButton: PxButton;
  private g: Phaser.GameObjects.Graphics;
  private clock = 0;
  /** Left screen edge + margin (the canvas may be wider than the play area). */
  private X: number;

  constructor(scene: Phaser.Scene, private t: (key: string) => string, onAd: () => void) {
    this.X = pxEdges(scene).left + 8;
    const X = this.X;
    this.g = scene.add.graphics().setDepth(41);
    this.label = pxText(scene, X, Y - 8, '', { originX: 0, depth: 41 });
    this.adButton = pxButton(scene, X + W + 30, Y + 2, 52, 18, t('ads.charge'), onAd, { primary: true, depth: 42 });
    this.adButton.hit.setSize(60, 34);
    (this.adButton.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, 60, 34);
    showPxButton(this.adButton, false);
  }

  update(side: SideAbility, ready: boolean, dt: number): void {
    const X = this.X;
    this.clock += dt;
    const ratio = Math.min(1, side.meter / METER.max);
    const name = side.def ? this.t(side.def.nameKey) : this.t('touch.special');
    const state = side.active > 0 || side.armed ? 'active' : ready ? 'ready' : side.cooldown > 0 ? 'cooldown' : 'charging';
    const text = state === 'active' ? `${name} · ${this.t('special.active')}`
      : state === 'ready' ? `${name} · ${this.t('special.ready')}`
        : state === 'cooldown' ? `${name} · ${this.t('special.cooldown')}` : name;
    setPxText(this.label, text);
    fitPxText(this.label, 150, 1);
    const blink = state === 'ready' && Math.sin(this.clock * 8) > 0;
    this.g.clear();
    this.g.fillStyle(PAL.ink, 1).fillRect(X - 1, Y - 1, W + 2, 7);
    this.g.fillStyle(PAL.night, 1).fillRect(X, Y, W, 5);
    this.g.fillStyle(state === 'active' || ready ? (blink ? PAL.cream : PAL.gold) : PAL.sky, state === 'cooldown' ? 0.5 : 1)
      .fillRect(X, Y, Math.round(W * ratio), 5);
  }

  setAdVisible(visible: boolean): void {
    if (this.adButton.bg.visible !== visible) showPxButton(this.adButton, visible);
  }
}
