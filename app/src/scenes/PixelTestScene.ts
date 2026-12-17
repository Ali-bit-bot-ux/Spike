import Phaser from 'phaser';
import { exposeDebug } from '../dev/Debug';
import { SCENE } from '../core/Config';
import { PX_H, PX_MAX_W, PX_SIDE, PX_W, enterPixelMode } from '../core/PixelMode';
import { CELL_H, DOLL_ANIMS, FOOT_Y, animKey, buildDoll } from '../art/Doll';
import { ensureSprites } from '../art/Sprites';
import { drawPxCourt } from '../ui/px/PxCourt';
import { pxText, registerPxFonts } from '../ui/px/PxFont';

/** QA stand (?scene=pixeltest): every hero animation, font in EN/RU, ball spin. */
export class PixelTestScene extends Phaser.Scene {
  constructor() {
    super(SCENE.PIXELTEST);
  }

  create(): void {
    enterPixelMode(this);
    registerPxFonts(this);
    ensureSprites(this);
    drawPxCourt(this);
    this.add.rectangle(-PX_SIDE, 0, PX_MAX_W, PX_H, 0x0b0e16, 0.55).setOrigin(0).setDepth(6);
    pxText(this, PX_W / 2, 8, 'PIXEL TEST · ТЕСТ ПИКСЕЛЕЙ', { color: 'gold', depth: 10 });
    const rows: Array<[string, 'left' | 'right' | 'boss']> = [['kira', 'left'], ['ren', 'right'], ['mika', 'boss']];
    rows.forEach(([hero, team], row) => {
      const key = buildDoll(this, hero, team);
      DOLL_ANIMS.forEach((anim, i) => {
        const x = 30 + i * 52;
        const y = 66 + row * 64;
        this.add.sprite(x, y, key).setOrigin(0.5, FOOT_Y / CELL_H).setDepth(10).play(animKey(key, anim));
        if (row === 0) pxText(this, x, 18, anim, { color: 'muted', depth: 10 });
      });
    });
    pxText(this, PX_W / 2, 238, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789 !?.,:-—·()/+%', { depth: 10 });
    pxText(this, PX_W / 2, 250, 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', { color: 'sky', depth: 10 });
    pxText(this, 60, 262, 'PERFECT!', { color: 'gold', scale: 1, depth: 10 });
    const ball = this.add.sprite(440, 262, 'px-ball', 0).setDepth(10);
    let f = 0;
    this.time.addEvent({ delay: 60, loop: true, callback: () => { f = (f + 1) % 4; ball.setFrame(f); } });
    exposeDebug({ ...(window.__spike ?? {}), game: this.game, scene: this });
  }
}
