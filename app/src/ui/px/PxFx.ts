import Phaser from 'phaser';
import { PAL } from '../../art/Palette';
import { PX_H, PX_MAX_W, PX_SIDE, PX_W } from '../../core/PixelMode';
import { pxSafe, fontKey, PX_FONT_SIZE, type PxColor } from './PxFont';

interface Particle { img: Phaser.GameObjects.Image; vx: number; vy: number; life: number; max: number; g: number }
interface Label { text: Phaser.GameObjects.BitmapText; life: number; y0: number }

const PARTICLES = 72;
const LABELS = 6;

/**
 * Juice (R1.5): pooled particles, timing pop-ups, rings, flash, hitstop and slow motion.
 * No allocation per hit: everything is preallocated and recycled.
 */
export class PxFx {
  private particles: Particle[] = [];
  private labels: Label[] = [];
  private rings: Array<{ img: Phaser.GameObjects.Image; life: number }> = [];
  private flash: Phaser.GameObjects.Rectangle;
  private next = 0;
  private nextLabel = 0;
  /** Remaining hitstop (sim frozen), seconds of real time. */
  hitstop = 0;
  /** Remaining slow motion, seconds of real time, and its factor. */
  private slowT = 0;
  private slowK = 1;

  constructor(scene: Phaser.Scene) {
    for (let i = 0; i < PARTICLES; i += 1) {
      const img = scene.add.image(0, 0, 'px-dot').setDepth(30).setVisible(false);
      this.particles.push({ img, vx: 0, vy: 0, life: 0, max: 1, g: 0 });
    }
    for (let i = 0; i < LABELS; i += 1) {
      const text = scene.add.bitmapText(0, 0, fontKey('cream'), '', PX_FONT_SIZE * 2).setOrigin(0.5).setDepth(70).setVisible(false);
      this.labels.push({ text, life: 0, y0: 0 });
    }
    for (let i = 0; i < 3; i += 1) this.rings.push({ img: scene.add.image(0, 0, 'px-ring').setDepth(29).setVisible(false), life: 0 });
    this.flash = scene.add.rectangle(-PX_SIDE, 0, PX_MAX_W, PX_H, PAL.white, 1).setOrigin(0).setDepth(65).setAlpha(0).setVisible(false);
  }

  /** Multiplier for the sim clock this frame: 0 in hitstop, <1 in slow motion. */
  timeScale(): number {
    if (this.hitstop > 0) return 0;
    return this.slowT > 0 ? this.slowK : 1;
  }

  /** Hitstop then slow motion (PERFECT spike, GAME_LOOP pivot: 60-80 ms, 0.5x for 0.3 s). */
  impact(stopMs: number, slow = 1, slowMs = 0): void {
    this.hitstop = Math.max(this.hitstop, stopMs / 1000);
    if (slowMs > 0) { this.slowT = Math.max(this.slowT, slowMs / 1000); this.slowK = slow; }
  }

  burst(x: number, y: number, count: number, color: number, speed: number, opts: { spark?: boolean; up?: number; gravity?: number; life?: number } = {}): void {
    for (let i = 0; i < count; i += 1) {
      const p = this.particles[this.next];
      this.next = (this.next + 1) % PARTICLES;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s - (opts.up ?? 0);
      p.g = opts.gravity ?? 260;
      p.max = (opts.life ?? 0.45) * (0.6 + Math.random() * 0.4);
      p.life = p.max;
      p.img.setTexture(opts.spark && i % 2 === 0 ? 'px-spark' : 'px-dot').setTint(color).setPosition(x, y).setAlpha(1).setVisible(true);
    }
  }

  /** Floor dust: a low sideways puff. */
  dust(x: number, y: number, count = 6): void {
    for (let i = 0; i < count; i += 1) {
      const p = this.particles[this.next];
      this.next = (this.next + 1) % PARTICLES;
      const side = i % 2 === 0 ? 1 : -1;
      p.vx = side * (20 + Math.random() * 40);
      p.vy = -10 - Math.random() * 25;
      p.g = 60;
      p.max = 0.35 + Math.random() * 0.2;
      p.life = p.max;
      p.img.setTexture('px-dot').setTint(PAL.cream).setPosition(x + side * 3, y - 1).setAlpha(0.8).setVisible(true);
    }
  }

  ring(x: number, y: number, color: number): void {
    const r = this.rings.find((item) => item.life <= 0) ?? this.rings[0];
    r.life = 0.3;
    r.img.setPosition(x, y).setTint(color).setScale(0.5).setAlpha(1).setVisible(true);
  }

  label(x: number, y: number, text: string, color: PxColor, big = false): void {
    const l = this.labels[this.nextLabel];
    this.nextLabel = (this.nextLabel + 1) % LABELS;
    l.text.setFont(fontKey(color)).setText(pxSafe(text)).setFontSize(PX_FONT_SIZE * (big ? 3 : 2));
    l.y0 = Math.max(16, Math.min(PX_H - 40, y));
    l.text.setPosition(Math.round(Math.max(40, Math.min(PX_W - 40, x))), Math.round(l.y0)).setAlpha(1).setVisible(true);
    l.life = big ? 0.9 : 0.7;
  }

  whiteFlash(alpha: number): void {
    this.flash.setVisible(true).setAlpha(alpha);
  }

  /** Real-time update (dt in seconds), particles slow down with the sim. */
  update(dt: number): void {
    if (this.hitstop > 0) this.hitstop = Math.max(0, this.hitstop - dt);
    else if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    const k = dt * this.timeScale();
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.img.setVisible(false); continue; }
      p.vy += p.g * k;
      p.img.setPosition(Math.round(p.img.x + p.vx * k), Math.round(p.img.y + p.vy * k)).setAlpha(Math.min(1, (p.life / p.max) * 1.5));
    }
    for (const l of this.labels) {
      if (l.life <= 0) continue;
      l.life -= dt;
      if (l.life <= 0) { l.text.setVisible(false); continue; }
      l.y0 -= 14 * dt;
      l.text.setY(Math.round(l.y0)).setAlpha(Math.min(1, l.life * 4));
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) { r.img.setVisible(false); continue; }
      const t = 1 - r.life / 0.3;
      r.img.setScale(0.5 + t * 1.6).setAlpha(1 - t);
    }
    if (this.flash.visible) {
      const a = this.flash.alpha - dt * 5;
      if (a <= 0) this.flash.setVisible(false).setAlpha(0);
      else this.flash.setAlpha(a);
    }
  }
}
