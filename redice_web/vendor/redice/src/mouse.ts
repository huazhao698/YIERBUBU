import { clamp, mix, smoothStep } from './drawUtils';
import { defaultKeyboardLayout, keyboardDepthAngle, type KeyboardLayout } from './keyboard';

export interface MousePosition {
  x: number;
  y: number;
}

export type MouseButton = 'left' | 'right' | 'middle';
export type MouseFinish = 'classic' | 'frosted' | 'neon' | 'jelly' | 'metal'
  | 'candy' | 'carbon' | 'pearl';
export type MouseTone = 'rose' | 'mint' | 'cocoa' | 'caramel' | 'lavender' | 'cyan' | 'lime' | 'gold'
  | 'peach' | 'berry' | 'sakura' | 'ocean' | 'matcha';

const mouseTones: Record<MouseTone, {
  ink: string; side: string; top: string; pressed: string; wheel: string; wheelPressed: string; glow: string;
}> = {
  peach: { ink: '#6E3A2E', side: '#f0a493', top: '#ffd3c8', pressed: '#e08e7d', wheel: '#fffaf6', wheelPressed: '#f6a78e', glow: '#ff9c8e' },
  berry: { ink: '#5C2433', side: '#c85a78', top: '#f5b7c6', pressed: '#d47d96', wheel: '#fff6f9', wheelPressed: '#ef8fa8', glow: '#e35d7c' },
  sakura: { ink: '#6B3A4A', side: '#eaa9be', top: '#ffe0ea', pressed: '#f0a8be', wheel: '#fffafc', wheelPressed: '#ffa8c4', glow: '#ff9ec4' },
  ocean: { ink: '#254858', side: '#6fb9d1', top: '#c9eef8', pressed: '#93d3e5', wheel: '#f5fcff', wheelPressed: '#8fdcf2', glow: '#55cdf0' },
  matcha: { ink: '#38492D', side: '#8fba7a', top: '#d7ecc8', pressed: '#b2d79f', wheel: '#fbfff5', wheelPressed: '#c3e3ac', glow: '#8cc77a' },
  rose: { ink: '#58342c', side: '#dc8ea4', top: '#ffc6d5', pressed: '#eb9eb4', wheel: '#fffdf6', wheelPressed: '#f29eb6', glow: '#f28ca8' },
  mint: { ink: '#3f302a', side: '#a5c9c8', top: '#cde5e3', pressed: '#9cc3c2', wheel: '#fffdf6', wheelPressed: '#f4c27d', glow: '#79c2c3' },
  cocoa: { ink: '#5A3024', side: '#B8844E', top: '#F4DFC8', pressed: '#C48D53', wheel: '#FFF7EC', wheelPressed: '#DDB9A6', glow: '#C48D53' },
  caramel: { ink: '#4A2618', side: '#A86A32', top: '#F0C48C', pressed: '#B07A3E', wheel: '#FFF8E8', wheelPressed: '#E2A25E', glow: '#E2A25E' },
  lavender: { ink: '#3F3357', side: '#b6a3d8', top: '#e1d6f7', pressed: '#c1aae6', wheel: '#fffaff', wheelPressed: '#cbb8ef', glow: '#a98be8' },
  cyan: { ink: '#21414a', side: '#7cc8d3', top: '#c7f1f6', pressed: '#95dbe3', wheel: '#f6feff', wheelPressed: '#9fe6ef', glow: '#55d3e2' },
  lime: { ink: '#33422a', side: '#a9cc82', top: '#def4c4', pressed: '#bce09a', wheel: '#fbfff2', wheelPressed: '#c7e9a5', glow: '#9bd45f' },
  gold: { ink: '#4a3917', side: '#c9a85d', top: '#f7e8ba', pressed: '#d9bd7a', wheel: '#fffdf2', wheelPressed: '#e2c889', glow: '#eac55c' },
};

export type MouseButtonDepths = Readonly<Record<MouseButton, number>>;

export interface MouseClickEffect {
  button: MouseButton;
  x: number;
  y: number;
  startedAt: number;
  driftX: number;
}

