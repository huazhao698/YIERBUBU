type KeyColor = 'base' | 'primary' | 'secondary' | 'accent';
type Hand = 'left' | 'right';
export type Facing = 'left' | 'center' | 'right';
export type KeyboardLayout = '60' | '87' | '98' | '104' | '108';
export type KeyboardStyle = 'classic' | 'crystal' | 'neon'
  | 'neon_rose' | 'neon_cyan' | 'sakura' | 'stealth' | 'retro' | 'minimal'
  | 'milk_tea' | 'ocean' | 'matcha' | 'grape' | 'strawberry' | 'sunset' | 'black_gold';
export const defaultKeyboardLayout: KeyboardLayout = '87';

const GLOW_STYLES: ReadonlySet<KeyboardStyle> = new Set(['neon', 'neon_rose', 'neon_cyan', 'black_gold']);
const GLASS_STYLES: ReadonlySet<KeyboardStyle> = new Set(['crystal', 'sakura', 'ocean', 'grape']);
const DARK_STYLES: ReadonlySet<KeyboardStyle> = new Set(['neon', 'neon_rose', 'neon_cyan', 'stealth', 'black_gold']);

function usesGlow(style: KeyboardStyle): boolean {
  return GLOW_STYLES.has(style);
}

function usesGlass(style: KeyboardStyle): boolean {
  return GLASS_STYLES.has(style);
}

interface KeySpec {
  label: string;
  code: string;
  units?: number;
  heightUnits?: number;
  fill?: KeyColor;
}

type RowItem = KeySpec | { gap: number };

interface KeyPosition {
  x: number;
  y: number;
  hand: Hand;
  facing: Facing;
}

export interface KeyPlacement extends Omit<KeySpec, 'units' | 'heightUnits'> {
  width: number;
  height: number;
  normal: KeyPosition;
  reversed: KeyPosition;
}

interface LayoutSpec {
  totalUnits: number;
  scale: number;
  rows: readonly (readonly RowItem[])[];
  aliases?: Readonly<Record<string, string>>;
}

interface BuiltLayout {
  deckWidth: number;
  deckHeight: number;
  projection: DOMMatrix;
  sceneToKeyboard: DOMMatrix;
  positions: KeyPlacement[];
  keysByCode: Map<string, KeyPlacement>;
}

const secondaryHighlight = { released: '#b7dfdf', pressed: '#87cacb' };

const palettes = {
  一二: {
    ink: '#58342c', frame: '#edc584', deck: '#f7e7da', side: '#e7d7ca',
    base: { released: '#fffdf6', pressed: '#e0d1c4' },
    primary: { released: '#efb1c0', pressed: '#de93a6' },
    secondary: secondaryHighlight,
    accent: { released: '#f2cc9a', pressed: '#e5b57f' },
  },
  布布: {
    ink: '#343434', frame: '#929292', deck: '#cccccc', side: '#ababab',
    base: { released: '#eeeeee', pressed: '#cccccc' },
    primary: { released: '#feca8c', pressed: '#e3ad70' },
    secondary: secondaryHighlight,
    accent: { released: '#fff0ae', pressed: '#eacb79' },
  },
};

export interface KeyboardBackground {
  image: CanvasImageSource;
  /** 裁切焦点的水平/垂直位置，0 = 左/上，1 = 右/下。 */
  focusX?: number;
  /** 0 = 顶端对齐，1 = 底端对齐；默认 0.55。 */
  focusY?: number;
  /** 1 = 适配，>1 放大画面。 */
  zoom?: number;
  mode?: 'tile' | 'cover';
}

const glassPalettes = {
  一二: {
    ink: '#4A2A22', frame: 'rgba(122,74,55,0.92)', deck: 'rgba(247,231,218,0.16)', side: 'rgba(217,196,178,0.62)',
    base: { released: 'rgba(255,252,246,0.16)', pressed: 'rgba(232,214,200,0.32)' },
    primary: { released: 'rgba(241,179,194,0.30)', pressed: 'rgba(221,145,164,0.46)' },
    secondary: { released: 'rgba(183,223,223,0.32)', pressed: 'rgba(135,202,203,0.46)' },
    accent: { released: 'rgba(246,211,154,0.42)', pressed: 'rgba(232,191,128,0.56)' },
  },
  布布: {
    ink: '#3A2A22', frame: 'rgba(94,57,46,0.92)', deck: 'rgba(239,220,203,0.16)', side: 'rgba(203,182,166,0.62)',
    base: { released: 'rgba(255,252,246,0.16)', pressed: 'rgba(228,210,195,0.32)' },
    primary: { released: 'rgba(217,164,105,0.30)', pressed: 'rgba(196,141,83,0.46)' },
    secondary: { released: 'rgba(183,223,223,0.32)', pressed: 'rgba(135,202,203,0.46)' },
    accent: { released: 'rgba(243,209,155,0.42)', pressed: 'rgba(223,184,124,0.56)' },
  },
};

const neonPalettes = {
  一二: {
    ink: '#FFF1F6', frame: 'rgba(28,10,22,0.72)', deck: 'rgba(45,18,36,0.38)', side: 'rgba(58,18,43,0.58)',
    base: { released: 'rgba(54,14,38,0.72)', pressed: 'rgba(104,22,70,0.86)' },
    primary: { released: 'rgba(150,18,88,0.88)', pressed: 'rgba(224,38,132,0.98)' },
    secondary: { released: 'rgba(20,72,80,0.86)', pressed: 'rgba(42,172,188,0.98)' },
    accent: { released: 'rgba(255,122,74,0.92)', pressed: 'rgba(255,168,92,1)' },
  },
  布布: {
    ink: '#FFF8E8', frame: 'rgba(18,20,26,0.72)', deck: 'rgba(28,32,40,0.38)', side: 'rgba(34,38,48,0.58)',
    base: { released: 'rgba(36,38,46,0.72)', pressed: 'rgba(64,66,78,0.86)' },
    primary: { released: 'rgba(180,96,24,0.92)', pressed: 'rgba(255,146,48,1)' },
    secondary: { released: 'rgba(20,72,80,0.86)', pressed: 'rgba(42,172,188,0.98)' },
    accent: { released: 'rgba(150,120,40,0.92)', pressed: 'rgba(246,212,96,1)' },
  },
};

