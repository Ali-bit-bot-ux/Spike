import Phaser from 'phaser';
import { exposeDebug } from './dev/Debug';
import './style.css';
import './fonts.css';
import { GAME_HEIGHT, GAME_WIDTH } from './core/Config';
import { BootScene } from './scenes/BootScene';
import { PreloadScene } from './scenes/PreloadScene';
import { TitleScene } from './scenes/TitleScene';
import { MatchScene } from './scenes/MatchScene';
import { SettingsScene } from './scenes/SettingsScene';
import { HubScene } from './scenes/HubScene';
import { TrainingScene } from './scenes/TrainingScene';
import { PixelTestScene } from './scenes/PixelTestScene';
import { CoverScene } from './scenes/CoverScene';

const renderer = new URLSearchParams(location.search).get('renderer');
const config: Phaser.Types.Core.GameConfig = {
  type: renderer === 'canvas' ? Phaser.CANVAS : Phaser.AUTO,
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  parent: 'game',
  backgroundColor: '#10131c',
  // No console output in production (AGENTS §6).
  banner: false,
  render: {
    antialias: true,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    // #game (CSS grid) centres the canvas; Phaser margins would offset it twice.
    autoCenter: Phaser.Scale.NO_CENTER,
  },
  input: {
    activePointers: 3,
  },
  scene: [BootScene, PreloadScene, TitleScene, HubScene, MatchScene, TrainingScene, SettingsScene, PixelTestScene, CoverScene],
};

const game = new Phaser.Game(config);

const gate = document.createElement('div');
gate.id = 'rotate-gate';
const icon = document.createElement('div');
icon.className = 'rotate-icon';
icon.setAttribute('aria-hidden', 'true');
const heading = document.createElement('div');
const playAnyway = document.createElement('button');
gate.append(icon, heading, playAnyway);
document.body.append(gate);
let portraitDismissed = false;
const updateGate = (): void => {
  const shown = innerHeight > innerWidth && !portraitDismissed;
  const services = game.registry.get('services');
  heading.textContent = services?.i18n.t('orientation.rotate') ?? 'ROTATE YOUR DEVICE';
  playAnyway.textContent = services?.i18n.t('orientation.playAnyway') ?? 'PLAY ANYWAY';
  const changed = gate.hidden === shown;
  gate.hidden = !shown;
  game.input.enabled = !shown;
  if (shown && changed) game.events.emit('layout-blocked');
};
playAnyway.addEventListener('click', () => { portraitDismissed = true; updateGate(); });
// Phaser can keep a stale display size after a portrait -> landscape flip;
// re-measure a few times while the browser settles the new viewport.
let refreshTimers: number[] = [];
const onViewportChange = (): void => {
  updateGate();
  refreshTimers.forEach((id) => clearTimeout(id));
  refreshTimers = [50, 250, 600].map((ms) => window.setTimeout(() => game.scale.refresh(), ms));
};
window.addEventListener('resize', onViewportChange);
window.addEventListener('orientationchange', onViewportChange);
game.events.on('step', updateGate);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) game.events.emit('layout-blocked');
});
window.addEventListener('blur', () => game.events.emit('layout-blocked'));
updateGate();
if (new URLSearchParams(location.search).get('debug') === '1') {
  exposeDebug({ game });
}