export const emptyMouseButtonDepths: MouseButtonDepths = {
  left: 0,
  right: 0,
  middle: 0,
};

const mouseClickEffectDurationMs = 600;
const maxMouseClickEffects = 8;

export const mouseHome: Readonly<MousePosition> = { x: 86, y: 395 };

const mouseHomeXByLayout: Record<KeyboardLayout, number> = {
  '60': 74,
  '87': 64,
  '98': 60,
  '104': 51,
  '108': 51,
};

export function mouseHomeFor(layout: KeyboardLayout = defaultKeyboardLayout): Readonly<MousePosition> {
  return { x: mouseHomeXByLayout[layout], y: mouseHome.y };
}

const ink = '#58342c';
const body = new Path2D(`
  M 0 -30 C -15 -30 -20 -20 -20 -6
  L -20 9 C -20 23 -12 30 0 30
  C 12 30 20 23 20 9 L 20 -6 C 20 -20 15 -30 0 -30 Z
`);
const buttons = new Path2D('M -19 -5 Q 0 -8 19 -5 M 0 -30 V -24 M 0 -12 V -7');
// 按键区域与分界曲线精确对齐，在鼠标主体裁剪内绘制按下高亮。
const leftButtonRegion = new Path2D('M -22 -32 L 0 -32 L 0 -6.5 Q -9.5 -6.5 -19 -5 L -22 -5 Z');
const rightButtonRegion = new Path2D('M 0 -32 L 22 -32 L 22 -5 L 19 -5 Q 9.5 -6.5 0 -6.5 Z');

const restGripLocal: Record<'normal' | 'reversed', Readonly<MousePosition>> = {
  // 正常移动时手落在鼠标下半部分靠近中间的掌托区域；反向时同步落在掌托一侧，不再压到前端按键。
  normal: { x: 5.5, y: 5.5 },
  reversed: { x: -3.5, y: 6.0 },
};

const buttonVisualLocal: Record<MouseButton, Readonly<MousePosition>> = {
  left: { x: -10, y: -17 },
  middle: { x: 0, y: -18 },
  right: { x: 10, y: -17 },
};

const buttonPressLocal: Record<MouseButton, Readonly<MousePosition>> = {
  left: { x: -15, y: -13 },
  middle: { x: 0, y: -17 },
  right: { x: 15, y: -13 },
};

const buttonNudgeWeight = 0.28;

const buttonLabels: Record<MouseButton, string> = {
  left: 'LMB',
  right: 'RMB',
  middle: 'MMB',
};

interface ClickEffectStyle {
  fill: string;
  side: string;
  ring: string;
  spark: string;
}

const clickEffectStyles: Record<'pink' | 'teal', Record<MouseButton, ClickEffectStyle>> = {
  pink: {
    left: { fill: '#ffd1df', side: '#e79db3', ring: '#f28ca8', spark: '#ff9eb8' },
    right: { fill: '#c8eceb', side: '#8ec7c7', ring: '#79c2c3', spark: '#8fd5d6' },
    middle: { fill: '#fce3b4', side: '#dfb574', ring: '#e8b363', spark: '#f2c47d' },
  },
  teal: {
    left: { fill: '#ffe0b3', side: '#dda96b', ring: '#e8a85c', spark: '#f6bc76' },
    right: { fill: '#c8eceb', side: '#8ec7c7', ring: '#79c2c3', spark: '#8fd5d6' },
    middle: { fill: '#fff1b3', side: '#dec46b', ring: '#e0c05a', spark: '#efd271' },
  },
};

function mouseAngle(devicesFacePet: boolean): number {
  return devicesFacePet ? Math.PI + keyboardDepthAngle : 0.12;
}

function mouseLocalToScene(
  position: MousePosition, localX: number, localY: number, devicesFacePet: boolean,
): MousePosition {
  const angle = mouseAngle(devicesFacePet);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: position.x + localX * cos - localY * sin,
    y: position.y + localX * sin + localY * cos,
  };
}

function mouseButtonPoint(
  position: MousePosition, button: MouseButton, devicesFacePet: boolean,
): MousePosition {
  const local = buttonVisualLocal[button];
  return mouseLocalToScene(position, local.x, local.y, devicesFacePet);
}

