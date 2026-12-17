import Phaser from 'phaser';
import { exposeDebug } from '../dev/Debug';
import { SCENE } from '../core/Config';
import { playMusic } from '../services/Music';
import { PX_H, PX_MAX_W, PX_SIDE, PX_W, enterPixelMode, pxEdges } from '../core/PixelMode';
import { CAREER, courtThreshold, nextNode, nodeStatus, totalStars, type CareerNode } from '../game/career';
import { HEROES, abilityById, type HeroDef } from '../game/content';
import type { SaveData, Services } from '../services/types';
import { PAL } from '../art/Palette';
import { CELL_H, FOOT_Y, animKey, buildDoll } from '../art/Doll';
import { ensureSprites } from '../art/Sprites';
import { ensureCourtTextures } from '../ui/px/PxCourt';
import { fitPxText, pxText, registerPxFonts, type PxColor } from '../ui/px/PxFont';
import { pxButton, type PxButton } from '../ui/px/PxUi';

const COURT_COLORS: Record<string, number> = { gym: PAL.orange, beach: PAL.teal, night: PAL.purple };
/** Registry key: open hero picker `{ nodeId, hero }`. */
const PICKER_KEY = 'hubPicker';
const CARD_W = 86;
const CARD_H = 92;

/** Small pixel stars: gold when earned. */
const drawStars = (g: Phaser.GameObjects.Graphics, cx: number, y: number, n: number): void => {
  for (let i = 0; i < 3; i += 1) {
    const x = cx + (i - 1) * 9;
    g.fillStyle(PAL.ink, 1).fillRect(x - 3, y - 3, 7, 7);
    g.fillStyle(i < n ? PAL.gold : PAL.line, 1).fillRect(x - 2, y - 1, 5, 3).fillRect(x - 1, y - 2, 3, 5);
  }
};