// v1.23.0：粉紫/青蓝两套霓虹各自有色相，不再共用一块深色底板。
const neonRosePalettes = {
  一二: {
    ...neonPalettes.一二,
    frame: 'rgba(74,17,48,0.72)', side: 'rgba(93,24,64,0.52)',
    primary: { released: 'rgba(255,79,154,0.92)', pressed: 'rgba(255,122,181,1)' },
    secondary: { released: 'rgba(255,158,192,0.88)', pressed: 'rgba(255,190,211,1)' },
  },
  布布: {
    ...neonPalettes.布布,
    frame: 'rgba(74,17,48,0.72)', side: 'rgba(93,24,64,0.52)',
    primary: { released: 'rgba(255,79,154,0.92)', pressed: 'rgba(255,122,181,1)' },
    secondary: { released: 'rgba(255,158,192,0.88)', pressed: 'rgba(255,190,211,1)' },
  },
};

const neonCyanPalettes = {
  一二: {
    ...neonPalettes.一二,
    frame: 'rgba(7,40,48,0.72)', side: 'rgba(16,67,75,0.52)',
    primary: { released: 'rgba(53,230,255,0.92)', pressed: 'rgba(127,245,255,1)' },
    secondary: { released: 'rgba(61,171,190,0.88)', pressed: 'rgba(110,228,246,1)' },
  },
  布布: {
    ...neonPalettes.布布,
    frame: 'rgba(7,40,48,0.72)', side: 'rgba(16,67,75,0.52)',
    primary: { released: 'rgba(53,230,255,0.92)', pressed: 'rgba(127,245,255,1)' },
    secondary: { released: 'rgba(61,171,190,0.88)', pressed: 'rgba(110,228,246,1)' },
  },
};

type PaletteShape = typeof palettes['一二'];

// v1.25.0：抖音热门配色扩展——奶茶布丁/海盐冰蓝/抹茶奶绿/葡萄汽水/草莓牛奶/落日橘粉/黑金限定
function tintedPalette(t: {
  ink: string; frame: string; deck: string; side: string;
  base: string; baseDown: string; primary: string; primaryDown: string;
  secondary: string; secondaryDown: string; accent: string; accentDown: string;
}): Record<'一二' | '布布', PaletteShape> {
  const one: PaletteShape = {
    ink: t.ink, frame: t.frame, deck: t.deck, side: t.side,
    base: { released: t.base, pressed: t.baseDown },
    primary: { released: t.primary, pressed: t.primaryDown },
    secondary: { released: t.secondary, pressed: t.secondaryDown },
    accent: { released: t.accent, pressed: t.accentDown },
  };
  return { 一二: one, 布布: { ...one } };
}

const milkTeaPalettes = tintedPalette({
  ink: '#7A5A42', frame: 'rgba(232,209,181,0.96)', deck: 'rgba(250,240,226,0.90)', side: 'rgba(201,169,135,0.92)',
  base: '#FFF8EE', baseDown: '#EAD6BE', primary: '#E3B486', primaryDown: '#D19B65',
  secondary: '#CDE5E3', secondaryDown: '#A5C9C8', accent: '#F7D9AF', accentDown: '#E6BE8C',
});

const oceanPalettes = tintedPalette({
  ink: '#3E6579', frame: 'rgba(140,194,216,0.95)', deck: 'rgba(226,245,251,0.42)', side: 'rgba(141,194,216,0.68)',
  base: 'rgba(247,253,255,0.72)', baseDown: 'rgba(207,234,245,0.90)', primary: 'rgba(100,195,232,0.90)',
  primaryDown: 'rgba(70,170,214,0.98)', secondary: 'rgba(168,223,232,0.86)', secondaryDown: 'rgba(112,198,212,0.96)',
  accent: 'rgba(255,220,160,0.90)', accentDown: 'rgba(240,196,120,0.98)',
});

const matchaPalettes = tintedPalette({
  ink: '#4C6340', frame: 'rgba(191,211,168,0.96)', deck: 'rgba(238,246,228,0.92)', side: 'rgba(157,182,134,0.92)',
  base: '#FAFCF4', baseDown: '#D9E8C8', primary: '#8CBF77', primaryDown: '#74A860',
  secondary: '#C4E4DD', secondaryDown: '#96CBC2', accent: '#F2E2A8', accentDown: '#DFC77D',
});

const grapePalettes = tintedPalette({
  ink: '#523C82', frame: 'rgba(198,177,236,0.95)', deck: 'rgba(242,235,253,0.42)', side: 'rgba(165,143,214,0.66)',
  base: 'rgba(251,248,255,0.74)', baseDown: 'rgba(224,212,245,0.92)', primary: 'rgba(162,131,234,0.90)',
  primaryDown: 'rgba(136,102,216,0.98)', secondary: 'rgba(178,214,240,0.86)', secondaryDown: 'rgba(126,176,218,0.96)',
  accent: 'rgba(255,214,170,0.90)', accentDown: 'rgba(238,183,120,0.98)',
});

const strawberryPalettes = tintedPalette({
  ink: '#96425A', frame: 'rgba(247,185,198,0.96)', deck: 'rgba(255,236,241,0.92)', side: 'rgba(229,149,170,0.92)',
  base: '#FFF7F9', baseDown: '#FFD3DE', primary: '#FF6F8E', primaryDown: '#E85376',
  secondary: '#C8ECE8', secondaryDown: '#95D2CC', accent: '#FFE2A6', accentDown: '#F0C77E',
});

