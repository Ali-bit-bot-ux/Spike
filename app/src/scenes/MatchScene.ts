import Phaser from 'phaser';
import { exposeDebug, qaParam } from '../dev/Debug';
import { SCENE } from '../core/Config';
import { playMusic } from '../services/Music';
import { PX_W, enterPixelMode, pxEdges } from '../core/PixelMode';
import { TeamSim } from '../game/TeamSim';
import { keyLabel, sanitizeBindings } from '../services/bindings';
import type { SaveData, Services } from '../services/types';
import { RewardedFlow } from '../services/RewardedFlow';
import { runAbilityChecks } from '../game/abilityChecks';
import { runCareerChecks, runCareerFlowCheck } from '../game/careerChecks';
import { CAREER, applyCareerResult, type CareerReport, type MatchOutcome, bossChargeMul, careerProfile, nextNode, nodeById, nodeStatus, partnerProfile, type CareerNode } from '../game/career';
import { MatchStats } from '../game/MatchStats';
import { ensureSprites } from '../art/Sprites';
import { drawPxCourt } from '../ui/px/PxCourt';
import { registerPxFonts } from '../ui/px/PxFont';
import { PxFx } from '../ui/px/PxFx';
import { PxHud } from '../ui/px/PxHud';
import { PxTeamView } from '../ui/px/PxTeamView';
import { PxTouch } from '../ui/px/PxTouch';
import { pxButton, pxModal, showPxButton, type PxButton, type PxModal } from '../ui/px/PxUi';
import { setSfxVolume } from '../services/Sfx';
import { Feedback } from './match/Feedback';
import { PxSpecial } from '../ui/px/PxSpecial';
import { PxBubble } from '../ui/px/PxBubble';
import { pxText, setPxText, wrapPx } from '../ui/px/PxFont';
import { PX_K } from '../core/PixelMode';
import { Tutorial } from './match/Tutorial';
import { humanBotInput, runBlockBot, runHumanBot } from '../game/humanBot';

interface KeySet {
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  jump: Phaser.Input.Keyboard.Key;
  hit: Phaser.Input.Keyboard.Key;
  pass: Phaser.Input.Keyboard.Key;
  block: Phaser.Input.Keyboard.Key;
  special: Phaser.Input.Keyboard.Key;
}

const STEP = 1 / 60;

/** Pixel match (pivot R1): 480x270, timing spike/receive, juice, tutorial. */
export class MatchScene extends Phaser.Scene {
  private services!: Services;
  private save!: SaveData;
  sim = new TeamSim();
  private keys!: KeySet;
  private hitAlt!: Phaser.Input.Keyboard.Key;
  private restartKey!: Phaser.Input.Keyboard.Key;
  private accumulator = 0;

  private team!: PxTeamView;
  private hud!: PxHud;
  private fx!: PxFx;
  private feedback!: Feedback;
  private tutorial!: Tutorial;
  private skipButton?: PxButton;
  touch?: PxTouch;
  special!: PxSpecial;
  private bubble!: PxBubble;
  private floatLeft?: Phaser.GameObjects.BitmapText;
  private floatRight?: Phaser.GameObjects.BitmapText;
  private refillAvailable = false;
  private adBusy = false;
  private keyJump = false;
  private keyHit = false;
  private keyPass = false;
  private frameInput = { left: false, right: false, jump: false, hit: false, block: false, pass: false };
  private lastPhase = '';
  private lastOver = false;
  paused = false;
  pauseModal?: PxModal;
  resultModal?: PxModal;
  node!: CareerNode;
  private stats = new MatchStats('left');
  private finished?: { outcome: MatchOutcome; report: CareerReport; canNext: CareerNode | undefined };
  offer?: PxModal;
  private offerPending = false;
  private pauseRequested = false;
  private runId = 0;
  private ads!: RewardedFlow;
  private frozen = false;
  private showTouch = false;
  private newHeroSeen = false;
  /** QA (?debug=1&bot=1): the human slot is played by the timing bot. */
  private bot = false;
  private botPass = false;

  constructor() {
    super(SCENE.MATCH);
  }

  /** Toast text (smoke reads it). */
  get toastText(): Phaser.GameObjects.BitmapText {
    return this.hud.toastText;
  }

