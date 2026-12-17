import Phaser from 'phaser';
import { PAL, css } from '../../art/Palette';
import { PX_H, PX_K, PX_W } from '../../core/PixelMode';
import { COURT } from '../../game/Sim';
import { paintBeach, paintNight } from './PxCourts';

/** Court geometry in art pixels (sim units x PX_K). */
export const PXC = {
  FLOOR: Math.round(COURT.FLOOR * PX_K),
  NET_X: Math.round(COURT.NET_X * PX_K),
  NET_TOP: Math.round(COURT.NET_TOP * PX_K),
  /** Wall meets floor here; the floor band below is the court seen slightly from above. */
  HORIZON: 204,
} as const;

/** Deterministic hash noise so the background is identical on every load. */
export const noise = (x: number, y: number): number => {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = ((h ^ (h >>> 13)) * 1274126177) >>> 0;
  return (h & 0xffff) / 0xffff;
};

/** Court lines: far and near sidelines, end lines, centre line under the net, attack lines. */
export const paintLines = (ctx: CanvasRenderingContext2D, color: number): void => {
  const fill = (c: number, x: number, y: number, w: number, h: number): void => {
    ctx.fillStyle = css(c);
    ctx.fillRect(x, y, w, h);
  };
  fill(color, 14, 210, PX_W - 28, 1);
  fill(color, 4, 250, PX_W - 8, 2);
  for (let y = 210; y <= 251; y += 1) {
    const t = (y - 210) / 41;
    fill(color, Math.round(14 - 10 * t), y, 1, 1);
    fill(color, Math.round(PX_W - 15 + 10 * t), y, 1, 1);
    fill(color, PXC.NET_X, y, 1, 1);
  }
  // Attack lines (3 m) on both sides.
  for (let y = 210; y <= 251; y += 2) {
    fill(color, PXC.NET_X - 70, y, 1, 1);
    fill(color, PXC.NET_X + 70, y, 1, 1);
  }
};

export const paintGym = (ctx: CanvasRenderingContext2D): void => {
  const fill = (color: number, x: number, y: number, w: number, h: number): void => {
    ctx.fillStyle = css(color);
    ctx.fillRect(x, y, w, h);
  };
  // Wall: dark top band, panelled middle, padded lower band.
  fill(PAL.wallDark, 0, 0, PX_W, PXC.HORIZON);
  fill(PAL.wall, 0, 40, PX_W, PXC.HORIZON - 40);
  for (let x = 0; x < PX_W; x += 40) fill(PAL.wallDark, x, 40, 1, PXC.HORIZON - 70);
  // High windows with a cool sky.
  for (let x = 18; x < PX_W; x += 80) {
    fill(PAL.ink, x - 1, 7, 42, 26);
    fill(PAL.skyDark, x, 8, 40, 24);
    fill(PAL.sky, x, 8, 40, 9);
    fill(PAL.ink, x + 19, 8, 2, 24);
    fill(PAL.ink, x, 19, 40, 1);
  }
  // Pennant string.
  for (let x = 4; x < PX_W; x += 12) {
    const c = [PAL.gold, PAL.teal, PAL.red, PAL.cream][(x / 12) % 4 | 0];
    fill(PAL.ink, x, 44, 9, 1);
    for (let r = 0; r < 5; r += 1) fill(c, x + r, 45 + r, 9 - r * 2, 1);
  }
  // Bleachers: stepped rows with dotted crowd heads.
  for (let row = 0; row < 4; row += 1) {
    const y = 120 + row * 14;
    fill(PAL.wallLight, 0, y, PX_W, 3);
    fill(PAL.wallDark, 0, y + 3, PX_W, 11);
    for (let x = 2 + (row % 2) * 4; x < PX_W; x += 8) {
      if (noise(x, row) < 0.35) continue;
      const shirt = [PAL.red, PAL.teal, PAL.gold, PAL.cream, PAL.purple, PAL.sky][Math.floor(noise(row, x) * 6)];
      fill(PAL.skinShade, x + 1, y - 4, 3, 3);
      fill(shirt, x, y - 1, 5, 4);
    }
  }
  fill(PAL.ink, 0, PXC.HORIZON - 14, PX_W, 2);
  fill(PAL.redDark, 0, PXC.HORIZON - 12, PX_W, 12);
  for (let x = 0; x < PX_W; x += 32) fill(PAL.red, x + 2, PXC.HORIZON - 11, 28, 4);
  // Wooden floor: boards with grain, darker toward the viewer.
  for (let y = PXC.HORIZON; y < PX_H; y += 1) {
    const band = Math.floor((y - PXC.HORIZON) / 5);
    const base = band % 2 === 0 ? PAL.wood : PAL.woodMid;
    fill(y > 250 ? PAL.woodMid : base, 0, y, PX_W, 1);
    for (let x = (band * 37) % 61; x < PX_W; x += 61) fill(PAL.woodDark, x, y, 1, 1);
    for (let x = 0; x < PX_W; x += 3) if (noise(x, y) > 0.93) fill(PAL.woodDark, x, y, 2, 1);
  }
  fill(PAL.woodDark, 0, PXC.HORIZON, PX_W, 1);
  paintLines(ctx, PAL.cream);
  fill(PAL.ink, 0, PX_H - 1, PX_W, 1);
};

