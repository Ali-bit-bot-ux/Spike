import Phaser from 'phaser';
import { CELL_H, FOOT_Y, animKey, animLoops, buildDoll, type DollAnim, type Team } from '../../art/Doll';
import { PAL } from '../../art/Palette';
import { PX_K } from '../../core/PixelMode';
import { COURT, type Side } from '../../game/Sim';
import type { TeamPlayer, TeamSim } from '../../game/TeamSim';
import { PXC } from './PxCourt';

interface Slot {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  texture: string;
  anim: DollAnim | null;
  animT: number;
}

const TRAIL = 4;
const px = (v: number): number => Math.round(v * PX_K);

/** Pixel players, ball with spin + trail, shadows, landing marker, YOU arrow (R1.2/R1.4). */
export class PxTeamView {
  private slots: Record<Side, Slot[]> = { left: [], right: [] };
  private ball: Phaser.GameObjects.Sprite;
  private ballShadow: Phaser.GameObjects.Image;
  private mark: Phaser.GameObjects.Image;
  private attackMark: Phaser.GameObjects.Image;
  private arrow: Phaser.GameObjects.Image;
  private trail: Phaser.GameObjects.Image[] = [];
  private history: Array<{ x: number; y: number }> = [];
  private spin = 0;
  private clock = 0;
  private overlay = true;

  constructor(private scene: Phaser.Scene, private sim: TeamSim, heroes: { left: string; right: string; partner: string; rightPartner: string }, rightTeam: Team) {
    const make = (side: Side, slot: 0 | 1, hero: string, team: Team): Slot => {
      const texture = buildDoll(scene, hero, team);
      const shadow = scene.add.image(0, PXC.FLOOR, 'px-shadow').setDepth(8);
      const sprite = scene.add.sprite(0, 0, texture, 0).setOrigin(0.5, FOOT_Y / CELL_H).setDepth(10 + slot).setFlipX(side === 'right');
      return { sprite, shadow, texture, anim: null, animT: 0 };
    };
    const humanSlot = sim.humanSlot;
    for (const slot of [0, 1] as const) {
      this.slots.left.push(make('left', slot, slot === humanSlot ? heroes.left : heroes.partner, 'left'));
      this.slots.right.push(make('right', slot, slot === 0 ? heroes.right : heroes.rightPartner, rightTeam));
    }
    for (let i = 0; i < TRAIL; i += 1) this.trail.push(scene.add.image(0, 0, 'px-ball', 0).setDepth(19).setAlpha(0.12 + i * 0.08).setVisible(false));
    this.ballShadow = scene.add.image(0, PXC.FLOOR, 'px-shadow').setDepth(7).setScale(0.6, 1);
    this.mark = scene.add.image(0, PXC.FLOOR, 'px-mark').setDepth(7).setVisible(false);
    this.attackMark = scene.add.image(0, PXC.FLOOR, 'px-mark').setDepth(7).setTint(PAL.gold).setVisible(false);
    this.ball = scene.add.sprite(0, 0, 'px-ball', 0).setDepth(20);
    this.arrow = scene.add.image(0, 0, 'px-arrow').setDepth(25);
  }

  /** Title attract mode: no landing/attack marks and no YOU arrow. */
  setOverlayVisible(visible: boolean): void {
    this.overlay = visible;
    if (!visible) { this.mark.setVisible(false); this.attackMark.setVisible(false); this.arrow.setVisible(false); }
  }

  /** Ball position in art px (for effects). */
  ballPx(): { x: number; y: number } {
    return { x: this.ball.x, y: this.ball.y };
  }

  playerPx(side: Side, slot: 0 | 1): { x: number; y: number } {
    const p = this.sim.state.teams[side][slot];
    return { x: px(p.x), y: px(p.y) };
  }

