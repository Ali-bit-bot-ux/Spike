import Phaser from 'phaser';
import { exposeDebug } from '../dev/Debug';
import { SCENE } from '../core/Config';
import { playMusic, renderTrack } from '../services/Music';
import { PX_W, enterPixelMode, pxEdges } from '../core/PixelMode';
import type { SaveData, Services } from '../services/types';
import { nextNode } from '../game/career';
import { TeamSim, AI_MEDIUM } from '../game/TeamSim';
import { PAL } from '../art/Palette';
import { ensureSprites } from '../art/Sprites';
import { drawPxCourt } from '../ui/px/PxCourt';
import { fitPxText, pxText, registerPxFonts, setPxText } from '../ui/px/PxFont';
import { PxTeamView } from '../ui/px/PxTeamView';
import { pxButton, type PxButton } from '../ui/px/PxUi';

const STEP = 1 / 60;

/**
 * Pixel title (AGENTS §5): a live AI rally on the court behind the logo, PLAY = one
 * click into the next career match; career, training, settings and EN/RU below.
 */
export class TitleScene extends Phaser.Scene {
  private services!: Services;
  private save!: SaveData;
  private sim = new TeamSim();
  private view!: PxTeamView;
  private acc = 0;
  private play!: PxButton;
  private secondary: Array<{ key: string; button: PxButton }> = [];
  private lang!: PxButton;
  private tagline!: Phaser.GameObjects.BitmapText;
  private logo!: Phaser.GameObjects.BitmapText;
  private clock = 0;

  constructor() {
    super(SCENE.TITLE);
  }

  create(): void {
    enterPixelMode(this);
    playMusic('title');
    registerPxFonts(this);
    ensureSprites(this);
    this.services = this.registry.get('services') as Services;
    this.save = this.registry.get('save') as SaveData;
    exposeDebug({ game: this.game, scene: this, services: this.services, save: this.save, renderMusic: renderTrack });

    drawPxCourt(this);
    // Attract mode: two AI teams play forever behind the menu.
    this.sim.setHumanSide(null);
    this.sim.setHeroes('kira', 'ren');
    this.sim.setAiProfile('left', { ...AI_MEDIUM, miss: 0.05 });
    this.sim.setAiProfile('right', { ...AI_MEDIUM, miss: 0.05 });
    this.sim.seed(Date.now() & 0xffff);
    this.sim.reset();
    this.view = new PxTeamView(this, this.sim, { left: 'kira', partner: 'aoi', right: 'ren', rightPartner: 'mika' }, 'right');
    this.view.setOverlayVisible(false);

    const g = this.add.graphics().setDepth(40);
    g.fillStyle(PAL.ink, 0.72).fillRect(0, 44, PX_W, 150);
    g.fillStyle(PAL.gold, 1).fillRect(0, 44, PX_W, 1).fillRect(0, 193, PX_W, 1);
    this.logo = pxText(this, PX_W / 2, 78, '', { color: 'gold', scale: 6, depth: 41 });
    this.tagline = pxText(this, PX_W / 2, 112, '', { depth: 41 });
    this.play = pxButton(this, PX_W / 2, 140, 132, 34, '', () => this.playCareer(), { primary: true, scale: 2, depth: 42 });
    const keys = ['title.career', 'title.training', 'title.settings'];
    keys.forEach((key, i) => {
      const onClick = key === 'title.settings'
        ? () => { this.registry.set('settingsReturn', SCENE.TITLE); this.scene.start(SCENE.SETTINGS); }
        : key === 'title.career'
          ? () => this.scene.start(SCENE.HUB)
          : () => { this.registry.remove('trainingConfig'); this.scene.start(SCENE.TRAINING); };
      this.secondary.push({ key, button: pxButton(this, PX_W / 2 + (i - 1) * 104, 176, 98, 26, '', onClick, { depth: 42 }) });
    });
    this.lang = pxButton(this, pxEdges(this).right - 30, 16, 50, 22, '', () => this.toggleLang(), { depth: 42 });
    this.lang.hit.setSize(56, 34);
    (this.lang.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, 56, 34);
    this.refreshTexts();

    this.input.keyboard?.once('keydown-ENTER', () => this.playCareer());
    this.events.once('shutdown', () => this.input.keyboard?.removeAllListeners('keydown-ENTER'));
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.1);
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 5) {
      this.sim.step(STEP);
      this.acc -= STEP;
      steps += 1;
    }
    if (steps === 5) this.acc %= STEP;
    this.sim.state.events.length = 0;
    this.sim.abilities.events.length = 0;
    // Endless demo: restart the set before it ends.
    if (this.sim.state.phase === 'match' || Math.max(this.sim.state.score.left, this.sim.state.score.right) >= 9) this.sim.reset();
    this.view.render(dt);
    this.clock += dt;
    this.logo.setY(78 + Math.round(Math.sin(this.clock * 2) * 1.5));
  }

  /** PLAY: one click into the next career match (AGENTS §5). */
  private playCareer(): void {
    this.registry.set('matchConfig', { mode: 'career', nodeId: nextNode(this.save).id });
    this.scene.start(SCENE.MATCH);
  }

  private refreshTexts(): void {
    const t = (key: string): string => this.services.i18n.t(key);
    setPxText(this.logo, t('title.logo'));
    setPxText(this.tagline, t('title.tagline'));
    fitPxText(this.tagline, PX_W - 20, 1);
    setPxText(this.play.label, t('title.play'));
    fitPxText(this.play.label, this.play.w - 8, 2);
    for (const item of this.secondary) {
      setPxText(item.button.label, t(item.key));
      fitPxText(item.button.label, item.button.w - 6, 1);
    }
    setPxText(this.lang.label, t('title.lang'));
  }

  private toggleLang(): void {
    const next = this.services.i18n.lang === 'en' ? 'ru' : 'en';
    this.services.i18n.setLang(next);
    this.save.settings.lang = next;
    this.services.save.save(this.save);
    this.refreshTexts();
  }
}

