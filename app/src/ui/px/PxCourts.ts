import { PAL, css } from '../../art/Palette';
import { PX_H, PX_MAX_W, PX_SIDE, PX_W } from '../../core/PixelMode';
import { PXC, noise, paintGym, paintLines } from './PxCourt';

/** Court art spans the widest canvas: play area 0..480 plus PX_SIDE on each side. */
const L = -PX_SIDE;
const R = PX_W + PX_SIDE;
const TW = PX_MAX_W;

type Fill = (color: number, x: number, y: number, w: number, h: number, alpha?: number) => void;

const filler = (ctx: CanvasRenderingContext2D): Fill => (color, x, y, w, h, alpha = 1) => {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = css(color);
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
};

/** Checkerboard dither between two colours over a band (pixel-art gradient). */
const dither = (fill: Fill, b: number, y0: number, h: number): void => {
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = L + (y % 2); x < R; x += 2) fill(b, x, y, 1, 1);
  }
};

const palm = (fill: Fill, x: number, base: number, lean: number): void => {
  for (let i = 0; i < 56; i += 1) {
    const px = Math.round(x + lean * (i / 56) ** 2 * 18);
    fill(i % 6 < 3 ? PAL.woodMid : PAL.woodDark, px, base - i, 3, 1);
  }
  const tx = Math.round(x + lean * 18);
  const ty = base - 56;
  for (const [dx, dy, len] of [[-1, 0, 20], [1, 0, 20], [-1, -1, 14], [1, -1, 14], [-1, 1, 12], [1, 1, 12]] as const) {
    for (let k = 0; k < len; k += 1) {
      const sag = Math.round((k * k) / (len * 1.6)) + dy * Math.round(k / 3);
      fill(k % 4 === 0 ? PAL.tealDark : PAL.green, tx + 1 + dx * k, ty + sag, 2, 2);
    }
  }
  fill(PAL.woodDark, tx - 1, ty + 1, 3, 3);
};

/** Beach court (career matches 5-7): sky, sun, sea, palms, sand, blue rope lines. */
export const paintBeach = (ctx: CanvasRenderingContext2D): void => {
  ctx.save();
  ctx.translate(PX_SIDE, 0);
  const fill = filler(ctx);
  fill(PAL.skyDark, L, 0, TW, 46);
  dither(fill, PAL.sky, 46, 8);
  fill(PAL.sky, L, 54, TW, 60);
  dither(fill, PAL.cream, 104, 10);
  // Sun with a pixel rim.
  for (let y = -16; y <= 16; y += 1) {
    for (let x = -16; x <= 16; x += 1) {
      const d = x * x + y * y;
      if (d <= 256) fill(d > 196 ? PAL.orange : PAL.gold, 400 + x, 52 + y, 1, 1);
    }
  }
  // Clouds.
  for (const [cx, cy, w] of [[60, 34, 40], [180, 22, 56], [300, 44, 36]] as const) {
    fill(PAL.cream, cx, cy, w, 6);
    fill(PAL.cream, cx + 6, cy - 4, w - 16, 4);
    fill(PAL.white, cx + 8, cy - 4, w - 24, 2);
  }
  // Sea with wave dashes.
  fill(PAL.tealDark, L, 114, TW, 2);
  for (let y = 116; y < 160; y += 1) {
    fill(y < 130 ? PAL.teal : PAL.tealDark, L, y, TW, 1);
    for (let x = (((y * 13) % 29)) - Math.ceil(PX_SIDE / 29) * 29; x < R; x += 29) if (y % 5 === 0) fill(PAL.cream, x, y, 5, 1, 0.8);
  }
  // Dry sand dunes behind the court.
  fill(PAL.white, L, 158, TW, 2, 0.8);
  fill(PAL.hairBlond, L, 160, TW, PXC.HORIZON - 160);
  for (let y = 160; y < PXC.HORIZON; y += 1) for (let x = (0) - Math.ceil(PX_SIDE / 2) * 2; x < R; x += 2) if (noise(x, y) > 0.9) fill(PAL.goldDark, x, y, 1, 1);
  palm(fill, 30, PXC.HORIZON - 4, 1);
  palm(fill, 446, PXC.HORIZON - 4, -1);
  palm(fill, 120, PXC.HORIZON - 10, -0.6);
  // Court sand: lighter far, darker near the viewer.
  for (let y = PXC.HORIZON; y < PX_H; y += 1) {
    fill(y > 248 ? PAL.goldDark : PAL.hairBlond, L, y, TW, 1);
    for (let x = (0) - Math.ceil(PX_SIDE / 2) * 2; x < R; x += 2) if (noise(x + 7, y) > 0.86) fill(y > 248 ? PAL.woodMid : PAL.goldDark, x, y, 1, 1);
  }
  paintLines(ctx, PAL.skyDark);
  fill(PAL.ink, L, PX_H - 1, TW, 1);
  ctx.restore();
};

/** Night arena (career matches 8-10): the gym in the dark under spotlights. */
export const paintNight = (ctx: CanvasRenderingContext2D): void => {
  ctx.save();
  ctx.translate(PX_SIDE, 0);
  paintGym(ctx);
  const fill = filler(ctx);
  fill(PAL.ink, L, 0, TW, PX_H, 0.55);
  // Stars in the windows.
  for (let x = (18) - Math.ceil(PX_SIDE / 80) * 80; x < R; x += 80) {
    for (let i = 0; i < 5; i += 1) fill(PAL.white, x + Math.floor(noise(x, i) * 38), 9 + Math.floor(noise(i, x) * 20), 1, 1);
  }
  // Spotlight beams, brighter toward the court.
  for (const sx of [110, 240, 370]) {
    fill(PAL.gold, sx - 4, 2, 9, 4);
    fill(PAL.white, sx - 2, 3, 5, 2);
    for (let y = 6; y < PXC.HORIZON + 30; y += 1) {
      const half = 3 + Math.round((y - 6) * 0.32);
      fill(PAL.cream, sx - half, y, half * 2, 1, 0.04 + (y / PX_H) * 0.05);
    }
  }
  // Lit floor pool.
  for (let y = PXC.HORIZON; y < PX_H; y += 1) {
    const half = 150 + (y - PXC.HORIZON) * 1.5;
    fill(PAL.cream, PX_W / 2 - half, y, half * 2, 1, 0.1);
  }
  fill(PAL.purple, L, PXC.HORIZON - 12, TW, 2, 0.8);
  ctx.restore();
};