const sunsetPalettes = tintedPalette({
  ink: '#884830', frame: 'rgba(239,165,127,0.95)', deck: 'rgba(253,235,222,0.86)', side: 'rgba(211,134,96,0.90)',
  base: '#FFF5EC', baseDown: '#F5D3BC', primary: '#F58A6B', primaryDown: '#DD6C4C',
  secondary: '#F3D6A6', secondaryDown: '#DFB877', accent: '#FFC98A', accentDown: '#E8AA62',
});

const blackGoldPalettes = tintedPalette({
  ink: '#F2D68E', frame: 'rgba(38,32,26,0.94)', deck: 'rgba(30,25,20,0.62)', side: 'rgba(20,16,12,0.78)',
  base: 'rgba(47,42,36,0.94)', baseDown: 'rgba(74,62,48,1)', primary: 'rgba(214,166,70,0.96)',
  primaryDown: 'rgba(244,204,112,1)', secondary: 'rgba(120,104,72,0.90)', secondaryDown: 'rgba(172,146,90,1)',
  accent: 'rgba(232,184,78,0.94)', accentDown: 'rgba(255,214,118,1)',
});

function paletteFor(character: keyof typeof palettes, style: KeyboardStyle) {
  if (style === 'neon_rose') return neonRosePalettes[character];
  if (style === 'neon_cyan') return neonCyanPalettes[character];
  if (style === 'neon' || style === 'stealth') return neonPalettes[character];
  if (style === 'crystal' || style === 'sakura') return glassPalettes[character];
  if (style === 'milk_tea') return milkTeaPalettes[character];
  if (style === 'ocean') return oceanPalettes[character];
  if (style === 'matcha') return matchaPalettes[character];
  if (style === 'grape') return grapePalettes[character];
  if (style === 'strawberry') return strawberryPalettes[character];
  if (style === 'sunset') return sunsetPalettes[character];
  if (style === 'black_gold') return blackGoldPalettes[character];
  return palettes[character];
}

const punctuationCodes: Record<string, string> = {
  '`': 'Backquote', '-': 'Minus', '=': 'Equal', '[': 'BracketLeft', ']': 'BracketRight',
  ';': 'Semicolon', "'": 'Quote', ',': 'Comma', '.': 'Period', '/': 'Slash',
};

function keys(labels: string): KeySpec[] {
  return [...labels].map(label => ({
    label,
    code: punctuationCodes[label] ?? (/\d/.test(label) ? `Digit${label}` : `Key${label}`),
  }));
}

function fKeys(start: number, end: number): KeySpec[] {
  return Array.from({ length: end - start + 1 }, (_, index) => {
    const label = `F${start + index}`;
    return { label, code: label };
  });
}

function isGap(item: RowItem): item is { gap: number } {
  return 'gap' in item;
}

const numberRowMain: readonly KeySpec[] = [
  ...keys('`1234567890-='),
  { label: 'Backspace', code: 'Backspace', units: 2 },
];

const qwertyRowMain: readonly KeySpec[] = [
  { label: 'Tab', code: 'Tab', units: 1.5 },
  { label: 'Q', code: 'KeyQ' },
  { label: 'W', code: 'KeyW', fill: 'secondary' },
  ...keys('ERTYUIOP[]'),
  { label: '\\', code: 'Backslash', units: 1.5 },
];

const homeRowMain: readonly KeySpec[] = [
  { label: 'Caps', code: 'CapsLock', units: 1.75 },
  { label: 'A', code: 'KeyA', fill: 'secondary' },
  { label: 'S', code: 'KeyS', fill: 'primary' },
  ...keys('DF'),
  { label: 'G', code: 'KeyG', fill: 'accent' },
  ...keys("HJKL;'"),
  { label: 'Enter', code: 'Enter', units: 2.25, fill: 'primary' },
];

const stdFRowMain: readonly RowItem[] = [
  { label: 'Esc', code: 'Escape', fill: 'primary' }, { gap: 1 },
  ...fKeys(1, 4), { gap: 0.5 },
  ...fKeys(5, 8), { gap: 0.5 },
  ...fKeys(9, 12),
];

const stdNavRow0: readonly KeySpec[] = [
  { label: 'PrtSc', code: 'PrintScreen' },
  { label: 'ScrLk', code: 'ScrollLock' },
  { label: 'Pause', code: 'Pause' },
];

const stdNavRow1: readonly KeySpec[] = [
  { label: 'Ins', code: 'Insert' },
  { label: 'Home', code: 'Home' },
  { label: 'PgUp', code: 'PageUp' },
];

const stdNavRow2: readonly KeySpec[] = [
  { label: 'Del', code: 'Delete' },
  { label: 'End', code: 'End' },
  { label: 'PgDn', code: 'PageDown' },
];

const stdShiftRowMain: readonly KeySpec[] = [
  { label: 'Shift', code: 'ShiftLeft', units: 2.25, fill: 'primary' },
  ...keys('ZXCVBNM,./'),
  { label: 'Shift', code: 'ShiftRight', units: 2.75 },
];

const stdBottomRowMain: readonly KeySpec[] = [
  { label: 'Ctrl', code: 'ControlLeft', units: 1.25 },
  { label: 'Win', code: 'MetaLeft', units: 1.25 },
  { label: 'Alt', code: 'AltLeft', units: 1.25 },
  { label: '空格', code: 'Space', units: 6.25, fill: 'primary' },
  { label: 'Alt', code: 'AltRight', units: 1.25 },
  { label: 'Win', code: 'MetaRight', units: 1.25 },
  { label: 'Menu', code: 'ContextMenu', units: 1.25 },
  { label: 'Ctrl', code: 'ControlRight', units: 1.25 },
];

