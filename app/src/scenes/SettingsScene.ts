import Phaser from 'phaser';
import { exposeDebug, qaParam } from '../dev/Debug';
import { SCENE } from '../core/Config';
import { playMusic } from '../services/Music';
import { PX_H, PX_MAX_W, PX_SIDE, PX_W, enterPixelMode } from '../core/PixelMode';
import {
  ACTIONS, ACTION_KEYS, DEFAULT_BINDINGS, keyFromEvent, keyLabel, sanitizeBindings, type BindingAction,
} from '../services/bindings';
import type { SaveData, Services } from '../services/types';
import { PAL } from '../art/Palette';
import { ensureCourtTextures } from '../ui/px/PxCourt';
import { fitPxText, pxText, registerPxFonts, setPxText } from '../ui/px/PxFont';
import { pxButton, pxModal, type PxButton, type PxModal } from '../ui/px/PxUi';
import { setSfxVolume } from '../services/Sfx';

interface Row {
  g: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.BitmapText;
  value: Phaser.GameObjects.BitmapText;
  zone: Phaser.GameObjects.Zone;
  x: number;
  y: number;
  w: number;
  /** 0..1 bar under the value (volumes), or null. */
  bar: number | null;
}

type Tab = 'general' | 'controls';
const ROW_H = 26;

/** Pixel settings (SCREEN_SPEC §7): GENERAL (language, music, SFX, hints, reset) and CONTROLS (rebinding). */
export class SettingsScene extends Phaser.Scene {
  private services!: Services;
  private save!: SaveData;
  private activeTab: Tab = 'general';
  private generalTab!: PxButton;
  private controlsTab!: PxButton;
  private languageRow!: Row;
  private musicRow!: Row;
  private sfxRow!: Row;
  private hintsRow!: Row;
  private rows: Array<Row & { action: BindingAction }> = [];
  private controlsHint!: Phaser.GameObjects.BitmapText;
  private resetButton!: PxButton;
  private toastBg!: Phaser.GameObjects.Rectangle;
  private toastText!: Phaser.GameObjects.BitmapText;
  private toastTimer?: Phaser.Time.TimerEvent;
  private capture: BindingAction | null = null;
  private returnScene: string = SCENE.TITLE;
  private confirm?: PxModal;

  constructor() {
    super(SCENE.SETTINGS);
  }

  /** Kept for QA scripts that check the reset dialog. */
  get confirmOpen(): boolean {
    return this.confirm !== undefined;
  }

  create(): void {
    enterPixelMode(this);
    if (this.registry.get('settingsReturn') !== SCENE.MATCH) playMusic('title');
    registerPxFonts(this);
    ensureCourtTextures(this);
    this.services = this.registry.get('services') as Services;
    this.save = this.registry.get('save') as SaveData;
    this.returnScene = (this.registry.get('settingsReturn') as string | undefined) ?? SCENE.TITLE;
    this.activeTab = qaParam('tab') === 'controls' ? 'controls' : 'general';
    this.capture = null;
    this.confirm = undefined;
    this.rows = [];
    exposeDebug({ game: this.game, scene: this, services: this.services, save: this.save });
    const t = (key: string): string => this.services.i18n.t(key);

    this.add.image(-PX_SIDE, 0, 'px-gym').setOrigin(0);
    this.add.rectangle(-PX_SIDE, 0, PX_MAX_W, PX_H, PAL.ink, 0.72).setOrigin(0);
    const g = this.add.graphics();
    g.fillStyle(PAL.ink, 1).fillRect(29, 3, 422, 264);
    g.fillStyle(PAL.night, 1).fillRect(30, 4, 420, 262);
    g.fillStyle(PAL.gold, 1).fillRect(30, 4, 420, 2);
    pxText(this, PX_W / 2, 18, t('settings.title'), { color: 'gold', scale: 2 });

    this.generalTab = pxButton(this, PX_W / 2 - 74, 42, 140, 24, '', () => this.setTab('general'));
    this.controlsTab = pxButton(this, PX_W / 2 + 74, 42, 140, 24, '', () => this.setTab('controls'));
    for (const tab of [this.generalTab, this.controlsTab]) this.widen(tab);

    this.languageRow = this.makeRow(PX_W / 2, 76, 360, () => this.toggleLang());
    this.musicRow = this.makeRow(PX_W / 2, 106, 360, () => this.cycleVolume('music'));
    this.sfxRow = this.makeRow(PX_W / 2, 136, 360, () => this.cycleVolume('sfx'));
    this.hintsRow = this.makeRow(PX_W / 2, 166, 360, () => this.toggleHints());
    ACTIONS.forEach((action, i) => {
      const col = i < 4 ? 0 : 1;
      const row = this.makeRow(PX_W / 2 + (col === 0 ? -92 : 92), 76 + (i % 4) * 30, 178, () => this.startCapture(action));
      this.rows.push({ ...row, action });
    });
    this.controlsHint = pxText(this, PX_W / 2, 200, '', { color: 'muted' });

    this.resetButton = pxButton(this, PX_W / 2 - 74, 244, 140, 28, '', () => this.onReset());
    const back = pxButton(this, PX_W / 2 + 74, 244, 140, 28, t('common.back'), () => this.closeSettings(), { primary: true });
    this.widen(this.resetButton);
    this.widen(back);

    this.toastBg = this.add.rectangle(PX_W / 2, 220, 260, 15, PAL.ink, 0.95).setStrokeStyle(1, PAL.gold, 1).setDepth(120).setVisible(false);
    this.toastText = pxText(this, PX_W / 2, 220, '', { depth: 121 }).setVisible(false);

    this.input.keyboard?.on('keydown', this.onKeyDown);
    this.events.once('shutdown', () => {
      this.input.keyboard?.off('keydown', this.onKeyDown);
      this.toastTimer?.remove();
    });
    this.refreshTexts();
  }

