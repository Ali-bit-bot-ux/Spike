import Phaser from 'phaser';
import { PAL, css } from '../../art/Palette';

/**
 * Hand-made 7 px tall uppercase pixel font (Latin + Cyrillic + digits), drawn in code,
 * so there is no font file and no licence to track. 'x' = ink pixel.
 */
const G: Record<string, string> = {
  A: '.xxx.|x...x|x...x|xxxxx|x...x|x...x|x...x', B: 'xxxx.|x...x|x...x|xxxx.|x...x|x...x|xxxx.',
  C: '.xxx.|x...x|x....|x....|x....|x...x|.xxx.', D: 'xxxx.|x...x|x...x|x...x|x...x|x...x|xxxx.',
  E: 'xxxxx|x....|x....|xxxx.|x....|x....|xxxxx', F: 'xxxxx|x....|x....|xxxx.|x....|x....|x....',
  G: '.xxx.|x...x|x....|x.xxx|x...x|x...x|.xxxx', H: 'x...x|x...x|x...x|xxxxx|x...x|x...x|x...x',
  I: 'xxx|.x.|.x.|.x.|.x.|.x.|xxx', J: '..xxx|...x.|...x.|...x.|...x.|x..x.|.xx..',
  K: 'x...x|x..x.|x.x..|xx...|x.x..|x..x.|x...x', L: 'x....|x....|x....|x....|x....|x....|xxxxx',
  M: 'x...x|xx.xx|x.x.x|x.x.x|x...x|x...x|x...x', N: 'x...x|xx..x|x.x.x|x..xx|x...x|x...x|x...x',
  O: '.xxx.|x...x|x...x|x...x|x...x|x...x|.xxx.', P: 'xxxx.|x...x|x...x|xxxx.|x....|x....|x....',
  Q: '.xxx.|x...x|x...x|x...x|x.x.x|x..x.|.xx.x', R: 'xxxx.|x...x|x...x|xxxx.|x.x..|x..x.|x...x',
  S: '.xxxx|x....|x....|.xxx.|....x|....x|xxxx.', T: 'xxxxx|..x..|..x..|..x..|..x..|..x..|..x..',
  U: 'x...x|x...x|x...x|x...x|x...x|x...x|.xxx.', V: 'x...x|x...x|x...x|x...x|x...x|.x.x.|..x..',
  W: 'x...x|x...x|x...x|x.x.x|x.x.x|xx.xx|x...x', X: 'x...x|x...x|.x.x.|..x..|.x.x.|x...x|x...x',
  Y: 'x...x|x...x|.x.x.|..x..|..x..|..x..|..x..', Z: 'xxxxx|....x|...x.|..x..|.x...|x....|xxxxx',
  0: '.xxx.|x...x|x..xx|x.x.x|xx..x|x...x|.xxx.', 1: '..x..|.xx..|..x..|..x..|..x..|..x..|.xxx.',
  2: '.xxx.|x...x|....x|...x.|..x..|.x...|xxxxx', 3: 'xxxx.|....x|....x|.xxx.|....x|....x|xxxx.',
  4: '...x.|..xx.|.x.x.|x..x.|xxxxx|...x.|...x.', 5: 'xxxxx|x....|xxxx.|....x|....x|x...x|.xxx.',
  6: '.xxx.|x....|x....|xxxx.|x...x|x...x|.xxx.', 7: 'xxxxx|....x|...x.|..x..|..x..|..x..|..x..',
  8: '.xxx.|x...x|x...x|.xxx.|x...x|x...x|.xxx.', 9: '.xxx.|x...x|x...x|.xxxx|....x|....x|.xxx.',
  ' ': '...|...|...|...|...|...|...', '!': 'x|x|x|x|x|.|x', '?': '.xxx.|x...x|....x|...x.|..x..|.....|..x..',
  '.': '.|.|.|.|.|.|x', ',': '..|..|..|..|..|.x|x.', ':': '.|.|x|.|.|x|.', ';': '..|..|.x|..|..|.x|x.',
  '-': '....|....|....|xxxx|....|....|....', '—': '.....|.....|.....|xxxxx|.....|.....|.....',
  '·': '.|.|.|x|.|.|.', "'": 'x|x|.|.|.|.|.', '"': 'x.x|x.x|...|...|...|...|...',
  '(': '.x|x.|x.|x.|x.|x.|.x', ')': 'x.|.x|.x|.x|.x|.x|x.', '/': '....x|...x.|...x.|..x..|.x...|.x...|x....',
  '+': '.....|..x..|..x..|xxxxx|..x..|..x..|.....', '=': '....|....|xxxx|....|xxxx|....|....',
  '%': 'xx..x|xx..x|...x.|..x..|.x...|x..xx|x..xx', '×': '.....|x...x|.x.x.|..x..|.x.x.|x...x|.....',
  '<': '...x|..x.|.x..|x...|.x..|..x.|...x', '>': 'x...|.x..|..x.|...x|..x.|.x..|x...',
  Б: 'xxxxx|x....|x....|xxxx.|x...x|x...x|xxxx.', Г: 'xxxxx|x....|x....|x....|x....|x....|x....',
  Д: '..xx.|.x.x.|.x.x.|.x.x.|.x.x.|xxxxx|x...x', Ж: 'x.x.x|x.x.x|x.x.x|.xxx.|x.x.x|x.x.x|x.x.x',
  И: 'x...x|x...x|x..xx|x.x.x|xx..x|x...x|x...x', Й: '.x.x.|x...x|x..xx|x.x.x|xx..x|x...x|x...x',
  Л: '..xxx|.x..x|.x..x|.x..x|.x..x|.x..x|x...x', П: 'xxxxx|x...x|x...x|x...x|x...x|x...x|x...x',
  У: 'x...x|x...x|x...x|.xxxx|....x|....x|xxxx.', Ф: '..x..|.xxx.|x.x.x|x.x.x|.xxx.|..x..|..x..',
  Ц: 'x..x.|x..x.|x..x.|x..x.|x..x.|xxxxx|....x', Ч: 'x...x|x...x|x...x|.xxxx|....x|....x|....x',
  Ш: 'x.x.x|x.x.x|x.x.x|x.x.x|x.x.x|x.x.x|xxxxx', Щ: 'x.x.x.|x.x.x.|x.x.x.|x.x.x.|x.x.x.|xxxxxx|.....x',
  Ъ: 'xx...|.x...|.x...|.xxx.|.x..x|.x..x|.xxx.', Ы: 'x...x|x...x|x...x|xxx.x|x.x.x|x.x.x|xxx.x',
  Ь: 'x....|x....|x....|xxxx.|x...x|x...x|xxxx.', Э: 'xxxx.|....x|....x|.xxxx|....x|....x|xxxx.',
  Ю: 'x..x.|x.x.x|x.x.x|xxx.x|x.x.x|x.x.x|x..x.', Я: '.xxxx|x...x|x...x|.xxxx|..x.x|.x..x|x...x',
  Ё: '.x.x.|xxxxx|x....|xxxx.|x....|x....|xxxxx',
};
const SAME: Record<string, string> = { А: 'A', В: 'B', Е: 'E', З: '3', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X' };
for (const [cyr, lat] of Object.entries(SAME)) G[cyr] = G[lat];

export type PxColor = 'cream' | 'gold' | 'sky' | 'red' | 'muted' | 'green' | 'ink' | 'orange';
const FILL: Record<PxColor, number> = {
  cream: PAL.cream, gold: PAL.gold, sky: PAL.sky, red: PAL.red, muted: PAL.muted, green: PAL.green, ink: PAL.ink, orange: PAL.orange,
};
/** Glyph cell: 7 px glyph + 1 px outline on every side. */
const CELL_H = 9;
export const PX_FONT_SIZE = CELL_H;
export const fontKey = (color: PxColor): string => `pxfont-${color}`;

const glyphRows = (ch: string): string[] => G[ch].split('|');

const buildFont = (scene: Phaser.Scene, color: PxColor): void => {
  const key = fontKey(color);
  if (scene.textures.exists(key)) return;
  const chars = Object.keys(G);
  const width = chars.reduce((sum, ch) => sum + glyphRows(ch)[0].length + 2, 0);
  const tex = scene.textures.createCanvas(key, width, CELL_H);
  if (!tex) return;
  const ctx = tex.getContext();
  const outlined = color !== 'ink';
  const data: Phaser.Types.GameObjects.BitmapText.BitmapFontData = {
    font: key, size: CELL_H, lineHeight: CELL_H + 1, retroFont: false, chars: {},
  };
  let x = 0;
  for (const ch of chars) {
    const rows = glyphRows(ch);
    const w = rows[0].length;
    const on = (cx: number, cy: number): boolean => cy >= 0 && cy < 7 && cx >= 0 && cx < w && rows[cy][cx] === 'x';
    if (outlined) {
      ctx.fillStyle = css(PAL.ink);
      for (let cy = -1; cy <= 7; cy += 1) {
        for (let cx = -1; cx <= w; cx += 1) {
          if (on(cx, cy)) continue;
          let near = false;
          for (let dy = -1; dy <= 1 && !near; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (on(cx + dx, cy + dy)) { near = true; break; }
          if (near) ctx.fillRect(x + 1 + cx, 1 + cy, 1, 1);
        }
      }
    }
    ctx.fillStyle = css(FILL[color]);
    for (let cy = 0; cy < 7; cy += 1) for (let cx = 0; cx < w; cx += 1) if (on(cx, cy)) ctx.fillRect(x + 1 + cx, 1 + cy, 1, 1);
    const cw = w + 2;
    data.chars[ch.charCodeAt(0)] = {
      x, y: 0, width: cw, height: CELL_H, centerX: Math.floor(cw / 2), centerY: Math.floor(CELL_H / 2),
      xOffset: 0, yOffset: 0, xAdvance: w + 1, data: {}, kerning: {},
      u0: x / width, v0: 0, u1: (x + cw) / width, v1: 1,
    } as Phaser.Types.GameObjects.BitmapText.BitmapFontCharacterData;
    x += cw;
  }
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  scene.cache.bitmapFont.add(key, { data, texture: key, frame: null });
};

/** Builds every colour of the pixel font once per game (idempotent). */
export const registerPxFonts = (scene: Phaser.Scene): void => {
  for (const color of Object.keys(FILL) as PxColor[]) buildFont(scene, color);
};

/** Uppercases and replaces glyphs the font lacks, so no string renders blank. */
export const pxSafe = (text: string): string =>
  [...text.toUpperCase()].map((ch) => (ch === '\n' || G[ch] ? ch : ch === '…' ? '...' : '?')).join('');

export interface PxTextOptions {
  color?: PxColor;
  scale?: number;
  originX?: number;
  originY?: number;
  depth?: number;
  align?: 0 | 1 | 2;
}

/** Pixel text at an integer scale; origin defaults to the centre. */
export const pxText = (scene: Phaser.Scene, x: number, y: number, text: string, opts: PxTextOptions = {}): Phaser.GameObjects.BitmapText => {
  const t = scene.add.bitmapText(Math.round(x), Math.round(y), fontKey(opts.color ?? 'cream'), pxSafe(text), CELL_H * (opts.scale ?? 1), opts.align ?? 1);
  t.setOrigin(opts.originX ?? 0.5, opts.originY ?? 0.5);
  if (opts.depth !== undefined) t.setDepth(opts.depth);
  return t;
};

/** Sets text through pxSafe; skips the update when unchanged. */
export const setPxText = (t: Phaser.GameObjects.BitmapText, text: string): void => {
  const safe = pxSafe(text);
  if (t.text !== safe) t.setText(safe);
};

/** Shrinks the integer scale until the text fits `maxWidth` (minimum 1). */
export const fitPxText = (t: Phaser.GameObjects.BitmapText, maxWidth: number, scale: number): void => {
  let s = scale;
  t.setFontSize(CELL_H * s);
  while (s > 1 && t.width > maxWidth) { s -= 1; t.setFontSize(CELL_H * s); }
};

/** Width in px of `text` at scale 1 (glyph widths + 1 px spacing). */
export const pxWidth = (text: string): number =>
  [...pxSafe(text)].reduce((w, ch) => w + (G[ch] ? glyphRows(ch)[0].length + 1 : 4), 0);

/** Greedy word wrap to lines no wider than `maxWidth` px at scale 1. */
export const wrapPx = (text: string, maxWidth: number): string[] => {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && pxWidth(next) > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
};
