export const ACTIONS = ['left', 'right', 'jump', 'hit', 'pass', 'block', 'special'] as const;
export type BindingAction = (typeof ACTIONS)[number];

export const DEFAULT_BINDINGS: Record<BindingAction, string> = {
  left: 'A',
  right: 'D',
  jump: 'W',
  hit: 'J',
  pass: 'I',
  block: 'K',
  special: 'L',
};

export const ACTION_KEYS: Record<BindingAction, string> = {
  left: 'settings.controls.left',
  right: 'settings.controls.right',
  jump: 'settings.controls.jump',
  hit: 'settings.controls.hit',
  pass: 'settings.controls.pass',
  block: 'settings.controls.block',
  special: 'settings.controls.special',
};

export const sanitizeBindings = (
  input?: Record<string, string> | null,
): Record<BindingAction, string> => {
  const out = { ...DEFAULT_BINDINGS };
  if (!input) return out;
  for (const action of ACTIONS) {
    const value = input[action];
    if (typeof value === 'string' && value.length > 0) out[action] = value;
  }
  return out;
};

export const keyFromEvent = (event: KeyboardEvent): string | null => {
  const code = event.code;
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'Space':
      return 'SPACE';
    case 'ArrowLeft':
      return 'LEFT';
    case 'ArrowRight':
      return 'RIGHT';
    case 'ArrowUp':
      return 'UP';
    case 'ArrowDown':
      return 'DOWN';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'SHIFT';
    case 'ControlLeft':
    case 'ControlRight':
      return 'CTRL';
    case 'AltLeft':
    case 'AltRight':
      return 'ALT';
    case 'Escape':
      return 'ESC';
    case 'Enter':
      return 'ENTER';
    case 'Tab':
      return 'TAB';
    case 'Backspace':
      return 'BACKSPACE';
    default:
      return null;
  }
};

export const keyLabel = (key: string): string => {
  switch (key) {
    case 'LEFT':
      return '←';
    case 'RIGHT':
      return '→';
    case 'UP':
      return '↑';
    case 'DOWN':
      return '↓';
    case 'SPACE':
      return 'SPACE';
    default:
      return key;
  }
};
