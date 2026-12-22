import type { KeyboardStyle } from '../vendor/redice/src/keyboard';
import type { MouseFinish, MouseTone } from '../vendor/redice/src/mouse';

export type BackgroundMode = 'tile' | 'cover';

export interface KeyboardLook {
  style: KeyboardStyle;
  mode: BackgroundMode;
  focusX: number;
  focusY: number;
  zoom: number;
}

export interface MouseLook {
  finish: MouseFinish;
  tone: MouseTone | 'auto';
}

export interface LookSettings {
  keyboard: KeyboardLook;
  mouse: MouseLook;
}

export const KEYBOARD_STYLE_LABELS: Record<KeyboardStyle, string> = {
  classic: '经典实色',
  crystal: '冰晶透明',
  neon: '霓虹侧透',
  neon_rose: '霓虹粉紫',
  neon_cyan: '霓虹青蓝',
  sakura: '樱花果冻',
  stealth: '暗夜金属',
  retro: '复古灰白',
  minimal: '极简纯白',
  milk_tea: '奶茶布丁',
  ocean: '海盐冰蓝',
  matcha: '抹茶奶绿',
  grape: '葡萄汽水',
  strawberry: '草莓牛奶',
  sunset: '落日橘粉',
  black_gold: '黑金限定',
};

export const MOUSE_FINISH_LABELS: Record<MouseFinish, string> = {
  classic: '经典磨砂',
  frosted: '半透冰感',
  neon: '霓虹光效',
  jelly: '果冻透光',
  metal: '金属拉丝',
  candy: '糖果亮面',
  carbon: '碳纤维',
  pearl: '珠光贝母',
};

export const MOUSE_TONE_LABELS: Record<MouseTone | 'auto', string> = {
  auto: '跟随角色',
  rose: '一二粉',
  mint: '布布青',
  cocoa: '奶咖',
  caramel: '焦糖',
  lavender: '薰衣草',
  cyan: '薄荷青',
  lime: '青柠',
  gold: '香槟金',
  peach: '蜜桃粉',
  berry: '莓果红',
  sakura: '樱花粉',
  ocean: '海盐蓝',
  matcha: '抹茶绿',
};

export const defaultLook: LookSettings = {
  keyboard: { style: 'crystal', mode: 'tile', focusX: 0.5, focusY: 0.55, zoom: 1 },
  mouse: { finish: 'classic', tone: 'auto' },
};

export const LOOK_KEY = 'redice.look';

function clamp01(value: unknown, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
}

export function readLook(): LookSettings {
  try {
    const raw = localStorage.getItem(LOOK_KEY);
    if (!raw) return structuredClone(defaultLook);
    const parsed = JSON.parse(raw) as Partial<LookSettings>;
    const keyboard = (parsed.keyboard ?? {}) as Partial<KeyboardLook>;
    const mouse = (parsed.mouse ?? {}) as Partial<MouseLook>;
    return {
      keyboard: {
        style: (['classic', 'crystal', 'neon', 'neon_rose', 'neon_cyan', 'sakura',
          'stealth', 'retro', 'minimal', 'milk_tea', 'ocean', 'matcha', 'grape',
          'strawberry', 'sunset', 'black_gold'] as const).includes(keyboard.style as KeyboardStyle)
          ? keyboard.style as KeyboardStyle : defaultLook.keyboard.style,
        mode: keyboard.mode === 'cover' ? 'cover' : 'tile',
        focusX: clamp01(keyboard.focusX, defaultLook.keyboard.focusX),
        focusY: clamp01(keyboard.focusY, defaultLook.keyboard.focusY),
        zoom: Math.max(1, Math.min(2.5, Number(keyboard.zoom) || 1)),
      },
      mouse: {
        finish: (['classic', 'frosted', 'neon', 'jelly', 'metal', 'candy', 'carbon', 'pearl'] as const).includes(mouse.finish as MouseFinish)
          ? mouse.finish as MouseFinish : defaultLook.mouse.finish,
        tone: (['auto', 'rose', 'mint', 'cocoa', 'caramel', 'lavender', 'cyan', 'lime', 'gold',
          'peach', 'berry', 'sakura', 'ocean', 'matcha'] as const).includes(mouse.tone as MouseTone)
          ? mouse.tone as MouseTone : defaultLook.mouse.tone,
      },
    };
  } catch {
    return structuredClone(defaultLook);
  }
}

export function writeLook(next: LookSettings): void {
  localStorage.setItem(LOOK_KEY, JSON.stringify(next));
}