  create(): void {
    enterPixelMode(this);
    playMusic('match');
    registerPxFonts(this);
    ensureSprites(this);
    this.services = this.registry.get('services') as Services;
    this.save = this.registry.get('save') as SaveData;
    setSfxVolume(this.save.settings.sfx);
    this.pauseModal = undefined; this.resultModal = undefined; this.offer = undefined;
    this.offerPending = false; this.pauseRequested = false; this.touch = undefined; this.adBusy = false;
    this.runId += 1;
    this.lastPhase = ''; this.lastOver = false;
    this.paused = false;
    const params = new URLSearchParams(location.search);
    this.setupCareer(params);
    this.sim.specialsEnabled = true;
    this.sim.timingCore = true;
    // Story unlocks: beating Mika teaches the tip, beating Kaito the float serve.
    this.sim.tipUnlocked = this.save.unlocks.heroes.includes('mika');
    this.sim.floatUnlocked = this.save.unlocks.heroes.includes('kaito');
    this.sim.reset();
    this.stats.reset();
    this.finished = undefined;
    this.newHeroSeen = false;
    this.frozen = qaParam('freeze') !== null;
    this.showTouch = this.sys.game.device.input.touch || params.has('touch');
    const pauseOnStart = qaParam('pause') !== null;
    const debug = params.get('debug') === '1';
    this.bot = debug && (params.get('bot') === '1' || params.get('bot') === 'pass');
    this.botPass = debug && params.get('bot') === 'pass';
    this.ads = new RewardedFlow(this.services, () => this.save, debug && params.get('adsgate') === '0');
    this.applyDebugScore(debug ? params.get('score') : null);
    this.exposeDebug();

    const t = (key: string): string => this.services.i18n.t(key);
    drawPxCourt(this, this.node.court);
    const hero = this.save.economy.equipped.hero;
    const opp = new URLSearchParams(location.search).get('debug') === '1' ? params.get('opp') ?? this.node.opponent : this.node.opponent;
    this.team = new PxTeamView(this, this.sim, {
      left: hero, partner: hero === 'ren' ? 'aoi' : 'ren', right: opp, rightPartner: opp === 'mika' ? 'kira' : 'mika',
    }, this.node.boss ? 'boss' : 'right');
    this.hud = new PxHud(this, { left: t('match.you'), right: t(`hero.${opp}.name`) }, () => this.togglePause());
    this.fx = new PxFx(this);
    this.feedback = new Feedback(this, this.fx, t);
    this.special = new PxSpecial(this, t, () => { void this.watchRefill(); });
    this.bubble = new PxBubble(this);
    // Float serve charges (Kaito, and the player after beating him).
    this.floatLeft = this.sim.floatsLeft.left > 0 ? pxText(this, pxEdges(this).left + 8, 42, '', { color: 'sky', originX: 0, depth: 41 }) : undefined;
    this.floatRight = this.sim.floatsLeft.right > 0 ? pxText(this, PX_W / 2 + 38, 26, '', { color: 'red', originX: 0, depth: 41 }) : undefined;
    // Story (R2): the opponent's line before the match; it fades by itself and never blocks play.
    const front = this.sim.state.teams.right[0];
    if (!pauseOnStart && !this.frozen) {
      this.bubble.say(t(`hero.${opp}.name`), t(`story.${this.node.id}.before`), Math.round(front.x * PX_K), Math.round((front.y - front.h) * PX_K) - 12,
        this.node.boss ? 'red' : 'gold');
    }
    this.tutorial = new Tutorial(this.save.settings.hints && this.save.stats.matches === 0 && !this.frozen);
    this.skipButton = undefined;
    if (this.tutorial.active) {
      this.skipButton = pxButton(this, pxEdges(this).right - 66, 16, 60, 22, t('tut.skip'), () => this.skipTutorial(), { depth: 42 });
      this.skipButton.hit.setSize(64, 34);
      (this.skipButton.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, 64, 34);
    }
    this.bindKeys();
    if (this.showTouch) {
      this.touch = new PxTouch(this, () => this.isBlocked(), (a) => t(a === 'special' ? 'touch.special' : `settings.controls.${a}`), () => this.useSpecial());
      this.hud.hint.setVisible(false);
    } else {
      this.hud.hint.setText(this.controlsHint());
    }

    this.input.keyboard?.on('keydown-ESC', this.togglePause, this);
    this.input.keyboard?.on('keydown-P', this.togglePause, this);
    this.game.events.on('layout-blocked', this.pauseForFocus, this);
    this.events.on('wake', this.onWake, this);
    this.events.once('shutdown', () => {
      this.game.events.off('layout-blocked', this.pauseForFocus, this);
      this.events.off('wake', this.onWake, this);
      this.input.keyboard?.off('keydown-ESC', this.togglePause, this);
      this.input.keyboard?.off('keydown-P', this.togglePause, this);
      this.runId += 1;
      this.services.platform.gameplayStop();
    });

    const simulated = Number(qaParam('simsteps') ?? 0);
    if (Number.isFinite(simulated) && simulated > 0) {
      for (let i = 0; i < simulated; i += 1) this.sim.step(STEP);
      this.consumeEvents(true);
    }

    this.team.render(0);
    this.updateHud(0);
    this.refillAvailable = false;
    void this.refreshRefillOffer();
    if (pauseOnStart) {
      this.paused = true;
      this.showPause();
    } else {
      this.services.platform.gameplayStart();
    }
  }

