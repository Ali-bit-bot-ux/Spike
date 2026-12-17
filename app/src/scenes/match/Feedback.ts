import Phaser from 'phaser';
import { PAL } from '../../art/Palette';
import { PX_K } from '../../core/PixelMode';
import type { Quality, SimEvent } from '../../game/Sim';
import { playSfx } from '../../services/Sfx';
import type { PxColor } from '../../ui/px/PxFont';
import type { PxFx } from '../../ui/px/PxFx';
import { PXC } from '../../ui/px/PxCourt';

const COLOR: Record<Quality, PxColor> = { PERFECT: 'gold', GOOD: 'green', EARLY: 'orange', LATE: 'orange', OK: 'cream' };

/**
 * Turns sim events into feel (R1.5): every touch gets a sound, particles and, for the
 * human, a timing label; PERFECT spikes get hitstop, slow motion, shake and a flash.
 */
export class Feedback {
  /** A graded spike already played its sound; skip the plain spike event that follows. */
  private graded = false;

  constructor(private scene: Phaser.Scene, private fx: PxFx, private t: (key: string) => string) {}

  handle(event: SimEvent): void {
    const x = event.x !== undefined ? event.x * PX_K : 240;
    const y = event.y !== undefined ? event.y * PX_K : 120;
    const cam = this.scene.cameras.main;
    switch (event.type) {
      case 'timing':
        this.timing(event, x, y);
        break;
      case 'spike':
        if (this.graded) this.graded = false;
        else {
          playSfx('spike');
          this.fx.burst(x, y, 8, PAL.cream, 70, { spark: true });
          cam.shake(70, 0.006);
        }
        break;
      case 'hit':
        break;
      case 'set':
        playSfx('set');
        this.fx.burst(x, y, 4, PAL.cream, 30);
        break;
      case 'block':
        playSfx('block');
        this.fx.burst(x, y, 10, PAL.sky, 80, { spark: true });
        this.fx.label(x, y - 18, 'BLOCK!', 'sky');
        cam.shake(90, 0.008);
        break;
      case 'net':
        playSfx('net');
        this.fx.burst(x, y, 6, PAL.cream, 40);
        break;
      case 'shank':
        playSfx('whiff');
        this.fx.burst(x, y, 6, PAL.cream, 50);
        this.fx.label(x, y - 18, this.t('timing.shank'), event.side === 'left' ? 'red' : 'sky');
        break;
      case 'whiff':
        playSfx('whiff');
        this.fx.label(x, y - 14, this.t('timing.miss'), 'muted');
        break;
      case 'jump':
        if (event.side === 'left') playSfx('jump');
        break;
      case 'serve':
        playSfx('serve');
        break;
      case 'point':
        if (event.side === 'left') {
          playSfx('point');
          cam.flash(90, 255, 255, 255, false);
        } else {
          playSfx('lose');
        }
        this.fx.dust(x, PXC.FLOOR, 10);
        this.fx.burst(x, PXC.FLOOR - 2, 8, PAL.wood, 60, { up: 40 });
        break;
      case 'match':
        cam.flash(160, 246, 196, 69, false);
        break;
      default:
        break;
    }
  }

  private timing(event: SimEvent, x: number, y: number): void {
    const q = event.quality ?? 'OK';
    const human = event.side === 'left';
    const kind = event.kind ?? 'spike';
    const cam = this.scene.cameras.main;
    if (kind === 'spike') {
      this.graded = true;
      if (q === 'PERFECT') {
        playSfx('perfect');
        this.fx.impact(75, 0.5, 300);
        this.fx.whiteFlash(0.55);
        this.fx.ring(x, y, PAL.gold);
        this.fx.burst(x, y, 22, PAL.gold, 140, { spark: true, gravity: 120, life: 0.6 });
        this.fx.burst(x, y, 10, PAL.white, 90, { spark: true });
        cam.shake(220, 0.018);
        this.fx.label(x, y - 24, human ? this.t('timing.super') : this.t('timing.perfect'), 'gold', true);
      } else {
        playSfx(q === 'GOOD' ? 'spike' : 'hit');
        this.fx.burst(x, y, q === 'GOOD' ? 10 : 5, PAL.cream, q === 'GOOD' ? 80 : 40, { spark: true });
        if (q === 'GOOD') { this.fx.impact(35); cam.shake(90, 0.007); }
        if (human) this.fx.label(x, y - 18, this.t(`timing.${q.toLowerCase()}`), COLOR[q]);
      }
      return;
    }
    if (kind === 'float') {
      playSfx('serve');
      this.fx.label(x, y - 20, this.t('timing.float'), human ? 'sky' : 'red');
      return;
    }
    if (kind === 'tip') {
      playSfx('set');
      this.fx.burst(x, y, 6, PAL.sky, 30);
      this.fx.label(x, y - 20, this.t('timing.tip'), human ? 'sky' : 'red');
      return;
    }
    if (kind === 'pass') {
      playSfx('set');
      this.fx.burst(x, y, 6, PAL.sky, 40);
      if (human) this.fx.label(x, y - 20, this.t('timing.pass'), 'sky');
      return;
    }
    if (kind === 'receive') {
      playSfx('receive');
      this.fx.burst(x, y, q === 'PERFECT' ? 12 : 6, q === 'PERFECT' ? PAL.gold : PAL.cream, 50);
      if (q === 'PERFECT') { this.fx.ring(x, y, PAL.green); this.fx.impact(40); }
      if (human && q !== 'OK') this.fx.label(x, y - 22, this.t(`timing.${q.toLowerCase()}`), COLOR[q]);
      return;
    }
    // Serve.
    playSfx(q === 'PERFECT' ? 'spike' : 'serve');
    this.fx.burst(x, y, q === 'PERFECT' ? 14 : 5, q === 'PERFECT' ? PAL.gold : PAL.cream, 70, { spark: q === 'PERFECT' });
    if (q === 'PERFECT') { this.fx.impact(50); cam.shake(120, 0.008); }
    if (human) this.fx.label(x, y - 20, this.t(`timing.${q.toLowerCase()}`), COLOR[q]);
  }
}
