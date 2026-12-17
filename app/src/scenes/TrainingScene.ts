import Phaser from 'phaser';
import { exposeDebug, qaParam } from '../dev/Debug';
import { SCENE } from '../core/Config';
import { playMusic } from '../services/Music';
import { PX_W, enterPixelMode, pxEdges } from '../core/PixelMode';
import { TeamSim } from '../game/TeamSim';
import { partnerProfile } from '../game/career';
import { DRILLS, DrillRunner, applyTrainingResult, drillById, type DrillDef } from '../game/training';
import { runTrainingChecks } from '../game/trainingChecks';
import { sanitizeBindings } from '../services/bindings';
import type { SaveData, Services } from '../services/types';
import { setSfxVolume } from '../services/Sfx';
import { PAL } from '../art/Palette';
import { ensureSprites } from '../art/Sprites';
import { drawPxCourt } from '../ui/px/PxCourt';
import { fitPxText, pxText, registerPxFonts, setPxText } from '../ui/px/PxFont';
import { PxFx } from '../ui/px/PxFx';
import { PxTeamView } from '../ui/px/PxTeamView';
import { PxTouch } from '../ui/px/PxTouch';
import { pxButton, pxModal, type PxModal } from '../ui/px/PxUi';
import { Feedback } from './match/Feedback';

interface Keys {
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  jump: Phaser.Input.Keyboard.Key;
  hit: Phaser.Input.Keyboard.Key;
  hitAlt: Phaser.Input.Keyboard.Key;
  block: Phaser.Input.Keyboard.Key;
}

const STEP = 1 / 60;

/** Small pixel stars row (gold = earned). */
const drawStars = (g: Phaser.GameObjects.Graphics, cx: number, y: number, n: number, size = 1): void => {
  for (let i = 0; i < 3; i += 1) {
    const x = cx + (i - 1) * 10 * size;
    g.fillStyle(PAL.ink, 1).fillRect(x - 4 * size, y - 4 * size, 9 * size, 9 * size);
    g.fillStyle(i < n ? PAL.gold : PAL.line, 1).fillRect(x - 3 * size, y - 1 * size, 7 * size, 3 * size).fillRect(x - 1 * size, y - 3 * size, 3 * size, 7 * size);
  }
};

/** Pixel training (TZ §5.5) on the match's timing core: serve, spike, receive drills. */
export class TrainingScene extends Phaser.Scene {
  private services!: Services;
  private save!: SaveData;
  private sim!: TeamSim;
  runner?: DrillRunner;
  private view?: PxTeamView;
  private fx?: PxFx;
  private feedback?: Feedback;
  private touch?: PxTouch;
  private keys!: Keys;
  private accumulator = 0;
  private progress?: Phaser.GameObjects.BitmapText;
  private result?: Phaser.GameObjects.BitmapText;
  private resultT = 0;
  modal?: PxModal;
  private paused = false;
  private lastShot = -1;
  private jumpPressed = false;
  private hitPressed = false;

  constructor() {
    super(SCENE.TRAINING);
  }

  create(): void {
    enterPixelMode(this);
    playMusic('title');
    registerPxFonts(this);
    ensureSprites(this);
    this.services = this.registry.get('services') as Services;
    this.save = this.registry.get('save') as SaveData;
    setSfxVolume(this.save.settings.sfx);
    this.runner = undefined; this.view = undefined; this.touch = undefined; this.modal = undefined;
    this.paused = false; this.lastShot = -1; this.accumulator = 0; this.jumpPressed = false; this.hitPressed = false;
    this.sim = new TeamSim();
    this.expose();
    drawPxCourt(this);
    const config = this.registry.get('trainingConfig') as { drill?: string } | undefined;
    const def = drillById(config?.drill) ?? drillById(qaParam('drill'));
    if (!def) { this.showPicker(); return; }
    this.startDrill(def);
  }

  private expose(): void {
    exposeDebug({ game: this.game, scene: this, services: this.services, save: this.save, sim: this.sim, selfTest: () => runTrainingChecks() });
  }