  /** Hit zone >= 34 px tall (44 CSS px on a 844x390 phone). */
  private widen(button: PxButton): void {
    button.hit.setSize(button.w, 34);
    (button.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, button.w, 34);
  }

  private makeRow(x: number, y: number, w: number, onClick: () => void): Row {
    const g = this.add.graphics();
    const label = pxText(this, x - w / 2 + 8, y, '', { originX: 0 });
    const value = pxText(this, x + w / 2 - 8, y, '', { color: 'gold', originX: 1 });
    const zone = this.add.zone(x, y, w, 30).setInteractive({ useHandCursor: true });
    zone.on('pointerup', onClick);
    return { g, label, value, zone, x, y, w, bar: null };
  }

  private paintRow(row: Row, active: boolean): void {
    const x0 = row.x - row.w / 2;
    const y0 = row.y - ROW_H / 2;
    row.g.clear();
    row.g.fillStyle(active ? PAL.gold : PAL.line, 1).fillRect(x0, y0, row.w, ROW_H);
    row.g.fillStyle(PAL.wallDark, 1).fillRect(x0 + 1, y0 + 1, row.w - 2, ROW_H - 2);
    if (row.bar !== null) {
      const bw = 60;
      const bx = row.x + row.w / 2 - 40 - bw;
      row.g.fillStyle(PAL.ink, 1).fillRect(bx, row.y - 2, bw, 4);
      row.g.fillStyle(PAL.sky, 1).fillRect(bx, row.y - 2, Math.round(bw * row.bar), 4);
    }
  }

  private setRowVisible(row: Row, visible: boolean): void {
    row.g.setVisible(visible);
    row.label.setVisible(visible);
    row.value.setVisible(visible);
    row.zone.setVisible(visible);
    if (row.zone.input) row.zone.input.enabled = visible;
  }

  private setTab(tab: Tab): void {
    this.activeTab = tab;
    this.capture = null;
    this.refreshTexts();
  }

  private refreshTexts(): void {
    const t = (key: string): string => this.services.i18n.t(key);
    const general = this.activeTab === 'general';
    const bindings = sanitizeBindings(this.save.settings.bindings.p1);
    setPxText(this.generalTab.label, t('settings.general'));
    setPxText(this.controlsTab.label, t('settings.controls'));
    this.generalTab.label.setFont(general ? 'pxfont-gold' : 'pxfont-cream');
    this.controlsTab.label.setFont(general ? 'pxfont-cream' : 'pxfont-gold');
    const set = (row: Row, label: string, value: string, bar: number | null = null): void => {
      setPxText(row.label, label);
      setPxText(row.value, value);
      row.bar = bar;
      this.paintRow(row, false);
    };
    set(this.languageRow, t('settings.lang'), this.services.i18n.lang.toUpperCase());
    set(this.musicRow, t('settings.music'), String(this.save.settings.music), this.save.settings.music / 100);
    set(this.sfxRow, t('settings.sfx'), String(this.save.settings.sfx), this.save.settings.sfx / 100);
    set(this.hintsRow, t('settings.hints'), this.save.settings.hints ? t('settings.on') : t('settings.off'));
    for (const row of this.rows) {
      const capturing = this.capture === row.action;
      setPxText(row.label, t(ACTION_KEYS[row.action]));
      setPxText(row.value, capturing ? t('settings.pressKey') : keyLabel(bindings[row.action]));
      fitPxText(row.label, row.w - 60, 1);
      row.bar = null;
      this.paintRow(row, capturing);
    }
    setPxText(this.controlsHint, this.capture ? t('settings.pressKey') : t('settings.chooseKey'));
    fitPxText(this.controlsHint, 400, 1);
    setPxText(this.resetButton.label, general ? t('settings.resetProgress') : t('settings.reset'));
    fitPxText(this.resetButton.label, this.resetButton.w - 6, 1);
    for (const row of [this.languageRow, this.musicRow, this.sfxRow, this.hintsRow]) this.setRowVisible(row, general);
    for (const row of this.rows) this.setRowVisible(row, !general);
    this.controlsHint.setVisible(!general);
  }