const numpadRow1: readonly KeySpec[] = [
  { label: 'Num', code: 'NumLock' },
  { label: '/', code: 'NumpadDivide' },
  { label: '*', code: 'NumpadMultiply' },
  { label: '-', code: 'NumpadSubtract' },
];

const numpadRow2: readonly KeySpec[] = [
  { label: '7', code: 'Numpad7' },
  { label: '8', code: 'Numpad8' },
  { label: '9', code: 'Numpad9' },
  { label: '+', code: 'NumpadAdd', heightUnits: 2 },
];

const numpadRow3: readonly KeySpec[] = [
  { label: '4', code: 'Numpad4' },
  { label: '5', code: 'Numpad5' },
  { label: '6', code: 'Numpad6' },
];

const numpadRow4: readonly KeySpec[] = [
  { label: '1', code: 'Numpad1' },
  { label: '2', code: 'Numpad2' },
  { label: '3', code: 'Numpad3' },
  { label: '↵', code: 'NumpadEnter', heightUnits: 2, fill: 'primary' },
];

const mediaRow108: readonly KeySpec[] = [
  { label: 'Mute', code: 'AudioVolumeMute', fill: 'accent' },
  { label: 'Vol-', code: 'AudioVolumeDown', fill: 'accent' },
  { label: 'Vol+', code: 'AudioVolumeUp', fill: 'accent' },
  { label: 'Calc', code: 'LaunchApp2', fill: 'accent' },
];

const fullSizeLowerRows: readonly (readonly RowItem[])[] = [
  [...numberRowMain, { gap: 0.25 }, ...stdNavRow1, { gap: 0.25 }, ...numpadRow1],
  [...qwertyRowMain, { gap: 0.25 }, ...stdNavRow2, { gap: 0.25 }, ...numpadRow2],
  [...homeRowMain, { gap: 3.5 }, ...numpadRow3],
  [
    ...stdShiftRowMain, { gap: 1.25 },
    { label: '↑', code: 'ArrowUp', fill: 'secondary' },
    { gap: 1.25 }, ...numpadRow4,
  ],
  [
    ...stdBottomRowMain, { gap: 0.25 },
    { label: '←', code: 'ArrowLeft', fill: 'secondary' },
    { label: '↓', code: 'ArrowDown', fill: 'secondary' },
    { label: '→', code: 'ArrowRight', fill: 'secondary' },
    { gap: 0.25 },
    { label: '0', code: 'Numpad0', units: 2 },
    { label: '.', code: 'NumpadDecimal', units: 1 },
  ],
];

// 五种主流机械键盘配列（60% / 87 / 98 / 104 / 108），按标准键宽单位（u）排布，
// 后沿统一贴在 y = 350 + (x - 328) * 0.047 透视线上，且视觉中心固定对齐小熊正中（keyboardCenterX）。
const layoutSpecs: Record<KeyboardLayout, LayoutSpec> = {
  '60': {
    totalUnits: 15,
    scale: 0.78,
    rows: [
      numberRowMain,
      qwertyRowMain,
      homeRowMain,
      stdShiftRowMain,
      stdBottomRowMain,
    ],
    aliases: {
      Fn: 'MetaRight',
      NumpadEnter: 'Enter',
    },
  },
  '87': {
    totalUnits: 18.25,
    scale: 0.73,
    rows: [
      [...stdFRowMain, { gap: 0.25 }, ...stdNavRow0],
      [...numberRowMain, { gap: 0.25 }, ...stdNavRow1],
      [...qwertyRowMain, { gap: 0.25 }, ...stdNavRow2],
      homeRowMain,
      [...stdShiftRowMain, { gap: 1.25 }, { label: '↑', code: 'ArrowUp', fill: 'secondary' }],
      [
        ...stdBottomRowMain, { gap: 0.25 },
        { label: '←', code: 'ArrowLeft', fill: 'secondary' },
        { label: '↓', code: 'ArrowDown', fill: 'secondary' },
        { label: '→', code: 'ArrowRight', fill: 'secondary' },
      ],
    ],
    aliases: {
      Fn: 'MetaRight',
      NumpadEnter: 'Enter',
    },
  },
  '98': {
    totalUnits: 19.5,
    scale: 0.70,
    rows: [
      [
        { label: 'Esc', code: 'Escape', fill: 'primary' }, { gap: 0.5 },
        ...fKeys(1, 4), { gap: 0.25 },
        ...fKeys(5, 8), { gap: 0.25 },
        ...fKeys(9, 12), { gap: 1.5 },
        { label: 'Del', code: 'Delete' },
        { label: 'Home', code: 'Home' },
        { label: 'PgUp', code: 'PageUp' },
        { label: 'PgDn', code: 'PageDown' },
      ],
      [...numberRowMain, { gap: 0.5 }, ...numpadRow1],
      [...qwertyRowMain, { gap: 0.5 }, ...numpadRow2],
      [...homeRowMain, { gap: 0.5 }, ...numpadRow3],
      [
        { label: 'Shift', code: 'ShiftLeft', units: 2.25, fill: 'primary' },
        ...keys('ZXCVBNM,./'),
        { label: 'Shift', code: 'ShiftRight', units: 1.75 },
        { gap: 0.25 },
        { label: '↑', code: 'ArrowUp', fill: 'secondary' },
        { gap: 0.25 },
        ...numpadRow4,
      ],
      [
        { label: 'Ctrl', code: 'ControlLeft', units: 1.25 },
        { label: 'Win', code: 'MetaLeft', units: 1.25 },
        { label: 'Alt', code: 'AltLeft', units: 1.25 },
        { label: '空格', code: 'Space', units: 6.25, fill: 'primary' },
        { label: 'Alt', code: 'AltRight', units: 1 },
        { label: 'Fn', code: 'Fn', units: 1 },
        { label: 'Ctrl', code: 'ControlRight', units: 1 },
        { gap: 0.25 },
        { label: '←', code: 'ArrowLeft', fill: 'secondary' },
        { label: '↓', code: 'ArrowDown', fill: 'secondary' },
        { label: '→', code: 'ArrowRight', fill: 'secondary' },
        { gap: 0.25 },
        { label: '0', code: 'Numpad0', units: 1 },
        { label: '.', code: 'NumpadDecimal', units: 1 },
      ],
    ],
    aliases: {
      MetaRight: 'Fn',
    },
  },
  '104': {
    totalUnits: 22.5,
    scale: 0.64,
    rows: [
      [...stdFRowMain, { gap: 0.25 }, ...stdNavRow0],
      ...fullSizeLowerRows,
    ],
    aliases: {
      Fn: 'MetaRight',
    },
  },
  '108': {
    totalUnits: 22.5,
    scale: 0.64,
    rows: [
      [...stdFRowMain, { gap: 0.25 }, ...stdNavRow0, { gap: 0.25 }, ...mediaRow108],
      ...fullSizeLowerRows,
    ],
    aliases: {
      Fn: 'MetaRight',
      VolumeMute: 'AudioVolumeMute',
      VolumeDown: 'AudioVolumeDown',
      VolumeUp: 'AudioVolumeUp',
      LaunchCalculator: 'LaunchApp2',
    },
  },
};