  private applyDebugScore(value: string | null): void {
    const match = value?.match(/^(\d{1,2})-(\d{1,2})$/);
    if (!match) return;
    this.sim.state.score.left = Math.min(14, Number(match[1]));
    this.sim.state.score.right = Math.min(14, Number(match[2]));
  }

  update(_time: number, delta: number): void {
    const real = Math.min(delta / 1000, 0.1);
    if (!this.frozen && !this.isBlocked() && this.game.input.enabled) {
      const input = this.frameInput;
      const touch = this.touch;
      const joyX = touch?.joy.x ?? 0;
      input.left = this.keys.left.isDown || joyX < -0.3;
      input.right = this.keys.right.isDown || joyX > 0.3;
      this.keyJump ||= Phaser.Input.Keyboard.JustDown(this.keys.jump) || (touch?.jumpPressed ?? false);
      this.keyHit ||= Phaser.Input.Keyboard.JustDown(this.keys.hit) || Phaser.Input.Keyboard.JustDown(this.hitAlt) || (touch?.hitPressed ?? false);
      this.keyPass ||= Phaser.Input.Keyboard.JustDown(this.keys.pass) || (touch?.passPressed ?? false);
      input.block = this.keys.block.isDown || (touch?.blockHeld ?? false);
      // Hitstop/slow motion scale the sim clock; presses wait in the buffer meanwhile.
      this.accumulator += real * this.fx.timeScale();
      let steps = 0;
      while (this.accumulator >= STEP && steps < 5) {
        input.jump = steps === 0 && this.keyJump;
        input.hit = steps === 0 && this.keyHit;
        input.pass = steps === 0 && this.keyPass;
        this.sim.setInput(this.bot ? humanBotInput(this.sim, this.botPass) : input);
        this.sim.step(STEP);
        this.accumulator -= STEP;
        steps += 1;
        this.consumeEvents(false);
      }
      if (steps > 0) {
        this.keyJump = false; this.keyHit = false; this.keyPass = false;
        if (touch) { touch.jumpPressed = false; touch.hitPressed = false; touch.passPressed = false; }
      }
      if (steps === 5) this.accumulator %= STEP;
      if (Phaser.Input.Keyboard.JustDown(this.keys.special)) this.useSpecial();
      if (Phaser.Input.Keyboard.JustDown(this.restartKey)) this.resetMatch();
      const tip = this.tutorial.update(real, this.sim);
      this.hud.setBanner(tip ? this.services.i18n.t(tip).replace('{pass}', this.showTouch ? this.services.i18n.t('settings.controls.pass') : keyLabel(sanitizeBindings(this.save.settings.bindings.p1).pass)) : '');
      if (!this.tutorial.active && this.skipButton) this.hideSkip();
    } else if (this.keys) {
      Phaser.Input.Keyboard.JustDown(this.keys.jump);
      Phaser.Input.Keyboard.JustDown(this.keys.special);
      Phaser.Input.Keyboard.JustDown(this.keys.pass);
      Phaser.Input.Keyboard.JustDown(this.keys.hit);
      Phaser.Input.Keyboard.JustDown(this.hitAlt);
    }
    this.fx.update(real);
    this.bubble.update(real);
    this.team.render(real * this.fx.timeScale());
    this.updateHud(real);
    this.updateSpecial(real);
    this.touch?.update();
  }

