// v1.34.0 舞台按键投影增强层（在 RedIce 原版键帽投影之上叠加，vendor 目录保持原样可对照）：
//  ① 长按渐变拖尾：按住期间光锥沿键盘平面拉长、亮度提升；松键后余辉拖尾在 360ms 内渐隐；
//  ② 连击堆叠：同一按键 460ms 内连击沿用同一枚投影并叠层（上限 3 层），叠影沿键盘面错开；
//  ③ 贴合键盘面：光锥轴线与浮起方向沿键盘投影的深度轴倾斜（keyboardDepthAngle），不再死板贴屏幕竖直向上。
import { scene, type Character } from '../vendor/redice/src/bearScene';
import {
  createKeycapProjection, keyboardDepthAngle, type KeyPlacement, type KeyboardLayout, type KeyboardStyle,
} from '../vendor/redice/src/keyboard';
import {
  MAX_COMBO_STACK, MAX_PROJECTIONS, PROJECTION_MS,
  canvasAngleForDepth, holdRamp, nextComboStack, projectionExpiresAt, trailStrength, upVectorForDepthAngle,
} from './stageFxCore';

export interface StageKeyProjection {
  code: string;
  key: KeyPlacement;
  cap: ReturnType<typeof createKeycapProjection>;
  beam: string;
  shadow: string;
  startedAt: number;
  /** 连击叠层数：1 = 单层，最大 MAX_COMBO_STACK。 */
  stack: number;
  /** 当前是否按住（由 syncStageHeld 每帧同步）。 */
  holding: boolean;
  heldSince: number | null;
  releasedAt: number | null;
}

function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

export function clearStageKeyProjections(projections: StageKeyProjection[]): void {
  for (const projection of projections) releaseCanvas(projection.cap.canvas);
  projections.length = 0;
}

export function addStageKeyProjection(
  projections: StageKeyProjection[],
  key: KeyPlacement,
  character: Character,
  devicesFacePet: boolean,
  layout: KeyboardLayout,
  style: KeyboardStyle,
  now = performance.now(),
): StageKeyProjection {
  // 连击：同一按键在窗口内再次按下时沿用旧投影并叠层，不额外占用投影名额。
  for (let i = projections.length - 1; i >= 0; i -= 1) {
    const previous = projections[i];
    if (previous.code !== key.code) continue;
    const stack = nextComboStack(
      { startedAt: previous.startedAt, stack: previous.stack, releasedAt: previous.releasedAt }, now,
    );
    if (stack > 1) {
      previous.stack = stack;
      previous.startedAt = now;
      previous.releasedAt = null;
      previous.holding = true;
      previous.heldSince = now;
      return previous;
    }
    break;
  }
  const cap = createKeycapProjection(key, character, devicesFacePet, layout, style);
  if (projections.length >= MAX_PROJECTIONS) releaseCanvas(projections.shift()?.cap.canvas);
  const created: StageKeyProjection = {
    code: key.code,
    key,
    cap,
    // 光锥与投影键帽统一取当前键盘皮肤 primary 色。
    beam: cap.light.released,
    shadow: cap.light.pressed,
    startedAt: now,
    stack: 1,
    holding: false,
    heldSince: null,
    releasedAt: null,
  };
  projections.push(created);
  return created;
}

/** 每帧把「当前按住的键码」同步进投影：新按住的开始计长按，松开的记下松键时刻进入拖尾。 */
export function syncStageHeld(
  projections: StageKeyProjection[], heldCodes: Iterable<string>, now: number,
): void {
  const held = heldCodes instanceof Set ? heldCodes : new Set(heldCodes);
  for (const projection of projections) {
    if (held.has(projection.code)) {
      if (!projection.holding) {
        projection.holding = true;
        projection.heldSince = projection.releasedAt !== null ? now : projection.startedAt;
        projection.releasedAt = null;
      }
    } else if (projection.holding) {
      projection.holding = false;
      projection.releasedAt = now;
      projection.heldSince = null;
    }
  }
}

export interface StageFxSummary {
  projectionCount: number;
  holdingCount: number;
  maxStack: number;
  lastProjection: { key: string; beam: string; shadow: string; stack: number; holding: boolean } | null;
}

export function summarizeProjections(projections: StageKeyProjection[]): StageFxSummary {
  let holdingCount = 0;
  let maxStack = 0;
  for (const projection of projections) {
    if (projection.holding) holdingCount += 1;
    if (projection.stack > maxStack) maxStack = projection.stack;
  }
  const last = projections[projections.length - 1];
  return {
    projectionCount: projections.length,
    holdingCount,
    maxStack: Math.min(MAX_COMBO_STACK, maxStack),
    lastProjection: last
      ? { key: last.code, beam: last.beam, shadow: last.shadow, stack: last.stack, holding: last.holding }
      : null,
  };
}