const unitWidth = 30;
const keyGap = 3;
const rowPitch = 25;
const fRowGap = 5;
const padding = 8;
const keyHeight = 20;
const capDepth = 4;
const skewMatrix = new DOMMatrix([1, 0.047, -0.22, 0.78, 0, 0]);
const referenceDeckWidth = 15 * unitWidth - keyGap + padding * 2;
const referenceDeckHeight = 4 * rowPitch + keyHeight + capDepth + padding * 2;
const referenceProjection = new DOMMatrix()
  .translate(328, 350)
  .scale(0.8)
  .multiply(skewMatrix)
  .translate(-referenceDeckWidth / 2, 0);

// 保持角色坐姿与爪部校准坐标固定，不随键盘布局切换而偏移。
export const keyboardCenterX = referenceProjection.transformPoint({
  x: referenceDeckWidth / 2,
  y: referenceDeckHeight / 2,
}).x;
export const keyboardDepthAngle = Math.atan2(-referenceProjection.c, referenceProjection.d);

export function referenceKeyPoint(pressDepth: number): DOMPoint {
  const x = padding + 1.75 * unitWidth;
  const y = padding + 2 * rowPitch;
  return referenceProjection.transformPoint({
    x: x + (unitWidth - keyGap) * 0.5,
    y: y + keyHeight * 0.3 + capDepth * pressDepth,
  });
}

const mainBlockUnits = 15;
const normalLeftSplitU = [7.1, 7.0, 6.5, 6.75, 7.25, 10.0];
const typingHomeCenterU = 6.75;

function facingAt(screenX: number): Facing {
  if (screenX < keyboardCenterX - 65) return 'left';
  if (screenX < keyboardCenterX + 65) return 'center';
  return 'right';
}

function buildLayout(spec: LayoutSpec): BuiltLayout {
  const deckWidth = spec.totalUnits * unitWidth - keyGap + padding * 2;
  const rowCount = spec.rows.length;
  const deckHeight = (rowCount - 1) * rowPitch + fRowGap + keyHeight + capDepth + padding * 2;
  const anchorX = keyboardCenterX - spec.scale * skewMatrix.c * (deckHeight / 2);
  const anchorY = 350 + (anchorX - 328) * 0.047;
  const projection = new DOMMatrix()
    .translate(anchorX, anchorY)
    .scale(spec.scale)
    .multiply(skewMatrix)
    .translate(-deckWidth / 2, 0);
  const sceneToKeyboard = projection.inverse();

  const positions: KeyPlacement[] = spec.rows.flatMap((row, rowIndex) => {
    let cursorU = 0;
    const rowY = padding + rowIndex * rowPitch + (rowIndex > 0 ? fRowGap : 0);
    const placements: KeyPlacement[] = [];
    for (const item of row) {
      if (isGap(item)) {
        cursorU += item.gap;
        continue;
      }
      const { units = 1, heightUnits = 1, ...key } = item;
      const startX = padding + cursorU * unitWidth;
      const cellWidth = units * unitWidth;
      const width = cellWidth - keyGap;
      const height = (heightUnits - 1) * rowPitch + keyHeight;
      const centerU = cursorU + units / 2;
      const normalScreenX = projection.transformPoint({ x: startX + width / 2, y: rowY + height / 2 }).x;
      const reversedX = deckWidth - startX - width;
      const reversedY = deckHeight - rowY - height - capDepth;
      const reversedScreenX = projection.transformPoint({ x: reversedX + width / 2, y: reversedY + height / 2 }).x;
      placements.push({
        ...key,
        width,
        height,
        normal: {
          x: startX,
          y: rowY,
          hand: centerU < normalLeftSplitU[rowIndex] ? 'left' : 'right',
          facing: facingAt(normalScreenX),
        },
        reversed: {
          x: reversedX,
          y: reversedY,
          hand: key.code === 'Space' ? 'right' : reversedScreenX < keyboardCenterX + 8 ? 'left' : 'right',
          facing: facingAt(reversedScreenX),
        },
      });
      cursorU += units;
    }
    return placements;
  });

  const keysByCode = new Map(positions.map(key => [key.code, key]));
  for (const [alias, target] of Object.entries(spec.aliases ?? {})) {
    const key = keysByCode.get(target);
    if (key) keysByCode.set(alias, key);
  }
  return { deckWidth, deckHeight, projection, sceneToKeyboard, positions, keysByCode };
}