  private onReset(): void {
    if (this.activeTab === 'controls') {
      this.capture = null;
      this.save.settings.bindings.p1 = { ...DEFAULT_BINDINGS };
      this.services.save.save(this.save);
      this.refreshTexts();
      return;
    }
    this.showResetConfirm();
  }

  private cycleVolume(kind: 'music' | 'sfx'): void {
    const current = this.save.settings[kind];
    const next = current >= 100 ? 0 : Math.min(100, current + 10);
    this.save.settings[kind] = next;
    if (kind === 'music') this.services.audio.setMusicVolume(next);
    else { this.services.audio.setSfxVolume(next); setSfxVolume(next); }
    this.services.save.save(this.save);
    this.refreshTexts();
  }

  private toggleHints(): void {
    this.save.settings.hints = !this.save.settings.hints;
    this.services.save.save(this.save);
    this.refreshTexts();
  }

  private startCapture(action: BindingAction): void {
    this.capture = action;
    this.refreshTexts();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (this.confirm) {
      if (event.code === 'Escape') { event.preventDefault(); this.hideConfirm(); }
      return;
    }
    if (!this.capture) {
      if (event.code === 'Escape') this.closeSettings();
      return;
    }
    event.preventDefault();
    if (event.code === 'Escape') { this.capture = null; this.refreshTexts(); return; }
    const key = keyFromEvent(event);
    if (!key) return;
    const action = this.capture;
    const bindings = sanitizeBindings(this.save.settings.bindings.p1);
    const previous = bindings[action];
    // A key already used elsewhere swaps places instead of leaving an action unbound.
    const conflict = ACTIONS.find((item) => item !== action && bindings[item] === key);
    if (conflict) bindings[conflict] = previous;
    bindings[action] = key;
    this.save.settings.bindings.p1 = bindings;
    this.services.save.save(this.save);
    this.capture = null;
    this.refreshTexts();
  };

  private toggleLang(): void {
    const next = this.services.i18n.lang === 'en' ? 'ru' : 'en';
    this.services.i18n.setLang(next);
    this.save.settings.lang = next;
    this.services.save.save(this.save);
    this.refreshTexts();
  }

  private showResetConfirm(): void {
    if (this.confirm) return;
    const t = (key: string): string => this.services.i18n.t(key);
    this.confirm = pxModal(this, {
      title: t('settings.resetConfirm'),
      row: true,
      buttons: [
        { text: t('settings.cancel'), onClick: () => this.hideConfirm() },
        { text: t('settings.confirm'), primary: true, onClick: () => this.doResetProgress() },
      ],
    }, 200);
  }

  private hideConfirm(): void {
    this.confirm?.destroy();
    this.confirm = undefined;
  }

  private doResetProgress(): void {
    const settings = this.save.settings;
    const fresh = this.services.save.reset();
    fresh.settings = settings;
    this.services.save.save(fresh);
    this.registry.set('save', fresh);
    this.save = fresh;
    exposeDebug({ game: this.game, scene: this, services: this.services, save: this.save });
    this.hideConfirm();
    this.refreshTexts();
    this.showToast(this.services.i18n.t('settings.resetDone'));
  }

  private showToast(message: string): void {
    setPxText(this.toastText, message);
    this.toastText.setVisible(true);
    this.toastBg.setSize(this.toastText.width + 16, 15).setVisible(true);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(1500, () => { this.toastBg.setVisible(false); this.toastText.setVisible(false); });
  }

  private closeSettings(): void {
    if (this.returnScene === SCENE.MATCH) {
      this.scene.wake(SCENE.MATCH);
      this.scene.stop();
      return;
    }
    this.scene.start(SCENE.TITLE);
  }
}