  update(_time: number, delta: number): void {
    const real = Math.min(delta / 1000, 0.1);
    if (!this.runner || !this.fx || !this.view) return;
    if (!this.paused && !this.modal && this.game.input.enabled) {
      this.accumulator += real * this.fx.timeScale();
      const k = this.keys;
      const touch = this.touch;
      const joy = touch?.joy.x ?? 0;
      this.jumpPressed ||= Phaser.Input.Keyboard.JustDown(k.jump) || (touch?.jumpPressed ?? false);
      this.hitPressed ||= Phaser.Input.Keyboard.JustDown(k.hit) || Phaser.Input.Keyboard.JustDown(k.hitAlt) || (touch?.hitPressed ?? false);
      const input = { left: k.left.isDown || joy < -0.3, right: k.right.isDown || joy > 0.3, jump: false, hit: false, block: k.block.isDown || (touch?.blockHeld ?? false) };
      let steps = 0;
      while (this.accumulator >= STEP && steps < 5) {
        input.jump = steps === 0 && this.jumpPressed;
        input.hit = steps === 0 && this.hitPressed;
        this.sim.setInput(input);
        this.sim.step(STEP);
        for (const event of this.sim.state.events) this.feedback?.handle(event);
        this.runner.update(STEP);
        this.sim.state.events.length = 0;
        this.sim.abilities.events.length = 0;
        this.accumulator -= STEP;
        steps += 1;
      }
      if (steps > 0) {
        this.jumpPressed = false; this.hitPressed = false;
        if (touch) { touch.jumpPressed = false; touch.hitPressed = false; }
      }
      if (steps === 5) this.accumulator %= STEP;
    }
    this.fx.update(real);
    this.view.render(real * this.fx.timeScale());
    this.touch?.update();
    this.renderDrill(real);
    if (this.runner.done && !this.modal) this.finish();
  }

  private startDrill(def: DrillDef): void {
    const t = (key: string): string => this.services.i18n.t(key);
    this.registry.set('trainingConfig', { drill: def.id });
    this.sim = new TeamSim();
    this.sim.setHeroes(this.save.economy.equipped.hero, 'ren');
    this.sim.setAiProfile('left', partnerProfile());
    this.runner = new DrillRunner(def, this.sim);
    this.expose();
    const hero = this.save.economy.equipped.hero;
    this.view = new PxTeamView(this, this.sim, { left: hero, partner: hero === 'ren' ? 'aoi' : 'ren', right: 'ren', rightPartner: 'mika' }, 'right');
    this.fx = new PxFx(this);
    this.feedback = new Feedback(this, this.fx, t);

    const g = this.add.graphics().setDepth(40);
    g.fillStyle(PAL.ink, 0.8).fillRect(0, 0, PX_W, 44);
    g.fillStyle(PAL.gold, 1).fillRect(0, 44, PX_W, 1);
    pxText(this, PX_W / 2, 9, `${t('training.title')} · ${t(def.nameKey)}`, { color: 'gold', depth: 41 });
    this.progress = pxText(this, PX_W / 2, 22, '', { depth: 41 });
    const hint = pxText(this, PX_W / 2, 35, t(def.hintKey), { color: 'muted', depth: 41 });
    fitPxText(hint, PX_W - 140, 1);
    this.result = pxText(this, PX_W / 2, 66, '', { color: 'gold', scale: 2, depth: 60 }).setVisible(false);
    const exit = pxButton(this, pxEdges(this).left + 34, 22, 56, 26, t('training.exit'), () => this.exit(), { depth: 42 });
    exit.hit.setSize(62, 36);
    (exit.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, 62, 36);
    const retry = pxButton(this, pxEdges(this).right - 34, 22, 56, 26, t('training.retry'), () => this.scene.restart(), { depth: 42 });
    retry.hit.setSize(62, 36);
    (retry.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, 62, 36);

    const keyboard = this.input.keyboard!;
    keyboard.resetKeys();
    const b = sanitizeBindings(this.save.settings.bindings.p1);
    this.keys = {
      left: keyboard.addKey(b.left), right: keyboard.addKey(b.right), jump: keyboard.addKey(b.jump),
      hit: keyboard.addKey(b.hit), hitAlt: keyboard.addKey('SPACE'), block: keyboard.addKey(b.block),
    };
    const params = new URLSearchParams(location.search);
    if (this.sys.game.device.input.touch || params.has('touch')) {
      this.touch = new PxTouch(this, () => this.paused || !!this.modal, (a) => t(a === 'special' ? 'touch.special' : `settings.controls.${a}`));
      // Pass and SUPER are not part of the drills.
      for (const button of this.touch.buttons) {
        if (button.action !== 'pass' && button.action !== 'special') continue;
        button.g.setVisible(false); button.label.setVisible(false); button.zone.disableInteractive();
      }
    }
    this.game.events.on('layout-blocked', this.onBlur, this);
    this.input.keyboard?.on('keydown-ESC', this.onEsc, this);
    this.events.once('shutdown', () => {
      this.game.events.off('layout-blocked', this.onBlur, this);
      this.input.keyboard?.off('keydown-ESC', this.onEsc, this);
      this.services.platform.gameplayStop();
    });
    this.services.platform.gameplayStart();
  }

