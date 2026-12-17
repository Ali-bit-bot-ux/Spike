import Phaser from 'phaser';
import { PX_H, PX_MAX_W, PX_SIDE, PX_W } from '../../core/PixelMode';
import { PAL } from '../../art/Palette';
import { fitPxText, pxText, type PxColor } from './PxFont';

export interface PxButton {
  bg: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.BitmapText;
  hit: Phaser.GameObjects.Zone;
  w: number;
  h: number;
}

const paintButton = (g: Phaser.GameObjects.Graphics, w: number, h: number, primary: boolean, down = false): void => {
  g.clear();
  const x = -Math.floor(w / 2);
  const y = -Math.floor(h / 2);
  g.fillStyle(PAL.ink, 1).fillRect(x, y, w, h);
  g.fillStyle(primary ? PAL.goldDark : PAL.line, 1).fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle(primary ? PAL.gold : PAL.wall, 1).fillRect(x + 1, y + 1 + (down ? 2 : 0), w - 2, h - 4);
  g.fillStyle(primary ? PAL.cream : PAL.wallLight, 1).fillRect(x + 2, y + 2 + (down ? 2 : 0), w - 4, 1);
};

/** Chunky pixel button; the Zone is the hit target (keep it >= 44 CSS px). */
export const pxButton = (
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, text: string, onClick: () => void,
  opts: { primary?: boolean; depth?: number; color?: PxColor; scale?: number } = {},
): PxButton => {
  const depth = opts.depth ?? 80;
  const primary = opts.primary ?? false;
  const bg = scene.add.graphics().setPosition(Math.round(x), Math.round(y)).setDepth(depth);
  paintButton(bg, w, h, primary);
  const label = pxText(scene, x, y - 1, text, { color: opts.color ?? (primary ? 'ink' : 'cream'), scale: opts.scale ?? 1, depth: depth + 1 });
  fitPxText(label, w - 6, opts.scale ?? 1);
  const hit = scene.add.zone(x, y, w, h).setDepth(depth + 2).setInteractive({ useHandCursor: true });
  hit.on('pointerdown', () => { paintButton(bg, w, h, primary, true); label.setY(Math.round(y + 1)); });
  hit.on('pointerout', () => { paintButton(bg, w, h, primary); label.setY(Math.round(y - 1)); });
  hit.on('pointerup', () => { paintButton(bg, w, h, primary); label.setY(Math.round(y - 1)); onClick(); });
  return { bg, label, hit, w, h };
};

export const showPxButton = (button: PxButton, visible: boolean): void => {
  button.bg.setVisible(visible);
  button.label.setVisible(visible);
  button.hit.setVisible(visible);
  if (visible) button.hit.setInteractive();
  else button.hit.disableInteractive();
};

export const destroyPxButton = (button: PxButton): void => {
  button.bg.destroy();
  button.label.destroy();
  button.hit.destroy();
};

export interface PxModalOptions {
  title: string;
  titleColor?: PxColor;
  lines?: Array<{ text: string; color?: PxColor }>;
  buttons: Array<{ text: string; onClick: () => void; primary?: boolean }>;
  row?: boolean;
  width?: number;
}

export interface PxModal {
  objects: Phaser.GameObjects.GameObject[];
  buttons: PxButton[];
  destroy(): void;
}

/** Dimmed overlay + panel; buttons 32 px tall (>= 44 CSS px at 844x390). */
export const pxModal = (scene: Phaser.Scene, opts: PxModalOptions, depth = 90): PxModal => {
  // Centred on the 480 play area; the dim covers the widest canvas.
  const W = PX_W;
  const H = PX_H;
  const lines = opts.lines ?? [];
  const bw = opts.row ? 96 : 150;
  const bh = 32;
  const gap = 6;
  const nb = opts.buttons.length;
  const buttonsH = opts.row ? bh : nb * bh + (nb - 1) * gap;
  const width = opts.width ?? (opts.row ? Math.max(260, nb * (bw + gap) + 20) : 220);
  const height = 34 + lines.length * 12 + 10 + buttonsH + 14;
  const x0 = Math.round(W / 2 - width / 2);
  const y0 = Math.round(H / 2 - height / 2);
  const objects: Phaser.GameObjects.GameObject[] = [];
  const dim = scene.add.rectangle(-PX_SIDE, 0, PX_MAX_W, H, PAL.ink, 0.6).setOrigin(0).setDepth(depth).setInteractive();
  const g = scene.add.graphics().setDepth(depth);
  g.fillStyle(PAL.ink, 1).fillRect(x0 - 1, y0 - 1, width + 2, height + 2);
  g.fillStyle(PAL.night, 1).fillRect(x0, y0, width, height);
  g.fillStyle(PAL.gold, 1).fillRect(x0, y0, width, 2);
  g.fillStyle(PAL.line, 1).fillRect(x0, y0 + height - 2, width, 2);
  objects.push(dim, g);
  const title = pxText(scene, W / 2, y0 + 16, opts.title, { color: opts.titleColor ?? 'gold', scale: 2, depth: depth + 1 });
  fitPxText(title, width - 12, 2);
  objects.push(title);
  lines.forEach((line, i) => {
    const t = pxText(scene, W / 2, y0 + 36 + i * 12, line.text, { color: line.color ?? 'cream', depth: depth + 1 });
    fitPxText(t, width - 12, 1);
    objects.push(t);
  });
  const by = y0 + 34 + lines.length * 12 + 10 + bh / 2;
  const buttons = opts.buttons.map((b, i) => {
    const bx = opts.row ? W / 2 + (i - (nb - 1) / 2) * (bw + gap) : W / 2;
    const yy = opts.row ? by : by + i * (bh + gap);
    return pxButton(scene, bx, yy, bw, bh, b.text, b.onClick, { primary: b.primary, depth: depth + 2 });
  });
  for (const b of buttons) objects.push(b.bg, b.label, b.hit);
  return {
    objects,
    buttons,
    destroy() { for (const o of objects) o.destroy(); },
  };
};