const layouts: Record<KeyboardLayout, BuiltLayout> = {
  '60': buildLayout(layoutSpecs['60']),
  '87': buildLayout(layoutSpecs['87']),
  '98': buildLayout(layoutSpecs['98']),
  '104': buildLayout(layoutSpecs['104']),
  '108': buildLayout(layoutSpecs['108']),
};

export function isKeyboardLayout(value: string): value is KeyboardLayout {
  return Object.hasOwn(layouts, value);
}

export function keyForCode(code: string, layout: KeyboardLayout = defaultKeyboardLayout): KeyPlacement | undefined {
  return layouts[layout].keysByCode.get(code);
}

export function isMainTypingKey(key: KeyPlacement): boolean {
  return key.normal.x + key.width / 2 < padding + mainBlockUnits * unitWidth;
}

export function typingShiftFor(layout: KeyboardLayout, devicesFacePet: boolean): number {
  const { totalUnits, scale } = layoutSpecs[layout];
  // 按双手基准键区中心（F/J 中点）相对整块键盘中心的偏移折算熊坐标系水平位移（0.5 场景缩放 × 0.5 跟进比例）。
  const bearOffset = (totalUnits / 2 - typingHomeCenterU) * unitWidth * scale * 0.25;
  return devicesFacePet ? bearOffset : -bearOffset;
}

export function keyPosition(key: KeyPlacement, devicesFacePet: boolean): KeyPosition {
  return devicesFacePet ? key.reversed : key.normal;
}

export function keyHand(key: KeyPlacement, devicesFacePet: boolean, expandedMousePaw: boolean): Hand {
  // 鼠标未移动时，反向键鼠按常规双手打字分区镜像分配，扩大鼠标侧爪可按范围。
  if (devicesFacePet && expandedMousePaw) return key.normal.hand === 'left' ? 'right' : 'left';
  return keyPosition(key, devicesFacePet).hand;
}

export function keyAtPoint(
  x: number, y: number, devicesFacePet: boolean, layout: KeyboardLayout = defaultKeyboardLayout,
): KeyPlacement | undefined {
  const { sceneToKeyboard, positions } = layouts[layout];
  const point = sceneToKeyboard.transformPoint({ x, y });
  return positions.find(key => {
    const { x, y } = keyPosition(key, devicesFacePet);
    return point.x >= x && point.x <= x + key.width && point.y >= y && point.y <= y + key.height + capDepth;
  });
}

export function keyPoint(
  key: KeyPlacement, pressDepth: number, devicesFacePet = false, layout: KeyboardLayout = defaultKeyboardLayout,
): DOMPoint {
  const { x, y } = keyPosition(key, devicesFacePet);
  // 空格键的落点跟随按键的那只爪换边。
  const contact = key.code === 'Space' ? (devicesFacePet ? 0.69 : 0.31) : 0.5;
  return layouts[layout].projection.transformPoint({
    x: x + key.width * contact,
    y: y + key.height * 0.35 + capDepth * pressDepth,
  });
}

function roundedBox(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, width: number, height: number, radius: number,
  fill: string, lineWidth: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function keyFontSize(key: KeyPlacement): number {
  const length = key.label.length;
  if (length <= 1) return 12;
  if (key.width >= 34) return 9;
  if (length === 2) return 10;
  if (length === 3) return 8.5;
  return 7;
}

function drawKeycap(
  ctx: CanvasRenderingContext2D, key: KeyPlacement, { x, y }: KeyPosition,
  palette: (typeof palettes)[keyof typeof palettes], depth: number, devicesFacePet: boolean,
  halo = false, style: KeyboardStyle = 'classic',
): void {
  const pressed = capDepth * depth;
  // 按键投影：按下越深，键帽下方的软阴影越明显，和底板拉开层次。
  ctx.save();
  ctx.globalAlpha = 0.12 + depth * 0.34;
  ctx.fillStyle = 'rgba(24,12,18,0.55)';
  ctx.beginPath();
  ctx.roundRect(x + 2, y + capDepth + pressed + 2, key.width, key.height, 6);
  ctx.fill();
  ctx.restore();
  // 键帽侧壁的位置固定，上表面和字一起下移。按到底时露出的侧壁消失。
  roundedBox(ctx, x, y + capDepth, key.width, key.height, 5, palette.side, 1.5);
  const fill = palette[key.fill ?? 'base'];
  const capColor = pressed > 0 ? fill.pressed : fill.released;
  if (usesGlow(style)) {
    ctx.save();
    ctx.shadowColor = key.fill === 'primary' ? palette.primary.released : palette.accent.released;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.roundRect(x, y + pressed, key.width, key.height, 5);
    ctx.fillStyle = capColor;
    ctx.fill();
    ctx.restore();
  }
  roundedBox(ctx, x, y + pressed, key.width, key.height, 5, capColor, style === 'classic' ? 1.7 : 1.1);

  if (usesGlass(style)) {
    // 冰晶/樱花键帽：内圈高光 + 斜向反光，让透明键帽有厚度。
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x + 1, y + pressed + 1, key.width - 2, key.height - 2, 4);
    ctx.strokeStyle = style === 'sakura' ? 'rgba(255,220,233,0.72)' : 'rgba(255,255,255,0.62)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const sheen = ctx.createLinearGradient(x, y + pressed, x + key.width, y + pressed + key.height);
    sheen.addColorStop(0, style === 'sakura' ? 'rgba(255,245,249,0.46)' : 'rgba(255,255,255,0.38)');
    sheen.addColorStop(0.42, 'rgba(255,255,255,0.06)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.roundRect(x + 2, y + pressed + 2, key.width - 4, key.height * 0.52, 4);
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.restore();
  } else if (usesGlow(style)) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x + 1, y + pressed + 1, key.width - 2, key.height - 2, 4);
    ctx.strokeStyle = palette.secondary.released;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = palette.ink;
  ctx.font = `700 ${keyFontSize(key)}px system-ui, sans-serif`;
  const labelX = x + key.width / 2;
  const labelY = y + pressed + key.height / 2;
  const maxWidth = key.width - 3;
  if (devicesFacePet) {
    ctx.save();
    ctx.translate(labelX, labelY);
    ctx.rotate(Math.PI);
    ctx.fillText(key.label, 0, 0.5, maxWidth);
    ctx.restore();
  } else {
    if (halo) {
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = usesGlow(style) ? 'rgba(28,10,22,0.9)' : 'rgba(255,252,246,0.9)';
      ctx.strokeText(key.label, labelX, labelY + 0.5, maxWidth);
    }
    ctx.fillText(key.label, labelX, labelY + 0.5, maxWidth);
  }
}