  render(dt: number): void {
    const s = this.sim.state;
    this.clock += dt;
    for (const side of ['left', 'right'] as Side[]) {
      for (const slot of [0, 1] as const) this.place(this.slots[side][slot], s.teams[side][slot], side);
    }
    const b = s.ball;
    const visible = s.phase === 'serve' || s.phase === 'rally';
    const bx = px(b.x);
    const by = px(b.y);
    this.ball.setVisible(visible).setPosition(bx, by);
    this.spin += (b.active ? Math.abs(b.vx) + Math.abs(b.vy) * 0.3 : 0) * dt * 0.012;
    this.ball.setFrame(Math.floor(this.spin) % 4);
    const height = Math.max(0, COURT.FLOOR - b.y);
    this.ballShadow.setVisible(visible).setPosition(bx, PXC.FLOOR).setAlpha(Math.max(0.25, 1 - height / 500));
    // Trail: past positions, shown only for fast balls.
    this.history.unshift({ x: bx, y: by });
    if (this.history.length > TRAIL * 2 + 1) this.history.length = TRAIL * 2 + 1;
    const fast = b.active && Math.hypot(b.vx, b.vy) > 650;
    this.trail.forEach((img, i) => {
      const h = this.history[(TRAIL - i) * 2];
      img.setVisible(fast && !!h && visible);
      if (h) img.setPosition(h.x, h.y).setFrame(this.ball.frame.name);
    });
    if (this.overlay) this.renderMarks();
  }

  private renderMarks(): void {
    const s = this.sim.state;
    const b = s.ball;
    const human = s.teams.left[this.sim.humanSlot];
    const rally = s.phase === 'rally' && b.active;
    const descending = b.vy > -150;
    const landing = rally ? this.sim.predictLandingX(b) : 0;
    const ours = landing < COURT.NET_X;
    // Landing marker: always on during a rally (readability rule), blinks faster near touchdown.
    const t = rally ? Math.max(0.05, (COURT.FLOOR - b.y) / Math.max(200, b.vy + 400)) : 1;
    const blink = Math.sin(this.clock * (8 + 16 / t)) > -0.3;
    this.mark.setVisible(rally && (descending || ours) && blink)
      .setPosition(Phaser.Math.Clamp(px(landing), 4, 476), PXC.FLOOR + 1)
      .setTint(ours ? PAL.gold : PAL.red);
    // Attack marker: where to jump while the partner's set is up.
    const partner = s.teams.left[this.sim.humanSlot === 0 ? 1 : 0];
    const setUp = rally && s.lastHitter?.side === 'left' && s.lastHitter.slot !== this.sim.humanSlot
      && (partner.action === 'set' || partner.action === 'receive') && b.x < COURT.NET_X;
    this.attackMark.setVisible(setUp).setPosition(px(COURT.NET_X - 100), PXC.FLOOR + 1);
    if (setUp) this.attackMark.setScale(1 + 0.25 * Math.abs(Math.sin(this.clock * 6)), 1);
    const bob = Math.round(Math.abs(Math.sin(this.clock * 4)) * 2);
    this.arrow.setPosition(px(human.x), px(human.y) - 50 - bob).setVisible(s.phase !== 'match');
  }

  private poseFor(p: TeamPlayer, side: Side): DollAnim {
    const s = this.sim.state;
    if (s.phase === 'match') return s.matchWinner === side ? 'win' : 'lose';
    if (s.phase === 'point' && s.pointWinner) return s.pointWinner === side ? 'win' : 'lose';
    if (p.blocking && !p.onGround) return 'block';
    if (p.animT > 0) {
      if (p.anim === 'spike') return 'spike';
      if (p.action === 'serve') return 'serve';
      if (p.action === 'receive') return 'receive';
      if (p.action === 'set' || p.action === 'block') return 'block';
      if (p.action === 'shot') return p.onGround ? 'receive' : 'spike';
    }
    if (s.phase === 'serve' && p.action === 'serve') return 'serve';
    if (!p.onGround) return 'jump';
    return Math.abs(p.vx) > 40 ? 'run' : 'idle';
  }

  private place(slot: Slot, p: TeamPlayer, side: Side): void {
    const anim = this.poseFor(p, side);
    const restart = p.animT > slot.animT + 0.01;
    slot.animT = p.animT;
    if (anim !== slot.anim || (restart && !animLoops(anim))) {
      slot.anim = anim;
      if (anim === 'serve' && this.sim.state.phase === 'serve') {
        slot.sprite.anims.stop();
        slot.sprite.setFrame(this.serveFrame(slot));
      } else {
        slot.sprite.play(animKey(slot.texture, anim));
      }
    }
    slot.sprite.setPosition(px(p.x), px(p.y));
    const lift = Math.max(0, COURT.FLOOR - p.y);
    slot.shadow.setPosition(px(p.x), PXC.FLOOR).setScale(Math.max(0.5, 1 - lift / 320), 1);
  }

  /** First serve frame (toss pose) while the human waits to hit. */
  private serveFrame(slot: Slot): number {
    const anim = this.scene.anims.get(animKey(slot.texture, 'serve'));
    return Number(anim?.frames[0]?.frame.name ?? 0);
  }
}