function interpolate(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

function fade(progress: number, peakAt: number, peak: number): number {
  return progress < peakAt
    ? peak * progress / peakAt
    : peak * (1 - progress) / (1 - peakAt);
}

/** 把 #rgb / #rrggbb / rgb() / rgba() 转成指定透明度的 rgba，用于渐变尾端淡出到同色透明。 */
export function colorWithAlpha(color: string, alpha: number): string {
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(color);
  if (rgb) return `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${alpha})`;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const raw = hex[1];
    const full = raw.length === 3 ? raw.split('').map(ch => ch + ch).join('') : raw;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return alpha <= 0 ? 'rgba(0,0,0,0)' : color;
}

function lightCone(
  ctx: CanvasRenderingContext2D, width: number, height: number, bottomWidth: number, color: string, tip: string,
): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, -height);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.42, color);
  gradient.addColorStop(1, tip);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(-bottomWidth / 2, 0);
  ctx.lineTo(-width / 2, -height);
  ctx.lineTo(width / 2, -height);
  ctx.lineTo(bottomWidth / 2, 0);
  ctx.closePath();
  ctx.fill();
}

interface ProjectionPhase {
  age: number;
  progress: number;
  opening: number;
  ramp: number;
  trail: number;
  alpha: number;
  holding: boolean;
  released: boolean;
}

function phaseOf(projection: StageKeyProjection, now: number): ProjectionPhase {
  const age = Math.max(0, now - projection.startedAt);
  const progress = Math.min(1, age / PROJECTION_MS);
  const holdAge = projection.heldSince !== null ? Math.max(0, now - projection.heldSince) : 0;
  const ramp = projection.holding ? holdRamp(holdAge) : 0;
  const released = projection.releasedAt !== null;
  const trail = released ? trailStrength(projection.releasedAt, now) : 1;
  const alpha = projection.holding
    ? 0.95
    : (released ? 0.95 * trail : fade(progress, 0.2, 0.95));
  return {
    age,
    progress,
    opening: Math.min(1, progress / 0.54),
    ramp,
    trail,
    alpha,
    holding: projection.holding,
    released,
  };
}

