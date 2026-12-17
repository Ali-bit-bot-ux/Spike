import Phaser from 'phaser';
import { PAL, css } from './Palette';

/**
 * Paper-doll pixel hero (ART_BRIEF pivot): a skeleton per frame is drawn as pixel
 * limbs on a canvas, outlined in ink, and registered as a spritesheet + animations.
 * Heroes differ by palette and hairstyle; teams by jersey colour.
 */
export const CELL_W = 48;
export const CELL_H = 52;
/** Feet sit on this row of the cell; sprites use origin (0.5, FOOT_Y / CELL_H). */
export const FOOT_Y = 50;

export type DollAnim = 'idle' | 'run' | 'jump' | 'spike' | 'receive' | 'block' | 'serve' | 'win' | 'lose';
export type Hair = 'spiky' | 'short' | 'ponytail' | 'bob';
export type Team = 'left' | 'right' | 'boss';

export interface HeroLook {
  hair: Hair;
  hairColor: number;
  hairShade: number;
  skin: number;
  skinShade: number;
  band?: number;
}

interface Jersey { main: number; shade: number; shorts: number; shortsShade: number; stripe: number }

const JERSEY: Record<Team, Jersey> = {
  left: { main: PAL.teal, shade: PAL.tealDark, shorts: PAL.night, shortsShade: PAL.ink, stripe: PAL.cream },
  right: { main: PAL.red, shade: PAL.redDark, shorts: PAL.night, shortsShade: PAL.ink, stripe: PAL.cream },
  boss: { main: PAL.purple, shade: PAL.purpleDark, shorts: PAL.night, shortsShade: PAL.ink, stripe: PAL.gold },
};

export const LOOKS: Record<string, HeroLook> = {
  kira: { hair: 'spiky', hairColor: PAL.hairBlond, hairShade: PAL.goldDark, skin: PAL.skin, skinShade: PAL.skinShade, band: PAL.red },
  ren: { hair: 'short', hairColor: PAL.hairBlack, hairShade: PAL.ink, skin: PAL.skin, skinShade: PAL.skinShade },
  mika: { hair: 'ponytail', hairColor: PAL.hairBrown, hairShade: PAL.ink, skin: PAL.skin, skinShade: PAL.skinShade, band: PAL.sky },
  aoi: { hair: 'bob', hairColor: PAL.skyDark, hairShade: PAL.wallDark, skin: PAL.skin, skinShade: PAL.skinShade },
  sora: { hair: 'short', hairColor: PAL.cream, hairShade: PAL.muted, skin: PAL.skin, skinShade: PAL.skinShade, band: PAL.gold },
  yui: { hair: 'bob', hairColor: PAL.pink, hairShade: PAL.redDark, skin: PAL.skin, skinShade: PAL.skinShade },
  taro: { hair: 'short', hairColor: PAL.hairBrown, hairShade: PAL.ink, skin: PAL.skinDark, skinShade: PAL.woodMid, band: PAL.green },
  kaito: { hair: 'spiky', hairColor: PAL.hairBlack, hairShade: PAL.ink, skin: PAL.skin, skinShade: PAL.skinShade, band: PAL.purple },
};
export const lookFor = (hero: string): HeroLook => LOOKS[hero] ?? LOOKS[Object.keys(LOOKS)[hero.length % 4]];

/** Joint angles in degrees: 0 = straight down, +90 = forward, 180 = straight up. */
interface Pose {
  /** Hip offset from the standing hip. */
  hx?: number; hy?: number;
  /** Torso lean (+ forward). */
  lean?: number;
  /** Head nod (+ down/forward), in px. */
  nod?: number;
  af: [number, number]; ab: [number, number];
  lf: [number, number]; lb: [number, number];
}

