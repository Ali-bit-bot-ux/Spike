import Phaser from 'phaser';
import { PAL, css } from './Palette';

type Painter = (px: (x: number, y: number, color: number, alpha?: number) => void) => void;

const make = (scene: Phaser.Scene, key: string, w: number, h: number, frames: number, paint: (frame: number) => Painter): void => {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w * frames, h);
  if (!tex) return;
  const ctx = tex.getContext();
  for (let f = 0; f < frames; f += 1) {
    paint(f)((x, y, color, alpha = 1) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = css(color);
      ctx.fillRect(f * w + x, y, 1, 1);
    });
    tex.add(f, 0, f * w, 0, w, h);
  }
  ctx.globalAlpha = 1;
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
};

const ellipse = (w: number, h: number, color: number, alpha: number, ring = false): Painter => (px) => {
  const rx = w / 2;
  const ry = h / 2;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const d = ((x + 0.5 - rx) / rx) ** 2 + ((y + 0.5 - ry) / ry) ** 2;
      if (d > 1) continue;
      if (ring && d < 0.45) continue;
      px(x, y, color, alpha);
    }
  }
};

/** Ball (10x10, 4 spin frames), shadows, landing marker, particles, arrow. */
export const ensureSprites = (scene: Phaser.Scene): void => {
  make(scene, 'px-ball', 10, 10, 4, (f) => (px) => {
    for (let y = 0; y < 10; y += 1) {
      for (let x = 0; x < 10; x += 1) {
        const dx = x - 4.5;
        const dy = y - 4.5;
        const d = dx * dx + dy * dy;
        if (d > 20.5) continue;
        if (d > 13) { px(x, y, PAL.ink); continue; }
        // Two seams that rotate with the frame.
        const a = Math.atan2(dy, dx) + (f * Math.PI) / 4;
        const band = Math.sin(a * 2 + d * 0.25);
        const color = band > 0.55 ? PAL.gold : band < -0.6 ? PAL.skyDark : PAL.cream;
        px(x, y, d < 3 && x < 5 && y < 5 ? PAL.white : color);
      }
    }
  });
  make(scene, 'px-shadow', 16, 4, 1, () => ellipse(16, 4, PAL.ink, 0.35));
  make(scene, 'px-mark', 14, 5, 1, () => ellipse(14, 5, PAL.white, 1, true));
  make(scene, 'px-dot', 2, 2, 1, () => (px) => { px(0, 0, PAL.white); px(1, 0, PAL.white); px(0, 1, PAL.white); px(1, 1, PAL.white); });
  make(scene, 'px-spark', 3, 3, 1, () => (px) => { px(1, 0, PAL.white); px(0, 1, PAL.white); px(1, 1, PAL.white); px(2, 1, PAL.white); px(1, 2, PAL.white); });
  make(scene, 'px-arrow', 7, 5, 1, () => (px) => {
    for (let y = 0; y < 4; y += 1) for (let x = y; x < 7 - y; x += 1) px(x, y, y === 3 || x === y || x === 6 - y ? PAL.ink : PAL.sky);
    px(3, 4, PAL.ink);
  });
  make(scene, 'px-ring', 24, 24, 1, () => (px) => {
    for (let y = 0; y < 24; y += 1) {
      for (let x = 0; x < 24; x += 1) {
        const d = Math.hypot(x - 11.5, y - 11.5);
        if (d <= 11.5 && d >= 9.5) px(x, y, PAL.white);
      }
    }
  });
};