  private useSpecial(): void {
    if (this.isBlocked()) return;
    if (!this.sim.activateSpecial('left')) this.showToast(this.services.i18n.t('special.notReady'));
  }

  private updateSpecial(dt: number): void {
    const side = this.sim.abilities.sides.left;
    const ready = this.sim.abilities.ready('left');
    this.special.update(side, ready, dt);
    this.touch?.setSpecialReady(ready);
    this.special.setAdVisible(!side.refilled && side.meter < 100 && !this.isBlocked() && this.refillAvailable);
    for (const event of this.sim.abilities.events) {
      if (event.side !== 'left') continue;
      if (event.type === 'activated') {
        this.stats.onSpecial('left');
        this.showToast(`${this.services.i18n.t(side.def?.nameKey ?? 'touch.special')}!`);
      }
    }
    this.sim.abilities.events.length = 0;
  }

  /** Voluntary SUPER refill ad: one per match, hidden in onboarding and without ads (GAME_LOOP §14). */
  private async refreshRefillOffer(): Promise<void> {
    const run = this.runId;
    const can = await this.ads.canOffer('ability');
    if (run === this.runId) this.refillAvailable = can;
  }

  private async watchRefill(): Promise<void> {
    if (this.isBlocked() || !this.refillAvailable) return;
    this.adBusy = true;
    this.refillAvailable = false;
    this.clearInput();
    const run = this.runId;
    const outcome = await this.ads.play('ability', () => run === this.runId);
    if (run !== this.runId) return;
    this.adBusy = false;
    if (outcome === 'rewarded') this.sim.abilities.refill('left');
    else this.showToast(this.services.i18n.t('ads.noReward'));
    if (this.pauseRequested) { this.pauseRequested = false; this.togglePause(); }
  }

  isBlocked(): boolean {
    return this.paused || this.lastOver || this.offerPending || this.offer !== undefined || this.adBusy;
  }

  private skipTutorial(): void {
    this.tutorial.skip();
    this.hideSkip();
    this.hud.setBanner('');
    const next: SaveData = { ...this.save, settings: { ...this.save.settings, hints: false } };
    this.save = next;
    this.registry.set('save', next);
    this.services.save.save(next);
  }

  private hideSkip(): void {
    if (!this.skipButton) return;
    showPxButton(this.skipButton, false);
    this.skipButton = undefined;
  }

  private controlsHint(): string {
    const b = sanitizeBindings(this.save.settings.bindings.p1);
    return this.services.i18n.t('match.controlsPx')
      .replace('{left}', keyLabel(b.left)).replace('{right}', keyLabel(b.right))
      .replace('{jump}', keyLabel(b.jump)).replace('{hit}', keyLabel(b.hit)).replace('{block}', keyLabel(b.block))
      .replace('{pass}', keyLabel(b.pass))
      .replace('{special}', keyLabel(b.special));
  }

  private showToast(message: string): void {
    this.hud.toast(message);
  }

  private resetMatch(): void {
    if (this.lastOver) this.services.platform.gameplayStart();
    this.hideResult();
    this.hidePause();
    this.paused = false;
    this.lastOver = false;
    this.runId += 1;
    this.pauseRequested = false;
    this.adBusy = false;
    this.closeOffer();
    this.ads.resetMatch();
    this.refillAvailable = false;
    void this.refreshRefillOffer();
    this.stats.reset();
    this.finished = undefined;
    this.newHeroSeen = false;
    this.sim.reset();
    this.accumulator = 0;
    this.clearInput();
  }

  private clearInput(): void {
    this.accumulator = 0;
    this.input.keyboard?.resetKeys();
    this.keyJump = false;
    this.keyHit = false;
    this.keyPass = false;
    this.touch?.clear();
  }