const ANIMS: Record<DollAnim, { fps: number; loop: boolean; poses: Pose[] }> = {
  idle: { fps: 6, loop: true, poses: [0, 1, 2, 1].map((b): Pose => ({
    hy: 2 + b * 0.5, lean: 14, af: [28 + b * 2, 70], ab: [18 + b * 2, 60], lf: [26, -6], lb: [-6, -18],
  })) },
  run: { fps: 14, loop: true, poses: [0, 1, 2, 3, 4, 5].map((i): Pose => {
    const p = (i / 6) * Math.PI * 2;
    const leg = (q: number): [number, number] => { const a = 38 * Math.sin(q); return [a, a - 12 - 55 * Math.max(0, -Math.sin(q))]; };
    const arm = (q: number): [number, number] => { const a = -40 * Math.sin(q); return [a, a + 75]; };
    return { hy: Math.abs(Math.sin(p)) > 0.8 ? 0 : 1, lean: 22, af: arm(p), ab: arm(p + Math.PI), lf: leg(p), lb: leg(p + Math.PI) };
  }) },
  jump: { fps: 12, loop: false, poses: [
    { hy: 0, lean: 4, af: [150, 165], ab: [140, 160], lf: [4, 0], lb: [-8, -6] },
    { hy: -2, lean: 6, af: [165, 175], ab: [155, 170], lf: [55, -15], lb: [25, -40] },
    { hy: -2, lean: 2, af: [175, 180], ab: [160, 175], lf: [40, -30], lb: [10, -55] },
  ] },
  spike: { fps: 16, loop: false, poses: [
    { hy: -2, lean: -16, nod: -1, af: [205, 235], ab: [140, 150], lf: [40, -40], lb: [5, -60] },
    { hy: -2, lean: 6, af: [165, 140], ab: [120, 110], lf: [35, -20], lb: [0, -40] },
    { hy: -1, lean: 26, nod: 1, af: [95, 70], ab: [40, 30], lf: [25, 0], lb: [-10, -20] },
    { hy: 0, lean: 22, nod: 1, af: [45, 25], ab: [20, 10], lf: [15, 0], lb: [-12, -10] },
  ] },
  receive: { fps: 14, loop: false, poses: [
    { hy: 5, lean: 24, af: [55, 62], ab: [50, 58], lf: [60, -5], lb: [8, -28] },
    { hy: 6, lean: 22, af: [78, 82], ab: [74, 80], lf: [62, -4], lb: [10, -30] },
    { hy: 3, lean: 14, af: [100, 104], ab: [96, 100], lf: [35, -5], lb: [0, -18] },
  ] },
  block: { fps: 10, loop: false, poses: [
    { hy: 0, lean: 0, af: [172, 178], ab: [166, 174], lf: [6, 0], lb: [-6, -4] },
    { hy: 0, lean: 6, af: [160, 168], ab: [154, 162], lf: [10, 0], lb: [-4, -2] },
  ] },
  serve: { fps: 12, loop: false, poses: [
    { hy: 0, lean: 2, af: [-20, 10], ab: [168, 176], lf: [14, 0], lb: [-14, -8] },
    { hy: 0, lean: -12, nod: -1, af: [210, 235], ab: [150, 160], lf: [10, 0], lb: [-16, -10] },
    { hy: 0, lean: 8, af: [160, 140], ab: [70, 60], lf: [18, 0], lb: [-12, -12] },
    { hy: 1, lean: 22, af: [70, 40], ab: [20, 15], lf: [24, -4], lb: [-8, -20] },
  ] },
  win: { fps: 8, loop: true, poses: [
    { hy: 0, lean: -4, af: [170, 175], ab: [20, 60], lf: [4, 0], lb: [-6, -6] },
    { hy: -3, lean: -6, nod: -1, af: [178, 180], ab: [25, 70], lf: [20, -20], lb: [-10, -30] },
    { hy: -4, lean: -6, nod: -1, af: [175, 178], ab: [25, 70], lf: [25, -25], lb: [-12, -35] },
    { hy: -1, lean: -4, af: [165, 172], ab: [20, 60], lf: [8, -4], lb: [-8, -10] },
  ] },
  lose: { fps: 3, loop: true, poses: [
    { hy: 3, lean: 38, nod: 2, af: [4, 2], ab: [-2, -4], lf: [18, -4], lb: [-4, -10] },
    { hy: 4, lean: 42, nod: 2, af: [6, 4], ab: [0, -2], lf: [18, -4], lb: [-4, -10] },
  ] },
};
export const DOLL_ANIMS = Object.keys(ANIMS) as DollAnim[];
export const animLoops = (anim: DollAnim): boolean => ANIMS[anim].loop;

const rad = (deg: number): number => (deg * Math.PI) / 180;
const dirOf = (deg: number): [number, number] => [Math.sin(rad(deg)), Math.cos(rad(deg))];

