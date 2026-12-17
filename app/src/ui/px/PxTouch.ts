import Phaser from 'phaser';
import { PAL } from '../../art/Palette';
import { PX_H, PX_W } from '../../core/PixelMode';
import { pxText } from './PxFont';

export type PxTouchAction = 'jump' | 'hit' | 'pass' | 'block' | 'special';

export interface PxTouchButton {
  action: PxTouchAction;
  x: number;
  y: number;
  r: number;
  g: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.BitmapText;
  zone: Phaser.GameObjects.Zone;
}

const LAYOUT: Record<PxTouchAction, { x: number; y: number; r: number }> = {
  hit: { x: PX_W - 40, y: PX_H - 50, r: 25 },
  jump: { x: PX_W - 96, y: PX_H - 30, r: 21 },
  block: { x: PX_W - 92, y: PX_H - 84, r: 17 },
  special: { x: PX_W - 40, y: PX_H - 104, r: 17 },
  pass: { x: PX_W - 142, y: PX_H - 60, r: 17 },
};

/**
 * Pixel stick + JUMP / HIT / BLOCK for phones (SCREEN_SPEC §3.1). Presses are
 * edge-triggered and consumed by the fixed-step loop; block is held.
 */
export class PxTouch {
  joy = { x: 0, y: 0 };
  jumpPressed = false;
  hitPressed = false;
  passPressed = false;
  blockHeld = false;
  readonly origin = { x: 58, y: PX_H - 54 };
  readonly buttons: PxTouchButton[] = [];
  private base: Phaser.GameObjects.Graphics;
  private knob: Phaser.GameObjects.Graphics;
  private joyPointer = -1;
  private held: Record<PxTouchAction, number> = { jump: -1, hit: -1, pass: -1, block: -1, special: -1 };
  private specialReady = false;
  private static readonly R = 30;

  constructor(scene: Phaser.Scene, private blocked: () => boolean, labelFor: (a: PxTouchAction) => string, private onSpecial: () => void = () => undefined) {
    this.base = scene.add.graphics().setDepth(50).setPosition(this.origin.x, this.origin.y);
    this.base.fillStyle(PAL.ink, 0.45).fillCircle(0, 0, PxTouch.R);
    this.base.lineStyle(2, PAL.cream, 0.5).strokeCircle(0, 0, PxTouch.R);
    this.knob = scene.add.graphics().setDepth(51);
    this.knob.fillStyle(PAL.cream, 0.55).fillCircle(0, 0, 11);
    for (const action of ['hit', 'jump', 'pass', 'block', 'special'] as PxTouchAction[]) {
      const { x, y, r } = LAYOUT[action];
      const g = scene.add.graphics().setDepth(50).setPosition(x, y);
      const label = pxText(scene, x, y, labelFor(action), { color: action === 'hit' ? 'gold' : 'cream', depth: 51 });
      const zone = scene.add.zone(x, y, r * 2 + 6, r * 2 + 6).setDepth(52).setInteractive();
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => this.press(action, p));
      const button = { action, x, y, r, g, label, zone };
      this.buttons.push(button);
      this.paint(button, false);
    }
    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
    scene.events.once('shutdown', () => {
      scene.input.off('pointerdown', this.onDown, this);
      scene.input.off('pointermove', this.onMove, this);
      scene.input.off('pointerup', this.onUp, this);
      scene.input.off('pointerupoutside', this.onUp, this);
    });
    this.update();
  }

  clear(): void {
    this.held = { jump: -1, hit: -1, pass: -1, block: -1, special: -1 };
    this.jumpPressed = false;
    this.hitPressed = false;
    this.passPressed = false;
    this.blockHeld = false;
    this.joy.x = 0;
    this.joy.y = 0;
    this.joyPointer = -1;
    for (const b of this.buttons) this.paint(b, false);
  }

  setVisible(visible: boolean): void {
    this.base.setVisible(visible);
    this.knob.setVisible(visible);
    for (const b of this.buttons) { b.g.setVisible(visible); b.label.setVisible(visible); }
  }

  update(): void {
    this.knob.setPosition(Math.round(this.origin.x + this.joy.x * 18), Math.round(this.origin.y + this.joy.y * 18));
  }

  /** Lights SUPER up when the meter is full. */
  setSpecialReady(ready: boolean): void {
    if (ready === this.specialReady) return;
    this.specialReady = ready;
    const b = this.buttons.find((item) => item.action === 'special');
    if (b) this.paint(b, false);
  }

  private paint(b: PxTouchButton, down: boolean): void {
    const lit = down || (b.action === 'special' && this.specialReady);
    b.g.clear();
    b.g.fillStyle(lit ? PAL.gold : PAL.ink, lit ? 0.55 : 0.5).fillCircle(0, 0, b.r);
    b.g.lineStyle(2, b.action === 'hit' || lit ? PAL.gold : PAL.cream, lit ? 1 : 0.6).strokeCircle(0, 0, b.r);
  }

  private press(action: PxTouchAction, pointer: Phaser.Input.Pointer): void {
    if (this.blocked()) return;
    const b = this.buttons.find((item) => item.action === action);
    if (b) this.paint(b, true);
    this.held[action] = pointer.id;
    if (action === 'special') this.onSpecial();
    if (action === 'jump') this.jumpPressed = true;
    if (action === 'hit') this.hitPressed = true;
    if (action === 'pass') this.passPressed = true;
    if (action === 'block') this.blockHeld = true;
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.joyPointer !== -1 || this.blocked()) return;
    // Any touch on the left 45% of the screen grabs the stick.
    if (pointer.x < PX_W * 0.45 && pointer.y > 40) {
      this.joyPointer = pointer.id;
      this.updateJoy(pointer);
    }
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.joyPointer) this.updateJoy(pointer);
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    for (const b of this.buttons) {
      if (this.held[b.action] !== pointer.id) continue;
      this.held[b.action] = -1;
      if (b.action === 'block') this.blockHeld = false;
      this.paint(b, false);
    }
    if (pointer.id !== this.joyPointer) return;
    this.joyPointer = -1;
    this.joy.x = 0;
    this.joy.y = 0;
  }

  private updateJoy(pointer: Phaser.Input.Pointer): void {
    const dx = pointer.x - this.origin.x;
    const dy = pointer.y - this.origin.y;
    const length = Math.hypot(dx, dy);
    const max = PxTouch.R;
    const k = length > max ? max / length : 1;
    this.joy.x = (dx * k) / max;
    this.joy.y = (dy * k) / max;
  }
}