  /** `focusLoss`: the platform already handles tab/focus breaks, so no gameplayStop then. */
  private togglePause(focusLoss = false): void {
    if (this.lastOver || this.offer || this.offerPending || this.adBusy) return;
    if (this.paused) { this.resume(); return; }
    this.paused = true;
    this.clearInput();
    if (focusLoss !== true) this.services.platform.gameplayStop();
    this.showPause();
  }

  private bindKeys(): void {
    const keyboard = this.input.keyboard!;
    keyboard.resetKeys();
    const b = sanitizeBindings(this.save.settings.bindings.p1);
    this.keys = { left: keyboard.addKey(b.left), right: keyboard.addKey(b.right), jump: keyboard.addKey(b.jump), hit: keyboard.addKey(b.hit), pass: keyboard.addKey(b.pass), block: keyboard.addKey(b.block), special: keyboard.addKey(b.special) };
    this.hitAlt = keyboard.addKey('SPACE');
    this.restartKey = keyboard.addKey('R');
  }

  private pauseForFocus(): void {
    if (this.paused || this.lastOver || !this.scene.isActive()) return;
    if (this.offer || this.offerPending || this.adBusy) { this.pauseRequested = true; return; }
    this.togglePause(true);
  }

  private onWake(): void {
    enterPixelMode(this);
    playMusic('match');
    this.save = this.registry.get('save') as SaveData;
    setSfxVolume(this.save.settings.sfx);
    this.bindKeys();
    if (!this.showTouch) this.hud.hint.setText(this.controlsHint());
    this.lastPhase = '';
    this.exposeDebug();
    this.paused = true;
    this.hidePause();
    this.showPause();
  }

  private showPause(): void {
    const t = (key: string): string => this.services.i18n.t(key);
    this.pauseModal = pxModal(this, {
      title: t('pause.title'),
      buttons: [
        { text: t('pause.resume'), primary: true, onClick: () => this.resume() },
        { text: t('pause.restart'), onClick: () => { this.hidePause(); this.resetMatch(); this.resume(); } },
        {
          text: t('pause.settings'),
          onClick: () => {
            this.registry.set('settingsReturn', SCENE.MATCH);
            this.hidePause();
            this.clearInput();
            this.scene.sleep();
            this.scene.launch(SCENE.SETTINGS);
          },
        },
        { text: t('pause.quit'), onClick: () => this.scene.start(SCENE.HUB) },
      ],
    });
  }

  private resume(): void {
    this.hidePause();
    this.paused = false;
    this.services.platform.gameplayStart();
    if (this.sim.state.phase === 'serve') void this.maybeOfferContinue();
  }

  private hidePause(): void {
    this.pauseModal?.destroy();
    this.pauseModal = undefined;
  }

  private exposeDebug(): void {
    exposeDebug({
      game: this.game, scene: this, services: this.services, save: this.save, sim: this.sim,
      selfTest: () => runAbilityChecks(),
      careerCheck: (runs?: number) => ({ nodes: runCareerChecks(runs), flow: runCareerFlowCheck() }),
      blockRun: (opp: string, seconds = 600) => {
        const sim = new TeamSim();
        sim.specialsEnabled = false;
        sim.timingCore = true;
        sim.setHeroes('kira', opp);
        sim.setAiProfile('right', careerProfile(nodeById('c10') ?? this.node));
        sim.setAiProfile('left', partnerProfile());
        sim.reset();
        return runBlockBot(sim, seconds);
      },
      botRun: (seconds: number, seed = 7, sloppy = 0, passer = false, tipper = false, opp = 'ren', floater = false) => {
        const sim = new TeamSim();
        sim.specialsEnabled = false;
        sim.timingCore = true;
        sim.tipUnlocked = tipper;
        sim.floatUnlocked = floater;
        sim.setHeroes('kira', opp);
        sim.setAiProfile('right', careerProfile(this.node));
        sim.setAiProfile('left', partnerProfile());
        sim.seed(seed);
        sim.reset();
        return runHumanBot(sim, seconds, sloppy, passer, tipper);
      },
    });
  }

