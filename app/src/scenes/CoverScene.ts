import Phaser from 'phaser';
import { SCENE } from '../core/Config';
import { PX_SIDE, enterPixelMode } from '../core/PixelMode';
import { exposeDebug, qaParam } from '../dev/Debug';
import { CELL_H, FOOT_Y, animKey, buildDoll } from '../art/Doll';
import { PAL } from '../art/Palette';
import { ensureSprites } from '../art/Sprites';
import { courtKey, ensureCourtTextures, PXC } from '../ui/px/PxCourt';
import { pxText, registerPxFonts } from '../ui/px/PxFont';

/** Pixel sizes per store format; the PNG is these x4 (1920x1080, 800x1200, 800x800). */
const FORMATS: Record<string, [number, number]> = { landscape: [480, 270], portrait: [200, 300], square: [200, 200] };

/**
 * QA-only (?qa=1&scene=cover&fmt=landscape|portrait|square): store cover art composed from
 * the game's own pixel assets — a PERFECT spike over the block in the night arena.
 */
export class CoverScene extends Phaser.Scene {
  constructor() {
    super(SCENE.COVER);
  }

  create(): void {
    enterPixelMode(this);
    const fmt = qaParam('fmt') ?? 'landscape';
    const [w, h] = FORMATS[fmt] ?? FORMATS.landscape;
    this.scale.setGameSize(w, h);
    this.cameras.main.setSize(w, h);
    registerPxFonts(this);
    ensureSprites(this);
    ensureCourtTextures(this, 'night');

    // One pixel density: the court at 1x, the camera zoomed x2 on the net.
    this.add.image(-PX_SIDE, 0, courtKey('night')).setOrigin(0);
    this.add.image(PXC.NET_X - 6, 0, 'px-net').setOrigin(0);
    const visH = h / 2;
    const cx = PXC.NET_X;
    const floorY = PXC.FLOOR;
    // Per format: where the floor sits in view, how high the spiker jumps, logo scale.
    const look = { landscape: { floor: 0.86, jump: 26, logo: 3 }, portrait: { floor: 0.84, jump: 30, logo: 3 }, square: { floor: 0.92, jump: 18, logo: 2 } }[fmt] ?? { floor: 0.86, jump: 26, logo: 3 };
    const cy = floorY - visH * (look.floor - 0.5);
    this.cameras.main.setZoom(2).centerOn(cx, cy);

    const pose = (hero: string, team: 'left' | 'boss', anim: 'spike' | 'block', frame: number, x: number, y: number, flip: boolean): void => {
      const key = buildDoll(this, hero, team);
      const name = this.anims.get(animKey(key, anim)).frames[frame].frame.name;
      this.add.image(x, floorY, 'px-shadow').setAlpha(0.5);
      this.add.sprite(x, y, key, name).setOrigin(0.5, FOOT_Y / CELL_H).setFlipX(flip);
    };
    const air = floorY - look.jump;
    pose('kira', 'left', 'spike', 2, cx - 22, air, false);
    pose('kaito', 'boss', 'block', 0, cx + 18, floorY - Math.round(look.jump * 0.6), true);

    // Ball just struck from the spiker's hand: trail back toward the hand, ring and sparks.
    const bx = cx - 6;
    const by = air - 40;
    for (let i = 4; i >= 1; i -= 1) this.add.image(bx - i * 4, by - i * 3, 'px-ball', i % 4).setAlpha(0.12 * (5 - i));
    this.add.image(bx, by, 'px-ring').setScale(0.7).setTint(PAL.gold).setAlpha(0.9);
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      const r = 10 + (i % 3) * 3;
      this.add.image(Math.round(bx + Math.cos(a) * r), Math.round(by + Math.sin(a) * r), 'px-dot').setTint(i % 2 ? PAL.gold : PAL.white);
    }
    this.add.image(bx, by, 'px-ball', 0);

    // Logo (the only text; it is the game name, duplicated in i18n as title.logo).
    const top = cy - visH / 2;
    pxText(this, cx, Math.round(top + 3 + (9 * look.logo) / 2), 'SPIKE', { color: 'gold', scale: look.logo, depth: 10 });
    exposeDebug({ game: this.game, scene: this });
  }
}
