import Phaser from 'phaser';
import { GAME_WIDTH } from './Config';

/** Pixel-art play area (ART_BRIEF pivot): every scene lays out in this 480x270 box. */
export const PX_W = 480;
export const PX_H = 270;
/** World (sim) units per art pixel: TeamSim runs in 1280x720 space. */
export const PX_K = PX_W / GAME_WIDTH;
/** Widest canvas: on screens wider than 16:9 the sides show extra court/background. */
export const PX_MAX_W = 640;
/** Extra art on each side of the 480 play area in court textures (PX_MAX_W - PX_W) / 2. */
export const PX_SIDE = (PX_MAX_W - PX_W) / 2;

let hooked = false;

/** Canvas width for the parent's aspect ratio: 480 (16:9) up to 640 (wide phones). */
const widthFor = (scale: Phaser.Scale.ScaleManager): number => {
  const pw = scale.parentSize.width || window.innerWidth;
  const ph = scale.parentSize.height || window.innerHeight;
  if (pw <= 0 || ph <= 0) return PX_W;
  const w = Math.round((PX_H * pw) / ph / 2) * 2;
  return Math.max(PX_W, Math.min(PX_MAX_W, w));
};

/** Horizontal camera offset that keeps the 480 play area centred in a wider canvas. */
export const sideOffset = (scene: Phaser.Scene): number => Math.round((scene.scale.width - PX_W) / 2);

/** Screen edges in play-area coordinates (for thumb controls and corner buttons). */
export const pxEdges = (scene: Phaser.Scene): { left: number; right: number } => {
  const ox = sideOffset(scene);
  return { left: -ox, right: PX_W + ox };
};

const centre = (scene: Phaser.Scene): void => {
  const cam = scene.cameras.main;
  cam.setRoundPixels(true);
  cam.setScroll(-sideOffset(scene), 0);
};

/**
 * Every scene calls this first in create(): canvas 270 px tall, width from the screen's
 * aspect (FIT fills the screen; nearest filtering keeps pixels crisp), camera centred.
 */
export const enterPixelMode = (scene: Phaser.Scene): void => {
  const scale = scene.scale;
  if (!hooked) {
    hooked = true;
    // Rotation / window resize: re-fit the width and re-centre every running scene.
    scale.on(Phaser.Scale.Events.RESIZE, () => {
      const w = widthFor(scale);
      if (w !== scale.width) { scale.setGameSize(w, PX_H); return; }
      for (const s of scene.game.scene.getScenes(true)) centre(s);
    });
  }
  scale.canvas.style.imageRendering = 'pixelated';
  const w = widthFor(scale);
  if (scale.width !== w || scale.height !== PX_H) scale.setGameSize(w, PX_H);
  centre(scene);
};