  private setupCareer(params: URLSearchParams): void {
    const debug = params.get('debug') === '1';
    const config = this.registry.get('matchConfig') as { nodeId?: string } | undefined;
    const chosen = nodeById(config?.nodeId);
    const forced = debug && !chosen ? nodeById(params.get('node')) : undefined;
    const candidate = chosen ?? forced;
    const locked = candidate && !forced && ['locked-prev', 'locked-stars'].includes(nodeStatus(this.save, candidate));
    this.node = candidate && !locked ? candidate : nextNode(this.save);
    const opp = debug ? params.get('opp') : null;
    this.sim.setHeroes(this.save.economy.equipped.hero, opp ?? this.node.opponent);
    this.sim.setAiProfile('right', careerProfile(this.node));
    this.sim.setAiProfile('left', partnerProfile());
    this.sim.abilities.setChargeMultiplier('right', bossChargeMul(this.node));
  }

  private finishCareer(): void {
    const state = this.sim.state;
    const outcome: MatchOutcome = { won: state.matchWinner === 'left', score: { ...state.score }, stats: this.stats.snapshot };
    const { save, report } = applyCareerResult(this.save, this.node, outcome);
    this.save = save;
    this.registry.set('save', save);
    this.services.save.save(save);
    const following = CAREER.find((node) => node.order === this.node.order + 1);
    const open = report.won && following && !['locked-prev', 'locked-stars'].includes(nodeStatus(save, following));
    this.finished = { outcome, report, canNext: open ? following : undefined };
    if (report.bossHero || (report.won && this.node.order === CAREER.length)) this.services.platform.happytime();
  }

  private showResult(): void {
    if (this.resultModal || !this.finished) return;
    const t = (key: string): string => this.services.i18n.t(key);
    const { outcome, report, canNext } = this.finished;
    const lines: Array<{ text: string; color?: 'cream' | 'gold' | 'muted' | 'sky' }> = [
      { text: `${outcome.score.left} : ${outcome.score.right}` },
      { text: t('result.starsN').replace('{n}', String(report.stars)), color: 'gold' },
    ];
    if (report.bossHero) lines.push({ text: t('result.newHero').replace('{hero}', t(`hero.${report.bossHero}.name`)), color: 'sky' });
    if (report.won && this.node.order === CAREER.length) lines.push({ text: t('story.champion'), color: 'gold' });
    if (report.bossHero === 'mika') lines.push({ text: t('story.tipUnlocked'), color: 'sky' });
    if (report.bossHero === 'kaito') lines.push({ text: t('story.floatUnlocked'), color: 'sky' });
    // Story (R2): the opponent answers the result.
    const opp = this.node.opponent;
    const quote = `${t(`hero.${opp}.name`)}: ${t(`story.${this.node.id}.${report.won ? 'win' : 'lose'}`)}`;
    for (const line of wrapPx(quote, 300).slice(0, 3)) lines.push({ text: line, color: 'muted' });
    const buttons: Array<{ text: string; onClick: () => void; primary?: boolean }> = [];
    if (canNext) buttons.push({ text: t('result.next'), primary: true, onClick: () => { this.registry.set('matchConfig', { mode: 'career', nodeId: canNext.id }); this.scene.restart(); } });
    buttons.push({ text: t('match.retry'), primary: !canNext, onClick: () => this.resetMatch() });
    buttons.push({ text: t('match.hub'), onClick: () => this.scene.start(SCENE.HUB) });
    this.resultModal = pxModal(this, {
      title: report.won ? t('match.youWin') : t('result.youLose'), titleColor: report.won ? 'gold' : 'red', lines, buttons, row: true, width: 330,
    });
    if (report.bossHero && !this.newHeroSeen) {
      const hero = report.bossHero;
      const panel: PxModal = pxModal(this, {
        title: t('newHero.title'),
        lines: [{ text: t(`hero.${hero}.name`), color: 'gold' }, { text: t(`boss.${hero}.after`) }],
        buttons: [{ text: t('newHero.continue'), primary: true, onClick: () => { this.newHeroSeen = true; panel.destroy(); } }],
        width: 300,
      }, 120);
      this.resultModal.objects.push(...panel.objects);
    }
  }

  private hideResult(): void {
    this.resultModal?.destroy();
    this.resultModal = undefined;
  }