export function createKeycapProjection(
  key: KeyPlacement, character: keyof typeof palettes, devicesFacePet: boolean,
  layout: KeyboardLayout = defaultKeyboardLayout, style: KeyboardStyle = 'classic',
) {
  const { projection } = layouts[layout];
  const canvas = document.createElement('canvas');
  const depth = key.height + capDepth;
  const margin = 2;
  const width = projection.a * key.width - projection.c * depth + 2 * margin;
  const height = projection.b * key.width + projection.d * depth + 2 * margin;
  const resolution = 4;
  canvas.width = Math.ceil(width * resolution);
  canvas.height = Math.ceil(height * resolution);
  const ctx = canvas.getContext('2d')!;
  // 投影键帽与光锥配色跟随当前键盘皮肤（v1.25.4）。
  const palette = paletteFor(character, style);
  ctx.scale(resolution, resolution);
  ctx.translate(margin - projection.c * depth, margin);
  ctx.transform(projection.a, projection.b, projection.c, projection.d, 0, 0);
  const position = keyPosition(key, devicesFacePet);
  const { x, y } = position;
  ctx.translate(-x, -y);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = palette.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawKeycap(ctx, key, position, palette, 0, devicesFacePet);
  const center = projection.transformPoint({ x: x + key.width / 2, y: y + key.height / 2 + 1 });
  return { canvas, center, width, light: palette.primary };
}

/** v1.34.0：本地扩展——把当前键盘皮肤的主色/副色/点缀色暴露给舞台特效（滚轮刻度、侧键反馈等）。 */
export interface KeyboardFxColors {
  primary: { released: string; pressed: string };
  secondary: { released: string; pressed: string };
  accent: { released: string; pressed: string };
}

export function keyboardFxColors(character: keyof typeof palettes, style: KeyboardStyle): KeyboardFxColors {
  const palette = paletteFor(character, style);
  return {
    primary: { ...palette.primary },
    secondary: { ...palette.secondary },
    accent: { ...palette.accent },
  };
}

// v1.34.0：本地扩展——暗夜金属 / 黑金限定两块不透明深色底板原本是一片纯黑，
// 补上四周内阴影（压出边框厚度）、暖色内描边与 64px 细噪点纹理，暗部有层次不再糊成一块。
const OPAQUE_DARK_STYLES: ReadonlySet<KeyboardStyle> = new Set(['stealth', 'black_gold']);
let deckNoiseCanvas: HTMLCanvasElement | null = null;

function deckNoisePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (!deckNoiseCanvas) {
    const tile = document.createElement('canvas');
    tile.width = 64;
    tile.height = 64;
    const g = tile.getContext('2d');
    if (!g) return null;
    let seed = 0x5eed1234;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 300; i += 1) {
      const bright = rand() < 0.45;
      const alpha = bright ? 0.035 + rand() * 0.075 : 0.05 + rand() * 0.11;
      g.fillStyle = bright
        ? `rgba(255,255,255,${alpha.toFixed(3)})`
        : `rgba(0,0,0,${alpha.toFixed(3)})`;
      const size = rand() < 0.82 ? 1 : 2;
      g.fillRect(Math.floor(rand() * 64), Math.floor(rand() * 64), size, size);
    }
    deckNoiseCanvas = tile;
  }
  return ctx.createPattern(deckNoiseCanvas, 'repeat');
}

function drawDarkDeckFinish(
  ctx: CanvasRenderingContext2D, deckWidth: number, deckHeight: number, rim: string,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, deckWidth, deckHeight, 15);
  ctx.clip();
  // 四周内阴影：上/下/左/右四条向内的暗角渐变，压出底板厚度。
  const edgeY = Math.min(26, deckHeight * 0.14);
  const edgeX = Math.min(22, deckWidth * 0.03);
  const topShade = ctx.createLinearGradient(0, 0, 0, edgeY);
  topShade.addColorStop(0, 'rgba(0,0,0,0.62)');
  topShade.addColorStop(0.45, 'rgba(0,0,0,0.26)');
  topShade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topShade;
  ctx.fillRect(0, 0, deckWidth, edgeY);
  const bottomShade = ctx.createLinearGradient(0, deckHeight, 0, deckHeight - edgeY * 0.8);
  bottomShade.addColorStop(0, 'rgba(0,0,0,0.5)');
  bottomShade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, deckHeight - edgeY * 0.8, deckWidth, edgeY * 0.8);
  const leftShade = ctx.createLinearGradient(0, 0, edgeX, 0);
  leftShade.addColorStop(0, 'rgba(0,0,0,0.5)');
  leftShade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftShade;
  ctx.fillRect(0, 0, edgeX, deckHeight);
  const rightShade = ctx.createLinearGradient(deckWidth, 0, deckWidth - edgeX, 0);
  rightShade.addColorStop(0, 'rgba(0,0,0,0.5)');
  rightShade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rightShade;
  ctx.fillRect(deckWidth - edgeX, 0, edgeX, deckHeight);
  // 顶部一条极细的暖色反射，暗示金属拉丝的受光面。
  const topRim = ctx.createLinearGradient(0, 0, 0, 9);
  topRim.addColorStop(0, rim);
  topRim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topRim;
  ctx.fillRect(6, 0, deckWidth - 12, 9);
  // 细噪点：低透明黑白颗粒，打散纯色渐变里的色带。
  const noise = deckNoisePattern(ctx);
  if (noise) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = noise;
    ctx.fillRect(0, 0, deckWidth, deckHeight);
    ctx.restore();
  }
  // 内描边：1.4px 的暖色反光沿圆角内侧走一圈。
  ctx.beginPath();
  ctx.roundRect(1.4, 1.4, deckWidth - 2.8, deckHeight - 2.8, 13.6);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

