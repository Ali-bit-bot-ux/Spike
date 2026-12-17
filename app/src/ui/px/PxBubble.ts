import Phaser from 'phaser';
import { PAL } from '../../art/Palette';
import { PX_W } from '../../core/PixelMode';
import { pxText, pxWidth, wrapPx, type PxColor } from './PxFont';

const MAX_W = 190;

/**
 * Speech bubble for story lines (R2 plot): speaker name + up to 3 wrapped lines,
 * a tail toward the speaker; fades out by itself and never blocks play.
 */
export class PxBubble {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private life = 0;

  constructor(private scene: Phaser.Scene) {}

  get visible(): boolean {
    return this.life > 0;
  }

  /** (x, y) = point the tail touches (above the speaker's head). */
  say(name: string, text: string, x: number, y: number, color: PxColor, seconds = 4.5): void {
    this.clear();
    const lines = wrapPx(text, MAX_W).slice(0, 3);
    const w = Math.min(MAX_W, Math.max(...lines.map((l) => pxWidth(l)), pxWidth(name))) + 14;
    const h = 14 + lines.length * 10 + 4;
    const bx = Math.round(Math.max(4, Math.min(PX_W - w - 4, x - w / 2)));
    const by = Math.round(y - h - 7);
    const g = this.scene.add.graphics().setDepth(62);
    g.fillStyle(PAL.ink, 1).fillRect(bx - 1, by - 1, w + 2, h + 2);
    g.fillStyle(PAL.cream, 1).fillRect(bx, by, w, h);
    g.fillStyle(color === 'red' ? PAL.red : color === 'sky' ? PAL.sky : PAL.gold, 1).fillRect(bx, by, w, 2);
    const tx = Math.round(Math.max(bx + 6, Math.min(bx + w - 8, x)));
    for (let i = 0; i < 6; i += 1) {
      g.fillStyle(PAL.ink, 1).fillRect(tx - 4 + i, by + h + i, 9 - i * 2 + 1, 1);
      g.fillStyle(PAL.cream, 1).fillRect(tx - 3 + i, by + h + i - 1, Math.max(0, 7 - i * 2), 1);
    }
    this.objects.push(g, pxText(this.scene, bx + 6, by + 8, name, { color, originX: 0, depth: 63 }));
    lines.forEach((line, i) => this.objects.push(pxText(this.scene, bx + 6, by + 19 + i * 10, line, { color: 'ink', originX: 0, depth: 63 })));
    this.life = seconds;
  }

  clear(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
    this.life = 0;
  }

  update(dt: number): void {
    if (this.life <= 0) return;
    this.life -= dt;
    const a = Math.min(1, this.life * 3);
    for (const o of this.objects) (o as Phaser.GameObjects.Graphics).setAlpha(a);
    if (this.life <= 0) this.clear();
  }
}