function drawBeam(
  ctx: CanvasRenderingContext2D, projection: StageKeyProjection, phase: ProjectionPhase, angle: number,
): void {
  if (phase.alpha <= 0.002) return;
  // 长按：光锥逐渐拉长到约 1.95 倍；松键：拖尾段落沿键盘面继续延伸后淡出。
  const stretch = 1 + phase.ramp * 0.95 + (phase.released ? phase.trail * 0.3 : 0);
  const width = scene.width * (0.078 + projection.key.width * 0.00065) * interpolate(0.32, 1, phase.opening);
  const height = scene.width * 0.11 * interpolate(0.05, 1, phase.opening) * stretch;
  ctx.save();
  ctx.translate(projection.cap.center.x, projection.cap.center.y);
  // 旋转到键盘平面：局部 -y 轴 = 键盘深度轴的「上」方向。
  ctx.rotate(angle);
  ctx.globalAlpha = phase.alpha;
  ctx.shadowColor = projection.shadow;
  ctx.shadowBlur = 5 + phase.ramp * 4;
  lightCone(ctx, width, height, width * 0.12, projection.beam, colorWithAlpha(projection.beam, 0));
  lightCone(ctx, width * 0.46, height, width * 0.06, '#fff', 'rgba(255,255,255,0)');

  // 渐变拖尾：一条更窄更长、由亮到透明渐变的光带。
  const tailAlpha = phase.holding ? 0.3 + phase.ramp * 0.42 : 0.66 * phase.trail;
  if (tailAlpha > 0.01) {
    const tailHeight = height * (phase.holding ? 1.1 + phase.ramp * 0.9 : 1.35 + phase.trail * 0.5);
    const tailGradient = ctx.createLinearGradient(0, 0, 0, -tailHeight);
    tailGradient.addColorStop(0, colorWithAlpha(projection.shadow, 0.95));
    tailGradient.addColorStop(0.32, colorWithAlpha(projection.beam, 0.78));
    tailGradient.addColorStop(1, colorWithAlpha(projection.beam, 0));
    ctx.save();
    ctx.globalAlpha = Math.min(1, tailAlpha);
    ctx.fillStyle = tailGradient;
    ctx.beginPath();
    ctx.moveTo(-width * 0.16, 0);
    ctx.lineTo(-width * 0.055, -tailHeight);
    ctx.lineTo(width * 0.055, -tailHeight);
    ctx.lineTo(width * 0.16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 连击叠层：每多一层，在光锥根部叠一圈更宽的半弧，直观区分 1/2/3 连击。
  for (let layer = 1; layer < projection.stack; layer += 1) {
    ctx.save();
    ctx.globalAlpha = phase.alpha * Math.max(0.14, 0.5 - layer * 0.13);
    ctx.strokeStyle = projection.shadow;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(
      0, 0,
      scene.width * (0.018 + 0.013 * layer),
      scene.width * (0.0065 + 0.0042 * layer),
      0, Math.PI, 2 * Math.PI,
    );
    ctx.stroke();
    ctx.restore();
  }

  if (phase.age < 530 || phase.holding) {
    ctx.globalAlpha = phase.alpha * (phase.holding ? 0.9 : 1 - phase.age / 530);
    ctx.fillStyle = projection.beam;
    ctx.beginPath();
    ctx.ellipse(0, 0, scene.width * 0.018, scene.width * 0.0065, 0, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

function drawCap(
  ctx: CanvasRenderingContext2D, projection: StageKeyProjection, phase: ProjectionPhase, angle: number, now: number,
): void {
  if (phase.alpha <= 0.002) return;
  const settled = phase.holding || phase.released;
  const movement = settled ? 1 : 1 - (1 - phase.progress) ** 3;
  const scale = interpolate(1, projection.key.code === 'Space' ? 1.35 : 1.8, movement) * (1 + phase.ramp * 0.05);
  const width = projection.cap.width * scale;
  const height = width * projection.cap.canvas.height / projection.cap.canvas.width;
  const holdAge = projection.heldSince !== null ? Math.max(0, now - projection.heldSince) : 0;
  const bob = phase.holding ? Math.sin(holdAge * 0.011) * scene.width * 0.0035 * phase.ramp : 0;
  const lift = scene.width * 0.1 * movement + scene.width * 0.02 * phase.ramp + bob;
  // 键帽图本身已带键盘透视，不再旋转；只让「浮起」沿键盘平面倾斜的「上」方向走。
  const up = upVectorForDepthAngle(angle);
  const capAlpha = phase.holding ? 0.92 : (phase.released ? 0.87 * phase.trail : phase.alpha * 0.92);
  ctx.save();
  // 连击叠影：多出来的层沿键盘面往上错开，越靠后越淡越小。
  for (let layer = projection.stack - 1; layer >= 1; layer -= 1) {
    const ghostWidth = width * (1 - 0.07 * layer);
    const ghostHeight = height * (1 - 0.07 * layer);
    const ghostLift = lift + layer * scene.width * 0.013;
    ctx.save();
    ctx.globalAlpha = capAlpha * Math.max(0.1, 0.36 - 0.08 * layer);
    ctx.shadowColor = projection.shadow;
    ctx.shadowBlur = 2;
    ctx.drawImage(
      projection.cap.canvas,
      projection.cap.center.x + up.x * ghostLift - ghostWidth / 2,
      projection.cap.center.y + up.y * ghostLift - ghostHeight / 2,
      ghostWidth, ghostHeight,
    );
    ctx.restore();
  }
  ctx.globalAlpha = capAlpha;
  ctx.shadowColor = projection.shadow;
  ctx.shadowBlur = 2 + phase.ramp * 3;
  ctx.drawImage(
    projection.cap.canvas,
    projection.cap.center.x + up.x * lift - width / 2,
    projection.cap.center.y + up.y * lift - height / 2,
    width, height,
  );
  ctx.restore();
}

export function drawStageKeyProjections(
  ctx: CanvasRenderingContext2D, projections: StageKeyProjection[], now: number,
  depthAngle = keyboardDepthAngle,
): void {
  for (let i = projections.length - 1; i >= 0; i -= 1) {
    if (now >= projectionExpiresAt(projections[i])) {
      releaseCanvas(projections[i].cap.canvas);
      projections.splice(i, 1);
    }
  }
  const angle = canvasAngleForDepth(depthAngle);
  // 先画所有光锥与拖尾，再画浮起的键帽（与 RedIce 原版层次一致）。
  for (const projection of projections) {
    drawBeam(ctx, projection, phaseOf(projection, now), angle);
  }
  for (const projection of projections) {
    drawCap(ctx, projection, phaseOf(projection, now), angle, now);
  }
}