/** Pixel career map (SCREEN_SPEC §5): 10 matches 5x2 with the opponent on each card, hero picker before a match. */
export class HubScene extends Phaser.Scene {
  private services!: Services;
  private save!: SaveData;
  private toastBg?: Phaser.GameObjects.Rectangle;
  private toastText?: Phaser.GameObjects.BitmapText;
  private toastTimer?: Phaser.Time.TimerEvent;
  picker: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super(SCENE.HUB);
  }

  create(): void {
    enterPixelMode(this);
    playMusic('title');
    registerPxFonts(this);
    ensureSprites(this);
    ensureCourtTextures(this);
    this.services = this.registry.get('services') as Services;
    this.save = this.registry.get('save') as SaveData;
    this.picker = [];
    exposeDebug({ game: this.game, scene: this, services: this.services, save: this.save });
    const t = (key: string): string => this.services.i18n.t(key);

    this.add.image(-PX_SIDE, 0, 'px-gym').setOrigin(0);
    this.add.rectangle(-PX_SIDE, 0, PX_MAX_W, PX_H, PAL.ink, 0.7).setOrigin(0);
    const edge = pxEdges(this);
    const back = pxButton(this, edge.left + 34, 16, 56, 22, t('common.back'), () => this.scene.start(SCENE.TITLE));
    this.widen(back, 62);
    pxText(this, PX_W / 2, 16, t('hub.title'), { color: 'gold', scale: 2 });
    const stars = t('hub.stars').replace('{n}', String(totalStars(this.save))).replace('{m}', String(CAREER.length * 3));
    pxText(this, edge.right - 8, 16, stars, { originX: 1 });

    const current = nextNode(this.save);
    CAREER.forEach((node, index) => {
      const x = PX_W / 2 + ((index % 5) - 2) * (CARD_W + 6);
      const y = 84 + Math.floor(index / 5) * (CARD_H + 8);
      this.drawCard(node, x, y, node.id === current.id);
    });
    const training = pxButton(this, PX_W / 2, PX_H - 18, 130, 24, t('title.training'), () => {
      this.registry.remove('trainingConfig');
      this.scene.start(SCENE.TRAINING);
    });
    this.widen(training, 136);

    const pending = this.registry.get(PICKER_KEY) as { nodeId: string; hero: string } | undefined;
    if (pending) this.openPicker(pending.nodeId, pending.hero);
    this.input.keyboard?.on('keydown-ESC', this.onEsc, this);
    this.events.once('shutdown', () => {
      this.input.keyboard?.off('keydown-ESC', this.onEsc, this);
      this.toastTimer?.remove();
    });
  }

  /** Grows a small button's hit zone to >= 34 px tall (44 CSS px on phones). */
  private widen(button: PxButton, w: number): void {
    button.hit.setSize(w, 34);
    (button.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, w, 34);
  }

  private onEsc(): void {
    if (this.picker.length) this.closePicker();
    else this.scene.start(SCENE.TITLE);
  }

  private drawCard(node: CareerNode, x: number, y: number, current: boolean): void {
    const t = (key: string): string => this.services.i18n.t(key);
    const status = nodeStatus(this.save, node);
    const locked = status === 'locked-prev' || status === 'locked-stars';
    const x0 = x - CARD_W / 2;
    const y0 = y - CARD_H / 2;
    const g = this.add.graphics();
    const border = node.boss ? PAL.red : current ? PAL.gold : PAL.line;
    g.fillStyle(PAL.ink, 1).fillRect(x0 - 1, y0 - 1, CARD_W + 2, CARD_H + 2);
    g.fillStyle(border, 1).fillRect(x0, y0, CARD_W, CARD_H);
    g.fillStyle(locked ? PAL.ink : PAL.night, 1).fillRect(x0 + 2, y0 + 2, CARD_W - 4, CARD_H - 4);
    g.fillStyle(COURT_COLORS[node.court] ?? PAL.line, locked ? 0.5 : 1).fillRect(x0 + 2, y0 + 2, CARD_W - 4, 3);
    g.setData('node', node.id);
    pxText(this, x0 + 5, y0 + 11, t('hub.match').replace('{n}', String(node.order)), { color: 'muted', originX: 0 });
    if (node.boss) pxText(this, x0 + CARD_W - 5, y0 + 11, t('hub.boss'), { color: 'red', originX: 1 });
    // Opponent doll on the card (idle loop; dim when locked).
    const key = buildDoll(this, node.opponent, node.boss ? 'boss' : 'right');
    const doll = this.add.sprite(x, y + 16, key, 0).setOrigin(0.5, FOOT_Y / CELL_H).setFlipX(true);
    if (locked) doll.setAlpha(0.35);
    else doll.play(animKey(key, 'idle'));
    const name = pxText(this, x, y + 24, t(`hero.${node.opponent}.name`), { color: locked ? 'muted' : 'cream' });
    fitPxText(name, CARD_W - 6, 1);
    drawStars(g, x, y + 35, this.save.progress.stars[node.id] ?? 0);

    let line = '';
    let color: PxColor = 'cream';
    if (status === 'locked-prev') { line = t('hub.lockedPrev').replace('{n}', String(node.order - 1)); color = 'muted'; }
    else if (status === 'locked-stars') { line = t('hub.needsStars').replace('{n}', String(courtThreshold(node.court))); color = 'muted'; }
    else if (node.boss && node.unlocks) {
      const owned = this.save.unlocks.heroes.includes(node.unlocks);
      line = owned ? t('hub.unlocked') : t('hub.defeatToUnlock').replace('{hero}', t(`hero.${node.unlocks}.name`));
      color = owned ? 'sky' : 'red';
    } else if (current) { line = t('hub.youAreHere'); color = 'gold'; }
    else line = status === 'cleared' ? t('hub.cleared') : t('hub.play');
    const lineText = pxText(this, x, y0 + CARD_H - 5, line, { color });
    fitPxText(lineText, CARD_W - 4, 1);
    if (lineText.width > CARD_W - 4) lineText.setScale((CARD_W - 4) / lineText.width, 1);

    const hit = this.add.zone(x, y, CARD_W, CARD_H).setInteractive({ useHandCursor: !locked });
    hit.on('pointerup', () => {
      if (this.picker.length) return;
      if (locked) this.showToast(line);
      else this.openPicker(node.id);
    });
  }

  private openPicker(nodeId: string, hero?: string): void {
    const node = CAREER.find((item) => item.id === nodeId);
    if (!node) return;
    const t = (key: string): string => this.services.i18n.t(key);
    const depth = 100;
    const add = <T extends Phaser.GameObjects.GameObject>(obj: T): T => { this.picker.push(obj); return obj; };
    add(this.add.rectangle(-PX_SIDE, 0, PX_MAX_W, PX_H, PAL.ink, 0.8).setOrigin(0).setDepth(depth).setInteractive());
    const pw = 460;
    const ph = 258;
    const x0 = (PX_W - pw) / 2;
    const y0 = (PX_H - ph) / 2;
    const g = add(this.add.graphics().setDepth(depth));
    g.fillStyle(PAL.ink, 1).fillRect(x0 - 1, y0 - 1, pw + 2, ph + 2);
    g.fillStyle(PAL.night, 1).fillRect(x0, y0, pw, ph);
    g.fillStyle(PAL.gold, 1).fillRect(x0, y0, pw, 2);
    add(pxText(this, PX_W / 2, y0 + 14, t('select.title'), { color: 'gold', scale: 2, depth: depth + 1 }));
    const sub = node.boss ? t(`boss.${node.opponent}.before`) : t('select.vs').replace('{hero}', t(`hero.${node.opponent}.name`));
    const subText = add(pxText(this, PX_W / 2, y0 + 30, sub, { color: node.boss ? 'red' : 'cream', depth: depth + 1 }));
    fitPxText(subText, pw - 12, 1);

    const preferred = hero ?? this.save.economy.equipped.hero;
    let selected = this.save.unlocks.heroes.includes(preferred) ? preferred : 'kira';
    this.registry.set(PICKER_KEY, { nodeId, hero: selected });
    const frames: Array<{ id: string; g: Phaser.GameObjects.Graphics; x: number; y: number }> = [];
    const cw = 108;
    const ch = 80;
    const paint = (f: { id: string; g: Phaser.GameObjects.Graphics; x: number; y: number }): void => {
      f.g.clear();
      f.g.fillStyle(f.id === selected ? PAL.gold : PAL.line, 1).fillRect(f.x - cw / 2, f.y - ch / 2, cw, ch);
      f.g.fillStyle(PAL.wallDark, 1).fillRect(f.x - cw / 2 + 2, f.y - ch / 2 + 2, cw - 4, ch - 4);
    };
    HEROES.forEach((def, i) => {
      const x = PX_W / 2 + ((i % 4) - 1.5) * (cw + 4);
      const y = y0 + 84 + Math.floor(i / 4) * (ch + 4);
      const frame = this.heroCard(def, x, y, cw, ch, depth, add, () => {
        selected = def.id;
        this.registry.set(PICKER_KEY, { nodeId, hero: selected });
        frames.forEach(paint);
      });
      if (frame) { const f = { id: def.id, g: frame, x, y }; frames.push(f); paint(f); }
    });
    const by = y0 + ph - 20;
    const back = pxButton(this, PX_W / 2 - 70, by, 120, 32, t('common.back'), () => this.closePicker(), { depth: depth + 2 });
    const start = pxButton(this, PX_W / 2 + 70, by, 120, 32, t('select.start'), () => this.startMatch(node, selected), { primary: true, depth: depth + 2 });
    for (const b of [back, start]) add(b.bg), add(b.label), add(b.hit);
  }

  private heroCard(
    hero: HeroDef, x: number, y: number, w: number, h: number, depth: number,
    add: <T extends Phaser.GameObjects.GameObject>(obj: T) => T, onPick: () => void,
  ): Phaser.GameObjects.Graphics | null {
    const t = (key: string): string => this.services.i18n.t(key);
    const owned = this.save.unlocks.heroes.includes(hero.id);
    const g = add(this.add.graphics().setDepth(depth + 1));
    if (!owned) {
      g.fillStyle(PAL.line, 1).fillRect(x - w / 2, y - h / 2, w, h);
      g.fillStyle(PAL.ink, 1).fillRect(x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4);
    }
    const key = buildDoll(this, hero.id, 'left');
    const doll = add(this.add.sprite(x - 28, y + 22, key, 0).setOrigin(0.5, FOOT_Y / CELL_H).setDepth(depth + 2));
    if (owned) doll.play(animKey(key, 'idle'));
    else doll.setAlpha(0.3);
    const name = add(pxText(this, x + 18, y - 22, t(hero.nameKey), { color: owned ? 'cream' : 'muted', scale: 2, depth: depth + 2 }));
    fitPxText(name, 56, 2);
    const ability = abilityById(hero.abilityId);
    const lines = owned ? [t(hero.roleKey), ability ? t(ability.nameKey) : '']
      : [hero.unlock.type === 'boss'
        ? t('select.beatBoss').replace('{n}', String(Number((hero.unlock.match ?? 'c0').slice(1))))
        : t('select.needStars').replace('{n}', String(hero.unlock.stars ?? 0))];
    // Too-long labels break at the space nearest the middle instead of being squeezed.
    const wrap = (text: string): string => {
      if (text.length * 6 <= 60) return text;
      const mid = text.length / 2;
      const spaces = [...text].map((c, i) => (c === ' ' ? i : -1)).filter((i) => i > 0);
      if (!spaces.length) return text;
      const at = spaces.reduce((best, i) => (Math.abs(i - mid) < Math.abs(best - mid) ? i : best));
      return `${text.slice(0, at)}\n${text.slice(at + 1)}`;
    };
    let ly = y - 4;
    lines.forEach((text, i) => {
      const wrapped = wrap(text);
      const rows = wrapped.split('\n').length;
      const line = add(pxText(this, x + 18, ly + rows * 5, wrapped, { color: owned ? (i === 0 ? 'sky' : 'gold') : 'muted', depth: depth + 2 }));
      fitPxText(line, 62, 1);
      ly += rows * 10 + 2;
    });
    const hit = add(this.add.zone(x, y, w, h).setDepth(depth + 3).setInteractive({ useHandCursor: owned }));
    hit.on('pointerup', () => { if (owned) onPick(); else this.showToast(lines[0]); });
    return owned ? g : null;
  }

  private closePicker(): void {
    this.picker.forEach((obj) => obj.destroy());
    this.picker = [];
    this.registry.remove(PICKER_KEY);
  }

  private startMatch(node: CareerNode, hero: string): void {
    const next: SaveData = { ...this.save, economy: { ...this.save.economy, equipped: { ...this.save.economy.equipped, hero } } };
    this.services.save.save(next);
    this.registry.set('save', next);
    this.registry.remove(PICKER_KEY);
    this.registry.set('matchConfig', { mode: 'career', nodeId: node.id });
    this.scene.start(SCENE.MATCH);
  }

  private showToast(message: string): void {
    this.toastBg?.destroy();
    this.toastText?.destroy();
    this.toastTimer?.remove();
    const text = pxText(this, PX_W / 2, PX_H - 44, message, { depth: 201 });
    fitPxText(text, PX_W - 20, 1);
    this.toastText = text;
    this.toastBg = this.add.rectangle(PX_W / 2, PX_H - 44, Math.min(PX_W - 8, text.width + 16), 15, PAL.ink, 0.95)
      .setStrokeStyle(1, PAL.gold, 1).setDepth(200);
    this.toastTimer = this.time.delayedCall(1500, () => { this.toastBg?.destroy(); this.toastText?.destroy(); });
  }
}
