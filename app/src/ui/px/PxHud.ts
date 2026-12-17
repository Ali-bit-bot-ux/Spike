import Phaser from 'phaser';
import { PAL } from '../../art/Palette';
import { PX_H, PX_W, pxEdges } from '../../core/PixelMode';
import { fitPxText, pxText, setPxText, type PxColor } from './PxFont';
import { pxButton, type PxButton } from './PxUi';

/** Pixel scoreboard, phase line, toast, tutorial banner, controls hint and pause button. */
export class PxHud {
  readonly scoreLeft: Phaser.GameObjects.BitmapText;
  readonly scoreRight: Phaser.GameObjects.BitmapText;
  readonly phase: Phaser.GameObjects.BitmapText;
  readonly toastText: Phaser.GameObjects.BitmapText;
  readonly hint: Phaser.GameObjects.BitmapText;
  readonly pause: PxButton;
  private toastBg: Phaser.GameObjects.Rectangle;
  private toastT = 0;
  private banner: Phaser.GameObjects.BitmapText;
  private bannerBg: Phaser.GameObjects.Rectangle;
  private pulse = 0;

  constructor(scene: Phaser.Scene, names: { left: string; right: string }, onPause: () => void) {
    const g = scene.add.graphics().setDepth(40);
    const box = (x: number, color: number): void => {
      g.fillStyle(PAL.ink, 1).fillRect(x - 1, 3, 30, 22);
      g.fillStyle(color, 1).fillRect(x, 4, 28, 20);
      g.fillStyle(PAL.night, 1).fillRect(x + 2, 6, 24, 16);
    };
    box(PX_W / 2 - 31, PAL.teal);
    box(PX_W / 2 + 3, PAL.red);
    this.scoreLeft = pxText(scene, PX_W / 2 - 17, 14, '0', { scale: 2, depth: 41 });
    this.scoreRight = pxText(scene, PX_W / 2 + 17, 14, '0', { scale: 2, depth: 41 });
    pxText(scene, PX_W / 2 - 38, 14, names.left, { color: 'sky', originX: 1, depth: 41 });
    pxText(scene, PX_W / 2 + 38, 14, names.right, { color: 'red', originX: 0, depth: 41 });
    this.phase = pxText(scene, PX_W / 2, 32, '', { color: 'gold', depth: 41 });
    this.toastBg = scene.add.rectangle(PX_W / 2, 62, 200, 15, PAL.ink, 0.85).setDepth(60).setVisible(false);
    this.toastText = pxText(scene, PX_W / 2, 62, '', { depth: 61 }).setVisible(false);
    this.bannerBg = scene.add.rectangle(PX_W / 2, 50, 300, 17, PAL.ink, 0.8).setStrokeStyle(1, PAL.gold, 1).setDepth(58).setVisible(false);
    this.banner = pxText(scene, PX_W / 2, 50, '', { color: 'gold', depth: 59 }).setVisible(false);
    this.hint = pxText(scene, PX_W / 2, PX_H - 6, '', { color: 'muted', depth: 41 });
    this.pause = pxButton(scene, pxEdges(scene).right - 18, 16, 24, 22, 'II', onPause, { depth: 42 });
    this.pause.hit.setSize(36, 34);
    (this.pause.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, 36, 34);
  }

  setScore(left: number, right: number): void {
    setPxText(this.scoreLeft, String(left));
    setPxText(this.scoreRight, String(right));
  }

  setPhase(text: string, color: PxColor = 'gold'): void {
    setPxText(this.phase, text);
    this.phase.setFont(`pxfont-${color}`);
  }

  toast(text: string, seconds = 1.3): void {
    setPxText(this.toastText, text);
    fitPxText(this.toastText, PX_W - 20, 1);
    this.toastBg.setSize(Math.min(PX_W - 8, this.toastText.width + 14), 15).setVisible(true).setAlpha(0.85);
    this.toastText.setVisible(true).setAlpha(1);
    this.toastT = seconds;
  }

  /** Tutorial banner; empty string hides it. */
  setBanner(text: string): void {
    const on = text.length > 0;
    this.banner.setVisible(on);
    this.bannerBg.setVisible(on);
    if (!on) return;
    setPxText(this.banner, text);
    fitPxText(this.banner, PX_W - 24, 1);
    this.bannerBg.setSize(Math.min(PX_W - 8, this.banner.width + 16), 17);
  }

  update(dt: number): void {
    if (this.toastT > 0) {
      this.toastT -= dt;
      const a = Math.min(1, this.toastT * 5);
      this.toastText.setAlpha(a);
      this.toastBg.setAlpha(0.85 * a);
      if (this.toastT <= 0) { this.toastText.setVisible(false); this.toastBg.setVisible(false); }
    }
    if (this.banner.visible) {
      this.pulse += dt;
      this.banner.setAlpha(Math.sin(this.pulse * 5) > -0.6 ? 1 : 0.55);
    }
  }
}
