// v1.34.0 键鼠舞台纯计算核心：不依赖 DOM / Canvas，可在 Node 下直接跑单元测试
// （tests via `node --test redice_web/tests/stageFxCore.test.mjs`）。
// 目的是把投影连击、长按拖尾、视线缓动与帧率闸门的判定规则从绘制代码里拆出来，
// 让「连击上限 / 拖尾衰减 / 贴合键盘面 / 30 fps 上限 / 隐藏暂停」都能被自动断言。

/** 屏幕上同时存在的投影键帽上限（与 RedIce 原版 maxProjections 一致）。 */
export const MAX_PROJECTIONS = 6;
/** 同一按键连击时最多叠加的层数。 */
export const MAX_COMBO_STACK = 3;
/** 同键两次按下间隔小于该值视为连击，沿用同一枚投影并叠层。 */
export const COMBO_WINDOW_MS = 460;
/** 单枚投影的基础浮起/消散时长。 */
export const PROJECTION_MS = 890;
/** 长按光锥从基础长度拉满到最长所需时间。 */
export const HOLD_RAMP_MS = 520;
/** 松键后拖尾余辉的渐隐时长。 */
export const TRAIL_FADE_MS = 360;
/** 帧率闸门：两帧之间的最小间隔（约 30 fps 上限）。 */
export const FRAME_MIN_MS = 30;
/** 舞台窗口隐藏时的停顿：恢复可见后第一帧立即绘制，不吃旧的帧间隔。 */
export const FRAME_TARGET_FPS = 30;

export interface ProjectionMeta {
  code: string;
  startedAt: number;
  stack: number;
  holding: boolean;
  heldSince: number | null;
  releasedAt: number | null;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * 连击判定：同一按键在 COMBO_WINDOW_MS 内再次按下（或仍在按住时松开后又按下）
 * 时沿用旧投影并叠一层，层数封顶 MAX_COMBO_STACK；否则返回 1 表示新建。
 *
 * previous 为同一按键最近一枚投影的时间信息（没有则传 null）。
 */
export function nextComboStack(
  previous: { startedAt: number; stack: number; releasedAt: number | null } | null,
  now: number,
): number {
  if (!previous) return 1;
  const age = now - previous.startedAt;
  if (age < 0 || age >= COMBO_WINDOW_MS) return 1;
  return clamp(previous.stack + 1, 1, MAX_COMBO_STACK);
}

/** 长按进度：0 → 1（缓出），用于拉长光锥与拖尾。 */
export function holdRamp(heldMs: number): number {
  if (!Number.isFinite(heldMs) || heldMs <= 0) return 0;
  const t = clamp(heldMs / HOLD_RAMP_MS, 0, 1);
  return 1 - (1 - t) ** 3;
}

/** 松键后的拖尾余辉强度：1 → 0（线性渐隐）。 */
export function trailStrength(releasedAt: number | null, now: number): number {
  if (releasedAt === null) return 1;
  const elapsed = now - releasedAt;
  if (elapsed <= 0) return 1;
  if (elapsed >= TRAIL_FADE_MS) return 0;
  return 1 - elapsed / TRAIL_FADE_MS;
}

/** 投影的过期时间：按住时不过期；松键后多保留一段拖尾渐隐。 */
export function projectionExpiresAt(p: ProjectionMeta): number {
  if (p.holding) return Number.POSITIVE_INFINITY;
  return p.startedAt + PROJECTION_MS + (p.releasedAt !== null ? TRAIL_FADE_MS : 0);
}

/**
 * 键盘投影面的「上」方向（单位向量）。
 * `depthAngle` 取自 vendor keyboard.ts 的 keyboardDepthAngle（键盘深度轴相对屏幕竖直方向的倾角，
 * 由 skewMatrix 的 c/d 分量算出，所有配列共用同一透视）。光锥和浮起键帽都沿这个方向走，
 * 所以会随键盘透视一起倾斜，而不是永远贴着屏幕竖直向上。
 */
export function upVectorForDepthAngle(depthAngle: number): { x: number; y: number } {
  return { x: Math.sin(depthAngle), y: -Math.cos(depthAngle) };
}

/** 画布旋转角：旋转后局部坐标的 -y 轴正好对准键盘平面的「上」方向。 */
export function canvasAngleForDepth(depthAngle: number): number {
  return depthAngle;
}

export interface GazeState {
  x: number;
  y: number;
}

/**
 * 视线缓动：把 -1..1 的目标单位圆限幅，按时间常数做指数缓动，
 * 并限制最大角速度（每秒最多 7 个单位），指针在屏幕上瞬移时头部也不会猛甩。
 * active=false（待机/互动/穿透/退场）时视线用更快的速度回正到 0。
 */
export function stepGaze(
  current: GazeState,
  target: GazeState | null,
  sampled: boolean,
  dt: number,
  active: boolean,
): GazeState {
  const step = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
  let tx = 0;
  let ty = 0;
  if (sampled && active && target) {
    const len = Math.hypot(target.x, target.y);
    const scale = len > 1 ? 1 / len : 1;
    tx = clamp(target.x * scale, -1, 1);
    ty = clamp(target.y * scale, -1, 1);
  }
  const rate = active ? 8.5 : 6.0;
  const k = 1 - Math.exp(-rate * step);
  let nx = current.x + (tx - current.x) * k;
  let ny = current.y + (ty - current.y) * k;
  const maxStep = 7 * step;
  const moved = Math.hypot(nx - current.x, ny - current.y);
  if (moved > maxStep && moved > 0) {
    nx = current.x + (nx - current.x) * (maxStep / moved);
    ny = current.y + (ny - current.y) * (maxStep / moved);
  }
  return { x: clamp(nx, -1, 1), y: clamp(ny, -1, 1) };
}

/** 把平滑后的视线单位坐标换成角色眼珠/头部位移（像素，左右 ±3.2、上下 ±2.2）。 */
export function gazePixels(state: GazeState): { x: number; y: number } {
  return { x: state.x * 3.2, y: state.y * 2.2 };
}

/**
 * 帧率闸门 / 隐藏暂停：
 * - 窗口隐藏（hidden=true）时不绘制，也不更新时间戳；
 * - 可见时两帧至少间隔 FRAME_MIN_MS（30 fps 上限）；
 * - 恢复可见后的第一帧（lastAt<0）立即放行。
 * 返回 { draw, nextAt }，调用方在 draw=true 时把 lastAt 更新为 nextAt。
 */
export function allocateFrame(
  now: number,
  lastAt: number,
  hidden: boolean,
  minInterval = FRAME_MIN_MS,
): { draw: boolean; nextAt: number } {
  if (hidden) return { draw: false, nextAt: lastAt };
  if (lastAt < 0 || now - lastAt >= minInterval) return { draw: true, nextAt: now };
  return { draw: false, nextAt: lastAt };
}