class Px {
  constructor(private ctx: CanvasRenderingContext2D, private ox: number, private oy: number) {}
  rect(x: number, y: number, w: number, h: number, color: number): void {
    this.ctx.fillStyle = css(color);
    this.ctx.fillRect(this.ox + Math.round(x), this.oy + Math.round(y), w, h);
  }
  /** Thick pixel segment: square stamps along the line. */
  limb(x0: number, y0: number, x1: number, y1: number, w: number, color: number): void {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      this.rect(x0 + (x1 - x0) * t - w / 2, y0 + (y1 - y0) * t - w / 2, w, w, color);
    }
  }
  disc(cx: number, cy: number, r: number, color: number): void {
    for (let y = -Math.ceil(r); y <= Math.ceil(r); y += 1) {
      for (let x = -Math.ceil(r); x <= Math.ceil(r); x += 1) {
        if (x * x + y * y <= r * r + r * 0.6) this.rect(cx + x, cy + y, 1, 1, color);
      }
    }
  }
}

const THIGH = 7;
const SHIN = 8;
const UPPER = 6;
const FORE = 6;
const TORSO = 11;

const drawLeg = (p: Px, hip: [number, number], a: [number, number], j: Jersey, look: HeroLook, back: boolean): void => {
  const [d1x, d1y] = dirOf(a[0]);
  const knee: [number, number] = [hip[0] + d1x * THIGH, hip[1] + d1y * THIGH];
  const [d2x, d2y] = dirOf(a[1]);
  const foot: [number, number] = [knee[0] + d2x * SHIN, knee[1] + d2y * SHIN];
  p.limb(hip[0], hip[1], knee[0], knee[1], 4, back ? j.shortsShade : j.shorts);
  p.limb(knee[0], knee[1], foot[0], foot[1], 3, back ? look.skinShade : look.skin);
  // Sock + shoe pointing forward.
  p.rect(foot[0] - 1, foot[1] - 1, 3, 1, back ? PAL.muted : PAL.cream);
  p.rect(foot[0] - 1, foot[1], 5, 2, back ? PAL.line : PAL.night);
};

const drawArm = (p: Px, sh: [number, number], a: [number, number], j: Jersey, look: HeroLook, back: boolean): void => {
  const [d1x, d1y] = dirOf(a[0]);
  const elbow: [number, number] = [sh[0] + d1x * UPPER, sh[1] + d1y * UPPER];
  const [d2x, d2y] = dirOf(a[1]);
  const hand: [number, number] = [elbow[0] + d2x * FORE, elbow[1] + d2y * FORE];
  p.limb(sh[0], sh[1], sh[0] + d1x * 3, sh[1] + d1y * 3, 4, back ? j.shade : j.main);
  p.limb(sh[0] + d1x * 3, sh[1] + d1y * 3, elbow[0], elbow[1], 3, back ? look.skinShade : look.skin);
  p.limb(elbow[0], elbow[1], hand[0], hand[1], 3, back ? look.skinShade : look.skin);
};

const drawHair = (p: Px, hx: number, hy: number, look: HeroLook): void => {
  const c = look.hairColor;
  const s = look.hairShade;
  // Cap over the top and back of the head (the face looks toward +x).
  for (let y = -6; y <= -1; y += 1) {
    for (let x = -6; x <= 5; x += 1) {
      if (x * x + y * y <= 40 && (y <= -3 || x <= -1)) p.rect(hx + x, hy + y, 1, 1, y === -1 || x === -6 ? s : c);
    }
  }
  p.rect(hx - 6, hy - 1, 3, 4, c);
  if (look.hair === 'spiky') {
    // Spikes swept back (toward -x), like hair caught in the wind.
    for (const [x, n] of [[3, 3], [0, 4], [-3, 4], [-6, 3]] as const) {
      for (let k = 0; k < n; k += 1) p.rect(hx + x - k, hy - 6 - k, 2, 1, k === n - 1 ? s : c);
    }
    for (let k = 0; k < 3; k += 1) p.rect(hx - 8 - k, hy - 4 + k, 2, 1, c);
    p.rect(hx + 3, hy - 5, 3, 2, c);
  } else if (look.hair === 'short') {
    p.rect(hx - 5, hy - 7, 9, 2, c);
    p.rect(hx + 3, hy - 5, 3, 2, c);
  } else if (look.hair === 'ponytail') {
    p.rect(hx - 4, hy - 7, 8, 2, c);
    p.rect(hx - 9, hy - 5, 3, 3, c);
    p.rect(hx - 11, hy - 3, 3, 6, s);
  } else {
    p.rect(hx - 6, hy - 7, 11, 2, c);
    p.rect(hx - 7, hy - 2, 3, 7, c);
    p.rect(hx + 4, hy - 5, 3, 4, c);
  }
  if (look.band !== undefined) p.rect(hx - 6, hy - 4, 11, 1, look.band);
};

