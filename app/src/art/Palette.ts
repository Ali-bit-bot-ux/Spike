/** The whole game's pixel palette (ART_BRIEF pivot: at most 32 colours). */
export const PAL = {
  ink: 0x0b0e16,
  night: 0x1b2233,
  line: 0x39445a,
  muted: 0x9aa6bb,
  cream: 0xf5f1e8,
  white: 0xffffff,
  gold: 0xf6c445,
  goldDark: 0xc98a1b,
  orange: 0xf08a24,
  sky: 0x4cc9f0,
  skyDark: 0x2a7fb8,
  teal: 0x2ec4b6,
  tealDark: 0x1d7f78,
  red: 0xe63946,
  redDark: 0x9e2233,
  purple: 0xb26bff,
  purpleDark: 0x6a3cb0,
  skin: 0xf3c79b,
  skinShade: 0xd39a6a,
  hairBrown: 0x4a2e22,
  hairBlond: 0xf2d16b,
  hairBlack: 0x232838,
  wood: 0xc68a52,
  woodMid: 0xa86f3f,
  woodDark: 0x7a4b2a,
  wall: 0x3a4a6b,
  wallDark: 0x2a3550,
  wallLight: 0x56688f,
  green: 0x6ad36a,
  pink: 0xf38ba8,
  skinDark: 0xc58a5c,
} as const;

export type PalKey = keyof typeof PAL;

export const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