export function mouseGripPoint(
  position: MousePosition,
  devicesFacePet = false,
  pressed: MouseButtonDepths = emptyMouseButtonDepths,
): MousePosition {
  const rest = devicesFacePet ? restGripLocal.reversed : restGripLocal.normal;
  let localX = rest.x;
  let localY = rest.y;
  const total = pressed.left + pressed.middle + pressed.right;
  if (total > 0) {
    const targetX = (
      pressed.left * buttonPressLocal.left.x
      + pressed.middle * buttonPressLocal.middle.x
      + pressed.right * buttonPressLocal.right.x
    ) / total;
    const targetY = (
      pressed.left * buttonPressLocal.left.y
      + pressed.middle * buttonPressLocal.middle.y
      + pressed.right * buttonPressLocal.right.y
    ) / total;
    const weight = Math.min(1, total) * buttonNudgeWeight;
    localX = mix(rest.x, targetX, weight);
    localY = mix(rest.y, targetY, weight);
  }
  return mouseLocalToScene(position, localX, localY, devicesFacePet);
}

export function addMouseClickEffect(
  effects: MouseClickEffect[],
  button: MouseButton,
  position: MousePosition,
  devicesFacePet: boolean,
  now = performance.now(),
): void {
  const origin = mouseButtonPoint(position, button, devicesFacePet);
  const sideBias = button === 'middle' ? 0 : Math.sign(origin.x - position.x) * 5;
  const recentSameButton = effects.filter(effect => effect.button === button && now - effect.startedAt < 220).length;
  const jitter = recentSameButton === 0 ? 0 : (recentSameButton % 2 === 1 ? -1 : 1) * 4;
  if (effects.length >= maxMouseClickEffects) effects.shift();
  effects.push({
    button,
    x: origin.x,
    y: origin.y,
    startedAt: now,
    driftX: sideBias + jitter,
  });
}