const drawFrame = (ctx: CanvasRenderingContext2D, ox: number, pose: Pose, j: Jersey, look: HeroLook): void => {
  const p = new Px(ctx, ox, 0);
  const hip: [number, number] = [22 + (pose.hx ?? 0), FOOT_Y - THIGH - SHIN + 1 + (pose.hy ?? 0)];
  const lean = rad(pose.lean ?? 0);
  const neck: [number, number] = [hip[0] + Math.sin(lean) * TORSO, hip[1] - Math.cos(lean) * TORSO];
  const shoulder: [number, number] = [neck[0] - 1, neck[1] + 2];

  drawLeg(p, [hip[0] - 1, hip[1]], pose.lb, j, look, true);
  drawArm(p, shoulder, pose.ab, j, look, true);
  // Torso: jersey with a chest stripe, shorts at the hip.
  p.limb(hip[0], hip[1] - 2, neck[0], neck[1] + 1, 8, j.main);
  p.limb(hip[0] - 3, hip[1] - 3, neck[0] - 3, neck[1] + 2, 2, j.shade);
  const mid = [(hip[0] + neck[0]) / 2, (hip[1] + neck[1]) / 2];
  p.rect(mid[0] - 2, mid[1] - 2, 5, 1, j.stripe);
  p.limb(hip[0], hip[1], hip[0] + 1, hip[1] + 1, 7, j.shorts);
  drawLeg(p, [hip[0] + 1, hip[1]], pose.lf, j, look, false);
  // Head: big chibi head, eye toward +x.
  const head: [number, number] = [neck[0] + 2 + (pose.nod ?? 0), neck[1] - 5 + Math.max(0, pose.nod ?? 0)];
  p.disc(head[0], head[1], 5.6, look.skin);
  p.rect(head[0] - 2, head[1] + 3, 4, 2, look.skinShade);
  drawHair(p, head[0], head[1], look);
  p.rect(head[0] + 3, head[1] - 1, 1, 2, PAL.ink);
  p.rect(head[0] + 4, head[1] + 2, 1, 1, look.skinShade);
  drawArm(p, [shoulder[0] + 1, shoulder[1]], pose.af, j, look, false);
};

/** 1 px ink outline around every opaque pixel of a cell (4-neighbourhood). */
const outline = (ctx: CanvasRenderingContext2D, ox: number): void => {
  const img = ctx.getImageData(ox, 0, CELL_W, CELL_H);
  const a = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < CELL_W && y < CELL_H && img.data[(y * CELL_W + x) * 4 + 3] > 0;
  const ink: Array<[number, number]> = [];
  for (let y = 0; y < CELL_H; y += 1) {
    for (let x = 0; x < CELL_W; x += 1) {
      if (!a(x, y) && (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1))) ink.push([x, y]);
    }
  }
  ctx.fillStyle = css(PAL.ink);
  for (const [x, y] of ink) ctx.fillRect(ox + x, y, 1, 1);
};

export const dollKey = (hero: string, team: Team): string => `doll-${hero}-${team}`;
export const animKey = (texture: string, anim: DollAnim): string => `${texture}:${anim}`;

/** Builds (once) the spritesheet + animations for a hero in a team's jersey; returns the texture key. */
export const buildDoll = (scene: Phaser.Scene, hero: string, team: Team): string => {
  const key = dollKey(hero, team);
  if (scene.textures.exists(key)) return key;
  const look = lookFor(hero);
  const jersey = JERSEY[team];
  const total = DOLL_ANIMS.reduce((n, anim) => n + ANIMS[anim].poses.length, 0);
  const tex = scene.textures.createCanvas(key, CELL_W * total, CELL_H);
  if (!tex) return key;
  const ctx = tex.getContext();
  let frame = 0;
  const ranges: Partial<Record<DollAnim, [number, number]>> = {};
  for (const anim of DOLL_ANIMS) {
    const start = frame;
    for (const pose of ANIMS[anim].poses) {
      const ox = frame * CELL_W;
      drawFrame(ctx, ox, pose, jersey, look);
      outline(ctx, ox);
      tex.add(frame, 0, ox, 0, CELL_W, CELL_H);
      frame += 1;
    }
    ranges[anim] = [start, frame - 1];
  }
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  for (const anim of DOLL_ANIMS) {
    const [a, b] = ranges[anim]!;
    scene.anims.create({
      key: animKey(key, anim),
      frames: scene.anims.generateFrameNumbers(key, { start: a, end: b }),
      frameRate: ANIMS[anim].fps,
      repeat: ANIMS[anim].loop ? -1 : 0,
    });
  }
  return key;
};