  private renderDrill(dt: number): void {
    const runner = this.runner;
    if (!runner || !this.progress) return;
    const t = (key: string): string => this.services.i18n.t(key);
    const shot = Math.min(runner.shot + 1, runner.def.shots);
    let text = `${t('training.shot').replace('{n}', String(shot)).replace('{m}', String(runner.def.shots))}   ${t('training.hits').replace('{n}', String(runner.hits))}`;
    if (runner.def.strongFor3) text += `   ${t('training.strong').replace('{n}', `${runner.strong}/${runner.def.strongFor3}`)}`;
    setPxText(this.progress, text);
    if (runner.shot !== this.lastShot) {
      if (this.lastShot >= 0 && runner.last && this.result) {
        const ok = runner.last.hit;
        setPxText(this.result, t(ok ? (runner.def.id === 'receive' ? 'training.returned' : 'training.inZone') : 'training.miss'));
        this.result.setFont(ok ? 'pxfont-gold' : 'pxfont-red').setVisible(true);
        this.resultT = 0.8;
      }
      this.lastShot = runner.shot;
    }
    if (this.resultT > 0) {
      this.resultT -= dt;
      if (this.resultT <= 0) this.result?.setVisible(false);
    }
  }

  private finish(): void {
    const runner = this.runner;
    if (!runner) return;
    const t = (key: string): string => this.services.i18n.t(key);
    const stars = runner.stars;
    const { save, coins, firstClear } = applyTrainingResult(this.save, runner.def, stars);
    this.save = save;
    this.registry.set('save', save);
    this.services.save.save(save);
    this.services.platform.gameplayStop();
    const lines: Array<{ text: string; color?: 'cream' | 'gold' | 'sky' | 'muted' }> = [
      { text: t('training.result').replace('{n}', String(runner.hits)).replace('{m}', String(runner.def.shots)) },
      { text: ' ' },
      { text: '  ' },
    ];
    if (runner.def.strongFor3) lines.push({ text: t('training.strong').replace('{n}', String(runner.strong)), color: 'gold' });
    if (coins > 0) lines.push({ text: t('result.coins').replace('{n}', String(coins)), color: 'gold' });
    if (firstClear) lines.push({ text: t('result.firstClear'), color: 'sky' });
    this.modal = pxModal(this, {
      title: t('training.done'), lines, row: true, width: 300,
      buttons: [
        { text: t('training.again'), primary: true, onClick: () => this.scene.restart() },
        { text: t('match.hub'), onClick: () => this.exit() },
      ],
    });
    const blank = this.modal.objects.find((o) => o instanceof Phaser.GameObjects.BitmapText && o.text === ' ') as Phaser.GameObjects.BitmapText | undefined;
    const g = this.add.graphics().setDepth(95);
    drawStars(g, PX_W / 2, (blank?.y ?? 120) + 6, stars, 2);
    this.modal.objects.push(g);
  }

  private exit(): void {
    this.registry.remove('trainingConfig');
    this.scene.start(SCENE.HUB);
  }

  private onEsc(): void {
    if (this.modal) return;
    this.exit();
  }

  /** Focus loss or rotate gate: pause with RESUME / EXIT. */
  private onBlur(): void {
    if (!this.runner || this.modal || this.runner.done) return;
    const t = (key: string): string => this.services.i18n.t(key);
    // Focus loss: the platform already pauses gameplay, so no gameplayStop here.
    this.paused = true;
    this.modal = pxModal(this, {
      title: t('pause.title'),
      buttons: [
        { text: t('pause.resume'), primary: true, onClick: () => { this.modal?.destroy(); this.modal = undefined; this.paused = false; this.services.platform.gameplayStart(); } },
        { text: t('training.exit'), onClick: () => this.exit() },
      ],
    });
  }

  private showPicker(): void {
    const t = (key: string): string => this.services.i18n.t(key);
    this.modal = pxModal(this, {
      title: t('training.pick'),
      width: 240,
      buttons: [
        ...DRILLS.map((drill) => ({
          text: t(drill.nameKey),
          onClick: () => { this.registry.set('trainingConfig', { drill: drill.id }); this.scene.restart(); },
        })),
        { text: t('common.back'), onClick: () => this.exit() },
      ],
    });
    // Best stars next to each drill button.
    const g = this.add.graphics().setDepth(95);
    DRILLS.forEach((drill, i) => {
      const button = this.modal!.buttons[i];
      drawStars(g, button.bg.x + button.w / 2 + 22, button.bg.y, this.save.training[drill.id] ?? 0);
    });
    this.modal.objects.push(g);
  }
}