  private recordMatch(): void {
    const winner = this.sim.state.matchWinner;
    const stats = this.save.stats;
    const next: SaveData = { ...this.save, stats: { ...stats, matches: stats.matches + 1, wins: stats.wins + (winner === 'left' ? 1 : 0) } };
    this.save = next;
    this.registry.set('save', next);
    this.services.save.save(next);
  }

  /** Opponent match point: one rewarded continue per match (GAME_LOOP §14, §17). */
  private async maybeOfferContinue(): Promise<void> {
    if (this.offer || this.offerPending || this.paused || !this.sim.isMatchPoint('right') || this.sim.hasSecondChance('left')) return;
    this.offerPending = true;
    const run = this.runId;
    const can = await this.ads.canOffer('continue');
    if (run !== this.runId) return;
    if (!can || this.sim.state.phase !== 'serve' || !this.scene.isActive()) { this.closeOffer(); return; }
    this.ads.markOffered('continue');
    this.clearInput();
    this.showOfferModal();
  }

  private showOfferModal(): void {
    const t = (key: string): string => this.services.i18n.t(key);
    this.offer = pxModal(this, {
      title: t('ads.continueTitle'),
      lines: [{ text: t('ads.continueBody') }, { text: t('ads.continueRule'), color: 'muted' }],
      width: 400,
      row: true,
      buttons: [
        { text: t('ads.watch'), primary: true, onClick: () => { void this.watchContinue(); } },
        { text: t('ads.noThanks'), onClick: () => this.closeOffer() },
      ],
    });
  }

  private async watchContinue(): Promise<void> {
    if (!this.offer || this.ads.playing) return;
    this.offer.buttons.forEach((button) => showPxButton(button, false));
    const run = this.runId;
    const outcome = await this.ads.play('continue', () => run === this.runId);
    if (run !== this.runId) return;
    if (outcome === 'rewarded') this.sim.grantSecondChance('left');
    this.closeOffer();
    this.showToast(this.services.i18n.t(outcome === 'rewarded' ? 'ads.continueGranted' : 'ads.noReward'));
  }

  private closeOffer(): void {
    this.offer?.destroy();
    this.offer = undefined;
    this.offerPending = false;
    this.clearInput();
    if (this.pauseRequested) { this.pauseRequested = false; this.togglePause(); }
  }

  private consumeEvents(silent: boolean): void {
    const events = this.sim.state.events;
    for (const event of events) {
      this.stats.onEvent(event);
      if (event.type === 'timing') this.tutorial.onTiming(event.kind, event.quality);
      if (event.type === 'saved') this.showToast(this.services.i18n.t('ads.pointSaved'));
      if (!silent) this.feedback.handle(event);
    }
    events.length = 0;
  }

  private updateHud(dt: number): void {
    const state = this.sim.state;
    const t = (key: string): string => this.services.i18n.t(key);
    this.hud.setScore(state.score.left, state.score.right);
    let phaseLabel = t('match.matchOver');
    let color: 'gold' | 'sky' | 'red' = 'gold';
    if (state.phase === 'serve') { phaseLabel = state.server === 'left' ? t('match.serveYou') : t('match.serveAi'); }
    else if (state.phase === 'rally') phaseLabel = t('match.firstTo11');
    else if (state.phase === 'point') {
      phaseLabel = state.pointWinner === null ? t('ads.pointSaved') : state.pointWinner === 'left' ? t('match.pointYou') : t('match.pointAi');
      color = state.pointWinner === 'right' ? 'red' : 'sky';
    }
    if (this.lastPhase !== phaseLabel) {
      this.hud.setPhase(phaseLabel, color);
      this.lastPhase = phaseLabel;
      if (state.phase === 'serve') void this.maybeOfferContinue();
    }
    this.hud.update(dt);
    if (this.floatLeft) setPxText(this.floatLeft, t('hud.floats').replace('{n}', String(this.sim.floatsLeft.left)));
    if (this.floatRight) setPxText(this.floatRight, t('hud.floats').replace('{n}', String(this.sim.floatsLeft.right)));
    const over = state.phase === 'match';
    if (over !== this.lastOver) {
      this.lastOver = over;
      if (over) { this.recordMatch(); this.finishCareer(); this.services.platform.gameplayStop(); this.showResult(); }
      else this.hideResult();
    }
  }
}