export function drawMouse(
  ctx: CanvasRenderingContext2D,
  position: MousePosition,
  pink: boolean,
  devicesFacePet: boolean,
  pressed: MouseButtonDepths = emptyMouseButtonDepths,
  finish: MouseFinish = 'classic',
  tone: MouseTone = pink ? 'rose' : 'mint',
): void {
  const shell = mouseTones[tone];
  const neon = finish === 'neon';
  const jelly = finish === 'jelly';
  const metal = finish === 'metal';
  const candy = finish === 'candy';
  const carbon = finish === 'carbon';
  const pearl = finish === 'pearl';
  const stroke = carbon ? '#C9CFD6' : (neon ? '#F3DDEA' : (metal ? 'rgba(255,255,255,0.55)' : shell.ink));
  const sideColor = carbon ? '#14171A' : (neon ? 'rgba(36,24,33,0.58)' : (jelly ? `${shell.side}cc` : shell.side));
  const topColor = carbon ? '#2C3036' : (neon ? 'rgba(58,22,40,0.48)' : (jelly ? `${shell.top}d9` : shell.top));
  const pressedColor = carbon ? '#1A1D21' : (neon ? 'rgba(108,24,68,0.82)' : shell.pressed);
  const wheelColor = carbon ? '#3D434B' : (neon ? '#2A1A24' : shell.wheel);

  ctx.save();
  ctx.translate(position.x, position.y);
  ctx.rotate(mouseAngle(devicesFacePet));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.8;
  ctx.globalAlpha = finish === 'frosted' ? 0.94 : (neon || jelly ? 0.96 : 1);

  // 鼠标反向后，底壳仍向画面下方偏移。
  const sideOffset = devicesFacePet ? -3 : 3;
  ctx.translate(0, sideOffset);
  ctx.fillStyle = sideColor;
  ctx.fill(body);
  ctx.stroke(body);
  ctx.translate(0, -sideOffset);
  if (neon) {
    ctx.save();
    ctx.shadowColor = shell.glow;
    ctx.shadowBlur = 12;
    ctx.fillStyle = topColor;
    ctx.fill(body);
    ctx.restore();
  } else if (metal) {
    ctx.save();
    const sheen = ctx.createLinearGradient(-20, -30, 20, 30);
    sheen.addColorStop(0, '#f7f8fa');
    sheen.addColorStop(0.42, shell.top);
    sheen.addColorStop(1, shell.side);
    ctx.fillStyle = sheen;
    ctx.fill(body);
    ctx.restore();
  } else if (pearl) {
    ctx.save();
    const sheen = ctx.createLinearGradient(-20, -30, 22, 30);
    sheen.addColorStop(0, '#ffffff');
    sheen.addColorStop(0.38, shell.top);
    sheen.addColorStop(0.72, shell.side);
    sheen.addColorStop(1, shell.glow);
    ctx.fillStyle = sheen;
    ctx.fill(body);
    ctx.restore();
  } else if (candy) {
    ctx.save();
    const sheen = ctx.createLinearGradient(0, -30, 0, 30);
    sheen.addColorStop(0, '#ffffff');
    sheen.addColorStop(0.30, shell.top);
    sheen.addColorStop(0.75, shell.side);
    sheen.addColorStop(1, shell.glow);
    ctx.fillStyle = sheen;
    ctx.fill(body);
    ctx.restore();
  } else {
    ctx.fillStyle = topColor;
    ctx.fill(body);
  }

  if (finish === 'frosted' || jelly || metal || candy || pearl || carbon) {
    ctx.save();
    ctx.clip(body);
    if (carbon) {
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1;
      for (let i = -40; i <= 40; i += 6) {
        ctx.beginPath();
        ctx.moveTo(i, -34);
        ctx.lineTo(i + 26, 34);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i + 26, -34);
        ctx.lineTo(i, 34);
        ctx.stroke();
      }
    }
    const sheen = ctx.createLinearGradient(-18, -30, 16, 12);
    sheen.addColorStop(0, jelly || candy ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.42)');
    sheen.addColorStop(0.55, metal || pearl ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.08)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-24, -34, 48, 44);
    if (candy || pearl) {
      ctx.fillStyle = candy ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(-8, -18, 7, 10, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (jelly || pearl) {
      ctx.globalAlpha *= 0.7;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.2;
      ctx.stroke(body);
    }
    ctx.restore();
  }

  if (pressed.left > 0.01 || pressed.right > 0.01) {
    ctx.save();
    ctx.clip(body);
    ctx.fillStyle = pressedColor;
    const baseAlpha = ctx.globalAlpha;
    if (pressed.left > 0.01) {
      ctx.globalAlpha = baseAlpha * clamp(pressed.left, 0, 1);
      ctx.fill(leftButtonRegion);
    }
    if (pressed.right > 0.01) {
      ctx.globalAlpha = baseAlpha * clamp(pressed.right, 0, 1);
      ctx.fill(rightButtonRegion);
    }
    ctx.restore();
  }

  ctx.stroke(body);

  ctx.lineWidth = 1.6;
  ctx.strokeStyle = neon ? 'rgba(255,240,248,0.72)' : shell.ink;
  ctx.stroke(buttons);
  const wheelPress = clamp(pressed.middle, 0, 1);
  ctx.save();
  ctx.translate(0, -18);
  const wheelScale = mix(1, 0.9, wheelPress);
  ctx.scale(wheelScale, wheelScale);
  ctx.beginPath();
  ctx.roundRect(-3, -6, 6, 12, 3);
  ctx.fillStyle = wheelColor;
  ctx.fill();
  if (wheelPress > 0.01) {
    ctx.save();
    ctx.globalAlpha *= wheelPress;
    ctx.fillStyle = neon ? shell.glow : shell.wheelPressed;
    ctx.fill();
    ctx.restore();
  }
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

export function drawMouseClickEffects(
  ctx: CanvasRenderingContext2D,
  effects: MouseClickEffect[],
  pink: boolean,
  now: number,
  sceneWidth = 600,
): void {
  while (effects.length && now >= effects[0].startedAt + mouseClickEffectDurationMs) {
    effects.shift();
  }
  if (!effects.length) return;

  const palette = pink ? clickEffectStyles.pink : clickEffectStyles.teal;
  const badgeInk = pink ? '#58342c' : '#48241c';

  // 先画所有波纹和星芒，再画浮起标签，确保文字清晰不被遮挡。
  for (const effect of effects) {
    const age = Math.max(0, now - effect.startedAt);
    const rippleDuration = 340;
    if (age >= rippleDuration) continue;
    const t = age / rippleDuration;
    const ease = 1 - (1 - t) ** 3;
    const style = palette[effect.button];

    ctx.save();
    ctx.translate(effect.x, effect.y);
    ctx.lineCap = 'round';

    if (age < 170) {
      const flash = 1 - age / 170;
      ctx.globalAlpha = 0.85 * flash;
      ctx.fillStyle = '#fffdf6';
      ctx.beginPath();
      ctx.arc(0, 0, mix(2.5, 6.5, 1 - flash), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 0.92 * (1 - t);
    ctx.strokeStyle = style.ring;
    ctx.lineWidth = mix(2.6, 0.8, ease);
    ctx.beginPath();
    ctx.arc(0, 0, mix(4.5, 21, ease), 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.65 * (1 - t);
    ctx.strokeStyle = '#fffdf6';
    ctx.lineWidth = mix(1.5, 0.6, ease);
    ctx.beginPath();
    ctx.arc(0, 0, mix(3, 13.5, ease), 0, Math.PI * 2);
    ctx.stroke();

    // 四向小星芒
    ctx.globalAlpha = 0.92 * (1 - t);
    ctx.strokeStyle = style.spark;
    ctx.lineWidth = mix(2.1, 0.8, ease);
    const inner = mix(6, 15, ease);
    const outer = mix(10.5, 23, ease);
    const baseAngle = effect.button === 'left' ? -Math.PI * 0.72
      : effect.button === 'right' ? -Math.PI * 0.28 : -Math.PI * 0.5;
    for (let index = 0; index < 4; index++) {
      const angle = baseAngle + index * (Math.PI / 2);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      ctx.beginPath();
      ctx.moveTo(cos * inner, sin * inner);
      ctx.lineTo(cos * outer, sin * outer);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const effect of effects) {
    const age = Math.max(0, now - effect.startedAt);
    const t = clamp(age / mouseClickEffectDurationMs, 0, 1);
    const style = palette[effect.button];
    const alpha = t < 0.12
      ? smoothStep(t / 0.12)
      : t < 0.6
        ? 1
        : 1 - smoothStep((t - 0.6) / 0.4);
    if (alpha <= 0.01) continue;

    const scale = t < 0.16
      ? mix(0.72, 1.09, smoothStep(t / 0.16))
      : t < 0.34
        ? mix(1.09, 1, smoothStep((t - 0.16) / 0.18))
        : mix(1, 0.96, (t - 0.34) / 0.66);
    const rise = 32 * (1 - (1 - t) ** 2.4);
    const drift = effect.driftX * (1 - (1 - t) ** 2);
    const badgeWidth = 36;
    const badgeHeight = 18;
    const badgeX = clamp(effect.x + drift, badgeWidth / 2 + 6, sceneWidth - badgeWidth / 2 - 6);
    const badgeY = Math.max(badgeHeight / 2 + 6, effect.y - 12 - rise);

    ctx.save();
    ctx.translate(badgeX, badgeY);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.lineJoin = 'round';

    const left = -badgeWidth / 2;
    const top = -badgeHeight / 2;
    const radius = 6;
    const lip = 2.4;

    ctx.beginPath();
    ctx.roundRect(left, top + lip, badgeWidth, badgeHeight, radius);
    ctx.save();
    ctx.shadowColor = style.ring;
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = style.side;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = badgeInk;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.roundRect(left, top, badgeWidth, badgeHeight, radius);
    ctx.fillStyle = style.fill;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(left + 6, top + 2.6);
    ctx.lineTo(left + badgeWidth - 6, top + 2.6);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.fillStyle = badgeInk;
    ctx.font = '800 10px system-ui, "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(buttonLabels[effect.button], 0, 0.7);
    ctx.restore();
  }
}