const paintNet = (ctx: CanvasRenderingContext2D): void => {
  const fill = (color: number, x: number, y: number, w: number, h: number, alpha = 1): void => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = css(color);
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
  };
  const top = PXC.NET_TOP;
  const cx = 6;
  // Post with a pad near the floor.
  fill(PAL.ink, cx - 2, top - 4, 4, PXC.FLOOR - top + 5);
  fill(PAL.muted, cx - 1, top - 3, 2, PXC.FLOOR - top + 3);
  fill(PAL.red, cx - 2, PXC.FLOOR - 14, 4, 12);
  // Mesh seen edge-on as a slightly wide band, then the white top tape.
  for (let y = top; y < top + 27; y += 3) fill(PAL.cream, cx - 4, y, 9, 1, 0.55);
  for (let x = cx - 4; x <= cx + 4; x += 3) fill(PAL.cream, x, top, 1, 27, 0.4);
  fill(PAL.ink, cx - 5, top - 2, 11, 4);
  fill(PAL.cream, cx - 4, top - 1, 9, 2);
  fill(PAL.ink, cx - 4, top + 27, 9, 1);
  // Floor shadow.
  fill(PAL.ink, cx - 6, PXC.FLOOR, 13, 2, 0.35);
};

export type CourtLook = 'gym' | 'beach' | 'night';

const makeTexture = (scene: Phaser.Scene, key: string, w: number, paint: (ctx: CanvasRenderingContext2D) => void): void => {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, PX_H);
  if (!tex) return;
  paint(tex.getContext());
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
};

/** Background texture key for a court (painted once per game). */
export const courtKey = (court: string): string => `px-${court === 'beach' || court === 'night' ? court : 'gym'}`;

export const ensureCourtTextures = (scene: Phaser.Scene, court: string = 'gym'): void => {
  const key = courtKey(court);
  makeTexture(scene, key, PX_W, key === 'px-beach' ? paintBeach : key === 'px-night' ? paintNight : paintGym);
  makeTexture(scene, 'px-net', 12, paintNet);
};

/** Background (depth 0) and net (depth 5: in front of players, behind the ball). */
export const drawPxCourt = (scene: Phaser.Scene, court: string = 'gym'): void => {
  ensureCourtTextures(scene, court);
  scene.add.image(0, 0, courtKey(court)).setOrigin(0, 0).setDepth(0);
  scene.add.image(PXC.NET_X - 6, 0, 'px-net').setOrigin(0, 0).setDepth(5);
};
