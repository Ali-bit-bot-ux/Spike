import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './Config';

/** Native pixel-art resolution (ART_BRIEF pivot): the match renders 1:1 into this canvas. */
export const PX_W = 480;
export const PX_H = 270;
/** World (sim) units per art pixel: TeamSim runs in 1280x720 space. */
export const PX_K = PX_W / GAME_WIDTH;

/** Integer scale is used only when it fills at least this share of the fitted size. */
const MIN_COVERAGE = 0.85;

let pixelMode = false;
let hooked = false;

/**
 * After Phaser FIT, snap the canvas to an integer multiple of device pixels when that
 * still fills the screen; otherwise keep FIT (nearest filtering hides most unevenness).
 */
const snapInteger = (scale: Phaser.Scale.ScaleManager): void => {
  if (!pixelMode) return;
  const canvas = scale.canvas;
  const pw = scale.parentSize.width;
  const ph = scale.parentSize.height;
  if (pw <= 0 || ph <= 0) return;
  const dpr = window.devicePixelRatio || 1;
  const fitW = Math.min(pw, (ph * PX_W) / PX_H);
  const k = Math.floor(Math.min((pw * dpr) / PX_W, (ph * dpr) / PX_H));
  const cssW = (PX_W * k) / dpr;
  if (k < 1 || cssW < fitW * MIN_COVERAGE) return;
  const cssH = (PX_H * k) / dpr;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  // #game is a centring grid; margins would shift the canvas a second time.
  canvas.style.marginLeft = '0px';
  canvas.style.marginTop = '0px';
  scale.updateBounds();
  scale.displayScale.set(PX_W / scale.canvasBounds.width, PX_H / scale.canvasBounds.height);
};

const setMode = (scene: Phaser.Scene, pixel: boolean): void => {
  const scale = scene.scale;
  if (!hooked) {
    hooked = true;
    scale.on(Phaser.Scale.Events.RESIZE, () => snapInteger(scale));
  }
  pixelMode = pixel;
  scale.canvas.style.imageRendering = pixel ? 'pixelated' : '';
  const [w, h] = pixel ? [PX_W, PX_H] : [GAME_WIDTH, GAME_HEIGHT];
  if (scale.width !== w || scale.height !== h) scale.setGameSize(w, h);
  else scale.refresh();
  if (pixel) scene.cameras.main.setRoundPixels(true);
};

/** Pixel scenes (match, pixel test) call this first thing in create(). */
export const enterPixelMode = (scene: Phaser.Scene): void => setMode(scene, true);

/** Legacy 1280x720 scenes call this first thing in create(). */
export const enterHiResMode = (scene: Phaser.Scene): void => setMode(scene, false);

export const isPixelMode = (): boolean => pixelMode;

/** CSS px per game px of the current canvas (for 44 CSS px touch targets). */
export const cssPerGamePx = (scene: Phaser.Scene): number => {
  const rect = scene.game.canvas.getBoundingClientRect();
  return rect.width > 0 ? rect.width / scene.scale.width : 1;
};
