export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const FLOOR_Y = 610;
export const NET_X = 640;
export const NET_TOP = 390;

export const FONT = 'Rubik, sans-serif';
export const SAVE_KEY = 'spike_save_v1';

export const COLORS = {
  bg: 0x10131c,
  ink: 0x0b0e16,
  panel: 0x151a26,
  line: 0x39445a,
  gold: 0xf6c445,
  cream: 0xf5f1e8,
  left: 0x2ec4b6,
  right: 0xe63946,
  sky: 0x4cc9f0,
  muted: 0x9aa6bb,
  court: 0x8a5a3b,
  courtDark: 0x6b442c,
} as const;

export const CSS = {
  ink: '#0B0E16',
  cream: '#F5F1E8',
  gold: '#F6C445',
  muted: '#9AA6BB',
  white: '#FFFFFF',
  sky: '#4CC9F0',
  right: '#E63946',
} as const;

export const SCENE = {
  BOOT: 'Boot',
  PRELOAD: 'Preload',
  TITLE: 'Title',
  MATCH: 'Match',
  SETTINGS: 'Settings',
  HUB: 'Hub',
  TRAINING: 'Training',
  PIXELTEST: 'PixelTest',
  COVER: 'Cover',
} as const;