export function keyboardDeckBounds(layout: KeyboardLayout = defaultKeyboardLayout) {
  const { deckWidth, deckHeight, projection } = layouts[layout];
  const topLeft = projection.transformPoint({ x: 0, y: 0 });
  const bottomRight = projection.transformPoint({ x: deckWidth, y: deckHeight });
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  };
}

export function drawKeyboard(
  ctx: CanvasRenderingContext2D, pressDepths: ReadonlyMap<KeyPlacement, number>, character: keyof typeof palettes,
  devicesFacePet: boolean, layout: KeyboardLayout = defaultKeyboardLayout,
  background: KeyboardBackground | null = null, style: KeyboardStyle = 'classic',
): void {
  const { deckWidth, deckHeight, projection, positions } = layouts[layout];
  const palette = paletteFor(character, style);
  ctx.save();
  ctx.transform(projection.a, projection.b, projection.c, projection.d, projection.e, projection.f);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = palette.ink;

  // 整块键盘落在桌面上的投影，舞台缩放后仍保持柔和边缘。
  ctx.save();
  ctx.shadowColor = 'rgba(18,10,14,0.34)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 10;
  roundedBox(ctx, 2, 10, deckWidth - 4, deckHeight - 2, 15, 'rgba(20,12,16,0.18)', 0);
  ctx.restore();

  if (usesGlow(style)) {
    ctx.save();
    ctx.shadowColor = palette.primary.released;
    ctx.shadowBlur = 26;
    roundedBox(ctx, 0, 6, deckWidth, deckHeight, 15, palette.frame, 3.6);
    ctx.restore();
  } else {
    roundedBox(ctx, 0, 6, deckWidth, deckHeight, 15, palette.frame, 3.6);
  }
  // 深色系给侧透底板加一条更亮的顶沿，避免整块像一块黑塑料。
  if (DARK_STYLES.has(style)) {
    roundedBox(ctx, 0, 0, deckWidth, deckHeight, 15, 'rgba(255,255,255,0.10)', 0.8);
  }
  roundedBox(ctx, 0, 0, deckWidth, deckHeight, 15, palette.deck, 3.2);
  if (OPAQUE_DARK_STYLES.has(style)) {
    drawDarkDeckFinish(
      ctx, deckWidth, deckHeight,
      style === 'black_gold' ? 'rgba(255,214,118,0.34)' : 'rgba(196,214,236,0.24)',
    );
  }

  if (background) {
    const image = background.image as CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
    const iw = image.naturalWidth || image.width || 0;
    const ih = image.naturalHeight || image.height || 0;
    if (iw > 0 && ih > 0) {
      const mode = background.mode ?? 'tile';
      const zoom = Math.max(1, Math.min(2.5, background.zoom ?? 1));
      const scale = mode === 'tile'
        ? (deckHeight / ih) * zoom
        : Math.max(deckWidth / iw, deckHeight / ih) * zoom;
      const drawWidth = iw * scale;
      const drawHeight = ih * scale;
      const focusX = Math.max(0, Math.min(1, background.focusX ?? 0.5));
      const focusY = Math.max(0, Math.min(1, background.focusY ?? 0.55));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, deckWidth, deckHeight, 15);
      ctx.clip();
      ctx.globalAlpha = 0.98;
      if (mode === 'tile') {
        // 键盘面板比插画更宽：按高度等比缩放后横向重复，保证双主角完整可见且无白边。
        const copies = Math.ceil(deckWidth / drawWidth) + 1;
        const overflow = Math.max(0, copies * drawWidth - deckWidth);
        const startX = -overflow * focusX;
        for (let i = 0; i < copies; i += 1) {
          ctx.drawImage(image, startX + i * drawWidth, (deckHeight - drawHeight) * focusY, drawWidth, drawHeight);
        }
      } else {
        ctx.drawImage(
          image,
          (deckWidth - drawWidth) * focusX,
          (deckHeight - drawHeight) * focusY,
          drawWidth,
          drawHeight,
        );
      }
      // 轻微奶油蒙层，让键帽和字始终有对比。
      ctx.globalAlpha = usesGlow(style) ? 0.02 : 0.06;
      ctx.fillStyle = '#FFF7EC';
      ctx.fillRect(0, 0, deckWidth, deckHeight);
      ctx.restore();
    }
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const key of positions) {
    drawKeycap(
      ctx, key, keyPosition(key, devicesFacePet), palette, pressDepths.get(key) ?? 0, devicesFacePet,
      !!background || usesGlow(style), style,
    );
  }

  if (usesGlow(style)) {
    // 底边灯带，做成参考图里的侧透氛围光。
    ctx.save();
    const glow = ctx.createLinearGradient(0, deckHeight - 12, 0, deckHeight + 2);
    glow.addColorStop(0, 'rgba(0,0,0,0)');
    glow.addColorStop(0.55, palette.primary.released);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = glow;
    ctx.fillRect(8, deckHeight - 12, deckWidth - 16, 14);
    ctx.restore();
  }

  ctx.restore();
}
