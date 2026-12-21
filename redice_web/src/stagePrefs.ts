import type { KeyboardLayout } from '../vendor/redice/src/keyboard';

export type StageAccessoryModel = 'off' | 'airpodsMax' | 'earPods' | 'beihaiBear';

export interface StagePrefs {
  layout: KeyboardLayout;
  reverse: boolean;
  enabled: boolean;
  response: boolean;
  gameMode: boolean;
  clickThrough: boolean;
  scale: number;
  /** v1.35.0-dev：常驻耳机配饰型号；off 表示平时不戴、听歌律动时自动戴 BearPods Max。 */
  accessoryModel: StageAccessoryModel;
  /** 配饰配色 id（空串 = 按角色取默认色）：BearPods Max 6 色 / 北海巨熊 4 色。 */
  accessoryColor: string;
  /** 检测到系统正在播放音乐时自动进入听歌律动。 */
  autoMusic: boolean;
}

type RemoteStageConfig = Partial<StagePrefs>;
type RemoteStageUi = {
  clickThrough?: boolean;
  scale?: number;
  /** v1.25.5：宿主下发的退出请求（毫秒时间戳），舞台读到新值先播退场再退出。 */
  exitRequest?: number;
};

const CACHE_KEY = 'redice.stagePrefs';
const DEFAULT_PREFS: StagePrefs = {
  layout: '87', reverse: false, enabled: false, response: false,
  gameMode: false, clickThrough: false, scale: 1,
  accessoryModel: 'off', accessoryColor: '', autoMusic: true,
};
const ACCESSORY_MODELS: readonly StageAccessoryModel[] = ['off', 'airpodsMax', 'earPods', 'beihaiBear'];
// 固定档位用于一键切换；滑块/数字输入允许 20%–150% 的连续值。
export const STAGE_SCALES = [0.2, 0.35, 0.5, 0.75, 1, 1.5] as const;
export const STAGE_SCALE_MIN = 0.2;
export const STAGE_SCALE_MAX = 1.5;

function tauriInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> | null {
  const invoke = (window as any).__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return null;
  try {
    return invoke(command, args) as Promise<T>;
  } catch {
    return null;
  }
}

export function clampScale(value: unknown, fallback = 1): number {
  const scale = Number(value);
  if (!Number.isFinite(scale)) return fallback;
  return Math.round(Math.max(STAGE_SCALE_MIN, Math.min(STAGE_SCALE_MAX, scale)) * 100) / 100;
}

function normalize(parsed: Partial<StagePrefs>, fallback = DEFAULT_PREFS): StagePrefs {
  return {
    layout: (['60', '87', '98', '104', '108'].includes(String(parsed.layout))
      ? parsed.layout : fallback.layout) as KeyboardLayout,
    reverse: Boolean(parsed.reverse ?? fallback.reverse),
    enabled: parsed.enabled ?? fallback.enabled,
    response: Boolean(parsed.response ?? fallback.response),
    gameMode: Boolean(parsed.gameMode ?? fallback.gameMode),
    clickThrough: Boolean(parsed.clickThrough ?? fallback.clickThrough),
    scale: clampScale(parsed.scale ?? fallback.scale),
    accessoryModel: ACCESSORY_MODELS.includes(parsed.accessoryModel as StageAccessoryModel)
      ? parsed.accessoryModel as StageAccessoryModel : fallback.accessoryModel,
    accessoryColor: typeof parsed.accessoryColor === 'string' ? parsed.accessoryColor : fallback.accessoryColor,
    autoMusic: Boolean(parsed.autoMusic ?? fallback.autoMusic),
  };
}

export function cachedStagePrefs(): StagePrefs {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    return normalize(JSON.parse(raw) as Partial<StagePrefs>);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function loadStagePrefs(): Promise<StagePrefs> {
  const cached = cachedStagePrefs();
  const configInvoke = tauriInvoke<RemoteStageConfig>('stage_config');
  const uiInvoke = tauriInvoke<RemoteStageUi>('stage_ui');
  if (!configInvoke) return cached;
  try {
    const [remote, ui] = await Promise.all([
      configInvoke,
      uiInvoke ?? Promise.resolve(null),
    ]);
    const next = normalize({
      ...cached,
      ...(remote ?? {}),
      clickThrough: ui?.clickThrough ?? cached.clickThrough,
      scale: ui?.scale ?? cached.scale,
    }, cached);
    localStorage.setItem(CACHE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return cached;
  }
}

export async function saveStagePrefs(next: StagePrefs, uiScale = next.scale): Promise<void> {
  localStorage.setItem(CACHE_KEY, JSON.stringify(next));
  const configInvoke = tauriInvoke<void>('write_stage_config', { prefs: next });
  const uiInvoke = tauriInvoke<RemoteStageUi>('set_stage_ui', {
    clickThrough: next.clickThrough,
    scale: uiScale,
  });
  const pending: Array<Promise<unknown>> = [];
  if (configInvoke) pending.push(configInvoke);
  if (uiInvoke) pending.push(uiInvoke);
  if (!pending.length) return;
  try {
    await Promise.allSettled(pending);
  } catch {
    // 舞台仍按本地缓存生效；配置写失败不打断输入。
  }
}
