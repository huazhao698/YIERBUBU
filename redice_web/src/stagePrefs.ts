import type { KeyboardLayout } from '../vendor/redice/src/keyboard';

export type StageAccessoryModel = 'off' | 'airpodsMax' | 'earPods' | 'beihaiBear';
export type StageCharacterName = '一二' | '布布';

export interface StageAccessoryChoice {
  model: StageAccessoryModel;
  color: string;
}

export interface StageRestReminder {
  enabled: boolean;
  minutes: number;
  condition: 'noFishing' | 'interval';
}

export interface StagePrefs {
  layout: KeyboardLayout;
  reverse: boolean;
  enabled: boolean;
  response: boolean;
  gameMode: boolean;
  clickThrough: boolean;
  scale: number;
  /** 旧版全局配饰字段（保留用于向后兼容与 UI 当前角色回写）；实际按角色读取 accessories。 */
  accessoryModel: StageAccessoryModel;
  /** 旧版全局配色 id（空串 = 按角色取默认色）。 */
  accessoryColor: string;
  /** v1.36.0：一二 / 布布分别记住自己的配饰型号与配色。 */
  accessories?: Record<StageCharacterName, StageAccessoryChoice>;
  /** 检测到系统正在播放音乐且戴着耳机时自动进入听歌律动。 */
  autoMusic: boolean;
  /** v1.36.0：省电模式——常规 30fps、待机 15fps、深睡 8fps（默认 60 / 45 / 15）。 */
  powerSaving: boolean;
  /** v1.37.2：对齐上游「久坐休息提醒」（默认关闭，20–90 分钟可调）。 */
  restReminder: StageRestReminder;
}

type RemoteStageConfig = Partial<StagePrefs>;
type RemoteStageUi = {
  clickThrough?: boolean;
  scale?: number;
  /** v1.25.5：宿主下发的退出请求（毫秒时间戳），舞台读到新值先播退场再退出。 */
  exitRequest?: number;
};

const CACHE_KEY = 'redice.stagePrefs';
const DEFAULT_ACCESSORY: StageAccessoryChoice = { model: 'off', color: '' };
export const REST_REMINDER_MINUTES = [20, 30, 45, 60, 90] as const;
export const DEFAULT_REST_REMINDER: StageRestReminder = {
  enabled: false, minutes: 30, condition: 'noFishing',
};
const DEFAULT_PREFS: StagePrefs = {
  layout: '87', reverse: false, enabled: false, response: false,
  gameMode: false, clickThrough: false, scale: 1,
  accessoryModel: 'off', accessoryColor: '', autoMusic: true, powerSaving: false,
  accessories: { '一二': { ...DEFAULT_ACCESSORY }, '布布': { ...DEFAULT_ACCESSORY } },
  restReminder: { ...DEFAULT_REST_REMINDER },
};
const ACCESSORY_MODELS: readonly StageAccessoryModel[] = ['off', 'airpodsMax', 'earPods', 'beihaiBear'];
const STAGE_CHARACTERS: readonly StageCharacterName[] = ['一二', '布布'];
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

function normalizeAccessoryChoice(
  raw: Partial<StageAccessoryChoice> | undefined, fallback: StageAccessoryChoice,
): StageAccessoryChoice {
  return {
    model: ACCESSORY_MODELS.includes(raw?.model as StageAccessoryModel)
      ? raw!.model as StageAccessoryModel : fallback.model,
    color: typeof raw?.color === 'string' ? raw.color : fallback.color,
  };
}

/** 读取指定角色的配饰（新字段优先；旧配置没有 accessories 时迁移旧全局值给两只共用）。 */
export function accessoryFor(prefs: StagePrefs, character: StageCharacterName): StageAccessoryChoice {
  const mapped = prefs.accessories?.[character];
  if (mapped) {
    return {
      model: ACCESSORY_MODELS.includes(mapped.model) ? mapped.model : 'off',
      color: typeof mapped.color === 'string' ? mapped.color : '',
    };
  }
  return {
    model: ACCESSORY_MODELS.includes(prefs.accessoryModel) ? prefs.accessoryModel : 'off',
    color: typeof prefs.accessoryColor === 'string' ? prefs.accessoryColor : '',
  };
}

function normalize(parsed: Partial<StagePrefs>, fallback = DEFAULT_PREFS): StagePrefs {
  const legacyModel = ACCESSORY_MODELS.includes(parsed.accessoryModel as StageAccessoryModel)
    ? parsed.accessoryModel as StageAccessoryModel : fallback.accessoryModel;
  const legacyColor = typeof parsed.accessoryColor === 'string' ? parsed.accessoryColor : fallback.accessoryColor;
  const legacyChoice: StageAccessoryChoice = { model: legacyModel, color: legacyColor };
  const rawAccessories = parsed.accessories as Partial<Record<StageCharacterName, Partial<StageAccessoryChoice>>> | undefined;
  const accessories = {} as Record<StageCharacterName, StageAccessoryChoice>;
  for (const name of STAGE_CHARACTERS) {
    const base = fallback.accessories?.[name] ?? legacyChoice;
    accessories[name] = normalizeAccessoryChoice(rawAccessories?.[name], base);
  }
  return {
    layout: (['60', '87', '98', '104', '108'].includes(String(parsed.layout))
      ? parsed.layout : fallback.layout) as KeyboardLayout,
    reverse: Boolean(parsed.reverse ?? fallback.reverse),
    enabled: parsed.enabled ?? fallback.enabled,
    response: Boolean(parsed.response ?? fallback.response),
    gameMode: Boolean(parsed.gameMode ?? fallback.gameMode),
    clickThrough: Boolean(parsed.clickThrough ?? fallback.clickThrough),
    scale: clampScale(parsed.scale ?? fallback.scale),
    accessoryModel: legacyModel,
    accessoryColor: legacyColor,
    accessories,
    autoMusic: Boolean(parsed.autoMusic ?? fallback.autoMusic),
    powerSaving: Boolean(parsed.powerSaving ?? fallback.powerSaving),
    restReminder: normalizeRestReminder(parsed.restReminder, fallback.restReminder),
  };
}

function normalizeRestReminder(
  raw: Partial<StageRestReminder> | undefined,
  fallback: StageRestReminder = DEFAULT_REST_REMINDER,
): StageRestReminder {
  const minutes = Number(raw?.minutes ?? fallback.minutes);
  const condition = raw?.condition === 'interval' || raw?.condition === 'noFishing'
    ? raw.condition : fallback.condition;
  return {
    enabled: Boolean(raw?.enabled ?? fallback.enabled),
    minutes: (REST_REMINDER_MINUTES as readonly number[]).includes(minutes)
      ? minutes
      : Math.round(Math.max(5, Math.min(180, Number.isFinite(minutes) ? minutes : fallback.minutes))),
    condition,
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
