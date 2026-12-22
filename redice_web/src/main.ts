import {
  drawBearScene, drawSceneChair, pawTelemetry, scene, type Character, type HeadHitArea, type HeadRubMotion, type PawMotion,
  type Workstation,
} from '../vendor/redice/src/bearScene';
import { drawEntrance, entranceMs } from '../vendor/redice/src/entrance';
import { drawExit, exitMs, releaseExitBuffer } from '../vendor/redice/src/exit';
// v1.37.1：从 RedIce007/YIERBUBU 上游回补的矢量换班交接动画（离席、两跳入场、击掌、走回座位）。
import { characterSwitchMs, drawCharacterSwitch } from '../vendor/redice/src/characterSwitch';
import {
  addStageKeyProjection, clearStageKeyProjections, drawStageKeyProjections, summarizeProjections,
  syncStageHeld, type StageKeyProjection,
} from './projectionFx';
import {
  FRAME_MIN_MS, FRAME_TARGET_FPS, allocateFrame, gazePixels, stepGaze, type GazeState,
} from './stageFxCore';
import { drawFishingFrame } from '../vendor/redice/src/fishing';
import { fishingChairMotion, fishingEnterMs, fishingHandoff } from '../vendor/redice/src/fishingChairMotion';
import { drawCheekRubFrame } from '../vendor/redice/src/cheekRub';
import { cheekRubDurationMs, cheekRubExitDuration } from '../vendor/redice/src/cheekRubMotion';
import { drawStretchFrame } from '../vendor/redice/src/stretch';
import { stretchChairMotion, stretchDurationMs } from '../vendor/redice/src/stretchMotion';
import { drawMakeupFrame } from '../vendor/redice/src/makeup';
import { makeupDurationMs } from '../vendor/redice/src/makeupMotion';
import { nosePickDurationMs, nosePickNextFrameIn } from '../vendor/redice/src/nosePick';
import { smoothStep } from '../vendor/redice/src/drawUtils';
import {
  keyForCode, keyHand, keyPoint, keyboardFxColors, type Facing, type KeyboardLayout,
} from '../vendor/redice/src/keyboard';
import type { MouseFinish, MouseTone } from '../vendor/redice/src/mouse';
import {
  emptyMouseButtonDepths, mouseGripPoint, mouseHome,
  type MouseButtonDepths, type MousePosition,
} from '../vendor/redice/src/mouse';
import { bootstrapKeyboardSkin } from './petUi';
import { builtinSkins } from './skins';
import {
  readLook, writeLook, type KeyboardLook, type LookSettings, type MouseLook,
} from './look';
import {
  cachedStagePrefs, accessoryFor, loadStagePrefs, saveStagePrefs, type StagePrefs, type StageCharacterName,
} from './stagePrefs';
import {
  bobaDurationMs, deepSleepIdleMs, deskIdleExitPoseAt, deskIdleFrameMs,
  deskIdlePoseAt, idleDelayMs, isLateNight, shortIdleCooldownMs, shortIdleMaxMs,
  shortIdleMinMs, shortIdleTriggerChance, teaDurationMs, type DeskIdlePose, type IdleKind,
} from '../vendor/redice/src/idleActions';
import { noodleDurationMs } from '../vendor/redice/src/noodle';
import { drumstickDurationMs } from '../vendor/redice/src/drumstick';
import { cookieDurationMs } from '../vendor/redice/src/cookie';
import { colaDurationMs } from '../vendor/redice/src/cola';
import { whistleDurationMs } from '../vendor/redice/src/whistle';
// v1.35.0-dev：从 RedIce007/YIERBUBU 上游回补的「矢量叠叠乐」「耳机配饰」「听歌律动」。
import { drawHeadStackFrame } from '../vendor/redice/src/headStack';
import {
  earPodsFallMs, headphoneFlightMs, headStackDurationMs, headStackExitPoseAt, headStackPoseAt,
  type HeadStackPose,
} from '../vendor/redice/src/headStackMotion';
import { MusicMotion, musicPose, type MusicPose } from '../vendor/redice/src/musicMotion';
import {
  EARPODS_MODEL_ID, resolveAirPodsMaxColor, resolveBeihaiBearColor,
  type HeadphoneModel, type OverEarColor, type WornHeadphones,
} from '../vendor/redice/src/accessories';
// v1.36.0：完整耳机佩戴状态机、戴摘过渡帧、60fps/省电渲染节奏（对齐上游 RedIce007/YIERBUBU）。
import {
  HeadphoneController, actionRequiresHeadphonesOff, type FrameHeadphonesState,
} from '../vendor/redice/src/headphoneState';
import {
  drawEarPodsTransitionFrame, drawOverEarTransitionFrame,
} from '../vendor/redice/src/headphones';
import { MotionCadence, idleInterval } from '../vendor/redice/src/renderCadence';
// v1.37.2：对齐 RedIce007/YIERBUBU 最新提交「可配置久坐休息提醒」。
import {
  drawRestReminderButton, drawRestReminderTitle, positionRestReminderButton,
  restReminderButtonDelayMs, restReminderResponseMs, restReminderSceneOffset,
} from '../vendor/redice/src/restReminder';

let skinImage: HTMLImageElement | null = null;
let look: LookSettings = readLook();
let skinLook: KeyboardLook = structuredClone(look.keyboard);
let mouseFinish: MouseFinish = look.mouse.finish;
let mouseTone: MouseTone | 'auto' = look.mouse.tone;
let stagePrefs: StagePrefs = cachedStagePrefs();
let layout: KeyboardLayout = stagePrefs.layout;
let devicesFacePet = stagePrefs.reverse;
let stageEnabled = stagePrefs.enabled;

// v1.37.2：可配置久坐休息提醒（对齐 RedIce007 最新提交）。
type RestReminderState =
  | { phase: 'waiting' }
  | { phase: 'rubbing'; startedAt: number; respondBy: number | null }
  | { phase: 'closing'; rubbingElapsedMs: number; stretch: boolean }
  | { phase: 'stretching' };
let restReminderState: RestReminderState | null = null;
let restDueAt = Infinity;
const restButton = typeof document !== 'undefined'
  ? document.querySelector<HTMLButtonElement>('#rest-reminder-acknowledge')
  : null;
if (restButton) positionRestReminderButton(restButton);

export function applyKeyboardSkin(url: string | null, keyboard = skinLook): Promise<void> {
  return new Promise(resolve => {
    if (!url) {
      skinImage = null;
      resolve();
      return;
    }
    const image = new Image();
    image.onload = () => {
      skinImage = image;
      skinLook = structuredClone(keyboard);
      resolve();
    };
    image.onerror = () => resolve();
    image.src = url;
  });
}

function applyMouseLook(mouse: MouseLook): void {
  mouseFinish = mouse.finish;
  mouseTone = mouse.tone;
}

export function applyLook(next: LookSettings): void {
  const previousStyle = skinLook.style;
  look = structuredClone(next);
  skinLook = structuredClone(next.keyboard);
  applyMouseLook(next.mouse);
  writeLook(look);
  if (skinLook.style !== previousStyle) clearStageKeyProjections(canvasProjections);
}

export function applyStagePrefs(next: StagePrefs, persist = true): void {
  const previousPowerSaving = stagePrefs.powerSaving;
  const previousRest = stagePrefs.restReminder;
  stagePrefs = { ...next, restReminder: { ...next.restReminder }, accessories: next.accessories ? { ...next.accessories } : undefined };
  layout = stagePrefs.layout;
  devicesFacePet = stagePrefs.reverse;
  stageEnabled = stagePrefs.enabled;
  if (stageScale !== stagePrefs.scale) {
    stageScale = stagePrefs.scale;
    resizeStageCanvas();
  }
  if (!stageEnabled || !stagePrefs.response || stagePrefs.gameMode) window.petResetInput?.();
  if (stagePrefs.gameMode) {
    activeIdle = null;
    idleExit = null;
    pendingSleep = false;
  }
  if (previousPowerSaving !== stagePrefs.powerSaving) {
    cadence.reset();
    stopMusicMonitor();
  }
  if (previousRest.enabled !== stagePrefs.restReminder.enabled
    || previousRest.minutes !== stagePrefs.restReminder.minutes
    || previousRest.condition !== stagePrefs.restReminder.condition) {
    const now = performance.now();
    if (!stagePrefs.restReminder.enabled && restReminderState) {
      if (restReminderState.phase === 'rubbing') dismissRestReminder(now, false);
      else finishRestReminder(now);
    } else {
      restartRestTimer(now);
    }
  }
  syncHeadphonePreferences(performance.now(), false);
  syncMusicMonitor();
  if (persist) {
    lastStageWriteAt = Date.now();
    void saveStagePrefs(stagePrefs, stagePrefs.scale);
  }
}

type HeadphoneConfig = {
  enabled: boolean;
  model: HeadphoneModel;
  color: OverEarColor | null;
};

function currentCharacterName(): Character {
  return state.character ?? '一二';
}

function headphoneConfigFor(character: Character): HeadphoneConfig {
  const choice = accessoryFor(stagePrefs, character as StageCharacterName);
  const userEnabled = choice.model !== 'off';
  // v1.37.2：默认配饰为 off 时，检测到系统播放音乐/手动开启听歌律动也会临时戴上
  // AirPods Max，但不改写用户持久化的配饰配置；音乐停止后自动摘回。
  const requested = userEnabled || musicHeadphonesWanted();
  const model = (userEnabled ? choice.model : 'airpodsMax') as HeadphoneModel;
  return {
    enabled: requested,
    model,
    color: userEnabled ? (choice.color || null) as OverEarColor | null : null,
  };
}

function isHiddenNow(): boolean {
  return hiddenPaused || (typeof document !== 'undefined' && document.hidden);
}

function isHeadphonePutOnBlocked(now: number): boolean {
  return isHiddenNow() || entranceStartedAt !== null || activeIdle !== null || idleExit !== null
    || characterSwitch !== null || selectedCharacter !== (state.character ?? '一二')
    || exitStartedAt !== null || rubMotionActive(now) > 0.01 || pendingSleep;
}

function syncHeadphonePreferences(now: number, initial: boolean): void {
  const config = headphoneConfigFor(currentCharacterName());
  const previousModel = headphones.configuredModel;
  const wasDesired = headphones.desired;
  headphones.configuredModel = config.model;
  headphones.configuredColor = config.color;
  if (initial) {
    headphones.initFromPreference(config.enabled, now, isHeadphonePutOnBlocked(now), config.color, config.model);
    return;
  }
  const modelChanged = previousModel !== config.model;
  // 偏好变化不能在等待下一个动作的过渡中抢占 pending；setDesired 内部会保留排队动作。
  if (config.enabled !== wasDesired || (config.enabled && modelChanged)) {
    setHeadphonesEnabled(config.enabled, now);
  }
}

function setHeadphonesEnabled(enabled: boolean, now: number): void {
  if (exitStartedAt !== null) {
    headphones.desired = enabled;
    return;
  }
  if (activeIdle && actionRequiresHeadphonesOff(activeIdle.kind)) {
    headphones.desired = enabled;
    headphones.pausedForBlocker = enabled;
    return;
  }
  // 玩手机等不需要摘耳机的动作被新偏好打断：回到坐姿后按新配置戴/摘。
  if (activeIdle && !actionRequiresHeadphonesOff(activeIdle.kind)) {
    activeIdle = null;
    idleExit = null;
  }
  const blockedNow = isHeadphonePutOnBlocked(now);
  if (!blockedNow) resetHandsSoft();
  headphones.setDesired(enabled, now, blockedNow);
  cadence.input();
}

function headphoneWornFromFrame(character: Character, stateFrame: FrameHeadphonesState | null): WornHeadphones {
  if (!stateFrame) return null;
  if (stateFrame.model === EARPODS_MODEL_ID) return EARPODS_MODEL_ID;
  if (stateFrame.model === 'beihaiBear') return resolveBeihaiBearColor(character, stateFrame.color ?? null);
  return resolveAirPodsMaxColor(character, stateFrame.color ?? null);
}

type PetState = {
  character?: Character;
  facing?: Facing;
  keys?: string[];
  leftKey?: string | null;
  rightKey?: string | null;
  leftPress?: number;
  rightPress?: number;
  mouse?: MousePosition;
  mouseButtons?: MouseButtonDepths;
  mouseLeft?: boolean;
  mouseRight?: boolean;
  rub?: { x: number; y: number; amount: number };
};

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const ctx = canvas?.getContext('2d');
if (!canvas || !ctx) throw new Error('canvas 2d unavailable');

const state: PetState = {
  character: '一二',
  facing: 'center',
  keys: [],
  leftKey: null,
  rightKey: null,
  leftPress: 0,
  rightPress: 0,
  mouse: mouseHome,
  mouseButtons: emptyMouseButtonDepths,
  mouseLeft: false,
  mouseRight: false,
  rub: { x: 0, y: 0, amount: 0 },
};

type HandAnim = { aim: { x: number; y: number }; swing: number; pressDepth: number; mouseGrip: number };
const leftHand: HandAnim = { aim: { x: 0, y: 0 }, swing: 0, pressDepth: 0, mouseGrip: 0 };
const rightHand: HandAnim = { aim: { x: 0, y: 0 }, swing: 0, pressDepth: 0, mouseGrip: 0 };
// 手部有自己的上一帧时间：render() 会先刷新帧时间戳，若共用同一个，dt 恒为 0，
// 爪子就永远停在原位——键盘高亮照常亮、角色却不伸手。
let lastHandsAt = performance.now();
let stageScale = stagePrefs.scale;
let lastStageWriteAt = 0;
let rubStartedAt = -Infinity;
let wheelDir = 0;
let wheelShownUntil = 0;
const WHEEL_FX_MS = 520;
// v1.34.0：浮生鼠标侧键（后退 / 前进）反馈；宿主发 mouseButton back/forward 或窗口内 Mouse4/5 都会点亮。
const sideButtons = { back: false, forward: false };
const sideFxAt = { back: -Infinity, forward: -Infinity };
const SIDE_FX_MS = 420;
// v1.34.0：帧率闸门与隐藏暂停的运行时统计（自检 / petGetFx 可读）。
const frameStats = {
  drawn: 0,
  skippedForFps: 0,
  hiddenPauses: 0,
  lastFrameAt: -1,
  lastDrawnIntervalMs: 0,
};
let hiddenPaused = typeof document !== 'undefined' ? document.hidden : false;
const HEAD_RUB_MS = 1650;
let entranceStartedAt = performance.now();
// v1.37.1：selectedCharacter 是面板/宿主最后一次选择的目标，state.character 是当前画面上站着的角色。
// 两者不一致时由 updateCharacterSwitch 先摘耳机、再播完整换班动画，播完才让新角色接管舞台。
let selectedCharacter: Character = state.character ?? '一二';
let characterSwitch: { to: Character; startedAt: number } | null = null;
// v1.36.0：耳机完整佩戴状态机（戴/摘过渡、换型号先摘后戴、动作前自动摘、退场前摘下）。
const headphones = new HeadphoneController();
// 渲染节奏：常规 60fps / 省电 30fps；待机与深睡按 idleInterval 降频。
const cadence = new MotionCadence();
let renderScale = 1;
let lastHeadHit: HeadHitArea | null = null;
// v1.25.4：按键投影与「蹬桌下班」退场（v1.34.0 起投影改为 stageFxCore + projectionFx 增强层）。
const canvasProjections: StageKeyProjection[] = [];
let exitStartedAt: number | null = null;
let exitElapsedMs = 0;
let exitQuitRequested = false;
// v1.25.5：宿主（托盘/设置/全局快捷键）下发的退出请求也走退场动画。
let handledExitRequest = 0;
// v1.26.0：视线跟随。光标归一化坐标 → 平滑后的 gazeOffset。
// v1.34.0：目标先在单位圆内限幅，再按时间常数缓动 + 限速（见 stageFxCore.stepGaze），
// 不再与帧率绑定；待机/互动/穿透/退场时视线平滑回正。
let gazeTarget = { x: 0, y: 0 };
const gazeSmooth: GazeState = { x: 0, y: 0 };
let gazeSampled = false;
let lastGazeAt = performance.now();

// v1.36.0：听歌律动。musicOverride: null = 跟随系统播放检测；true/false = 菜单/互动手动开关。
const musicMotion = new MusicMotion();
let musicOverride: boolean | null = null;
let systemMusicPlaying = false;
let systemMusicAvailable = false;
let musicMonitoring = false;
let musicPollTimer = 0;
let musicPollBusy = false;
const MUSIC_POLL_MS = 350;
const MUSIC_AUTO_RELEASE_MS = 4_000;
const MUSIC_BRIDGE_URL = 'http://localhost:47321/music';
let musicLastPlayingAt = 0;

// 是否希望“因为听歌律动而拥有耳机”：手动开启优先；跟随系统时默认不依赖配饰选择，
// 由前端自动临时戴 AirPods Max，因此必须先持续轮询，而不是等戴上耳机后才开始轮询。
function musicHeadphonesWanted(now = performance.now()): boolean {
  if (musicOverride === true) return true;
  if (musicOverride === false) return false;
  if (!stagePrefs.autoMusic) return false;
  return systemMusicPlaying
    || (musicLastPlayingAt > 0 && now - musicLastPlayingAt < MUSIC_AUTO_RELEASE_MS);
}

async function pollMusicBridge(): Promise<void> {
  if (musicPollBusy) return;
  musicPollBusy = true;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 1200) : 0;
  try {
    const response = await fetch(MUSIC_BRIDGE_URL, { signal: controller?.signal, cache: 'no-store' });
    if (!response.ok) {
      systemMusicPlaying = false;
      systemMusicAvailable = false;
      return;
    }
    const data = await response.json() as { playing?: boolean; available?: boolean };
    systemMusicAvailable = data.available !== false;
    systemMusicPlaying = Boolean(data.playing);
    if (systemMusicPlaying) musicLastPlayingAt = performance.now();
  } catch {
    // 宿主未提供听歌桥（浏览器调试 / 非 Windows / 打包未带 winsdk）：视为未在播放，不影响手动开关。
    // 保留 musicLastPlayingAt，让短暂超时不会立刻触发摘耳机，超过宽限期再平滑摘回。
    systemMusicPlaying = false;
    systemMusicAvailable = false;
  } finally {
    if (timer) window.clearTimeout(timer);
    musicPollBusy = false;
    syncHeadphonePreferences(performance.now(), false);
    syncMusicMonitor();
  }
}

// 只要开启自动听歌且没有手动关闭/页面隐藏/退场，就保持轻量轮询（0.35s / 省电 1s），
// 这样默认配饰为 off 的用户也能在音乐开始的瞬间被检测到并临时戴上耳机。
function stopMusicMonitor(): void {
  musicMonitoring = false;
  if (musicPollTimer) {
    window.clearTimeout(musicPollTimer);
    musicPollTimer = 0;
  }
  systemMusicPlaying = false;
}

function startMusicMonitor(): void {
  if (musicMonitoring) return;
  musicMonitoring = true;
  const tick = async () => {
    musicPollTimer = 0;
    if (!musicMonitoring) return;
    await pollMusicBridge();
    if (!musicMonitoring) return;
    musicPollTimer = window.setTimeout(() => void tick(), stagePrefs.powerSaving ? 1000 : MUSIC_POLL_MS);
  };
  void tick();
}

function syncMusicMonitor(): void {
  const wanted = stagePrefs.autoMusic && musicOverride === null
    && !isHiddenNow() && exitStartedAt === null && stageEnabled;
  if (wanted) {
    startMusicMonitor();
  } else if (musicMonitoring) {
    stopMusicMonitor();
  }
}

function musicShouldPlay(): boolean {
  if (headphones.phase !== 'wearing' || !headphones.desired) return false;
  if (musicOverride !== null) return musicOverride;
  return stagePrefs.autoMusic && systemMusicPlaying && systemMusicAvailable;
}

// 当前真正戴在头上的耳机（含戴摘过渡完成后的常驻配饰）；没戴耳机时不摇摆。
function wornHeadphonesFor(character: Character): WornHeadphones {
  const hp = headphones.frameState();
  if (!hp || hp.kind !== 'wearing') return null;
  return headphoneWornFromFrame(character, hp);
}

function musicPoseNow(now: number, character: Character): { pose?: MusicPose; worn: WornHeadphones } {
  const worn = wornHeadphonesFor(character);
  const want = musicShouldPlay() && worn !== null;
  // 待机/互动/入场/退场期间不摇摆（与上游 canSway 门控一致），但节拍计时继续走，恢复时不跳相位。
  const canSway = want && !activeIdle && !idleExit && entranceStartedAt === null
    && characterSwitch === null && selectedCharacter === (state.character ?? '一二')
    && exitStartedAt === null && rubMotionActive(now) < 0.01;
  musicMotion.setActive(want, now);
  const amount = canSway ? musicMotion.amount(now) : 0;
  if (amount <= 0.001) return { worn };
  const keysHeld = state.keys?.length ?? 0;
  const typing = Math.min(1, keysHeld > 0 ? 1 : 0);
  const mouse = state.mouseLeft || state.mouseRight ? 1 : 0;
  return { worn, pose: musicPose(character, musicMotion.seconds(now), amount, typing, mouse, 0) };
}

function rubMotionActive(now: number): number {
  const elapsed = now - rubStartedAt;
  return elapsed >= 0 && elapsed < HEAD_RUB_MS ? 1 : 0;
}

async function sampleGaze(): Promise<void> {
  if (exitStartedAt !== null) return;
  const invoke = (window as any).__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return;
  try {
    const point = await invoke('cursor_gaze');
    if (!Array.isArray(point) || point.length !== 2) return;
    const nx = Number(point[0]);
    const ny = Number(point[1]);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
    const clampValue = (value: number) => Math.max(-1, Math.min(1, value));
    // 保留一点采样死区：光标几乎没动时目标不再抖动。
    const nextX = clampValue((nx - 0.5) * 2);
    const nextY = clampValue((ny - 0.5) * 2);
    gazeTarget = {
      x: gazeTarget.x * 0.35 + nextX * 0.65,
      y: gazeTarget.y * 0.35 + nextY * 0.65,
    };
    gazeSampled = true;
  } catch {
    // 窗口正在销毁时 invoke 会被拒绝：忽略，下一帧重试。
  }
}

function gazeOffsetNow(now: number): { x: number; y: number } | undefined {
  const dt = Math.min(0.1, Math.max(0, (now - lastGazeAt) / 1000));
  lastGazeAt = now;
  const active = exitStartedAt === null && characterSwitch === null
    && selectedCharacter === (state.character ?? '一二') && !activeIdle && !idleExit
    && Boolean(window.petKeyLinkEnabled?.());
  const next = stepGaze(gazeSmooth, gazeTarget, gazeSampled, dt, active);
  gazeSmooth.x = next.x;
  gazeSmooth.y = next.y;
  if (!gazeSampled && Math.abs(next.x) < 0.002 && Math.abs(next.y) < 0.002) return undefined;
  // 眼珠/头部最大位移约 ±3.2px / ±2.2px，和原版 baseGazeX 的幅度同量级。
  return gazePixels(next);
}

function pushKeyProjection(code: string): void {
  if (exitStartedAt !== null || characterSwitch !== null) return;
  if (selectedCharacter !== (state.character ?? '一二')) return;
  if (!window.petKeyLinkEnabled?.()) return;
  const key = keyForCode(code, layout);
  if (!key) return;
  addStageKeyProjection(
    canvasProjections, key, state.character ?? '一二', devicesFacePet, layout, skinLook.style, performance.now(),
  );
}

function finishExit(): void {
  if (exitQuitRequested) return;
  exitQuitRequested = true;
  releaseExitBuffer();
  const invoke = (window as any).__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') {
    try {
      void invoke('quit').catch?.(() => {});
    } catch { /* 浏览器调试环境没有 Tauri，忽略 */ }
  }
}

function beginExit(afterHeadphoneTakeOff = false): void {
  if (exitStartedAt !== null) return;
  const now = performance.now();
  if (restReminderState) {
    restReminderState = null;
    if (restButton) restButton.hidden = true;
  }
  // 换班途中收到退出请求：直接把舞台交由最新选择的角色，再播「蹬桌下班」。
  if (characterSwitch !== null || selectedCharacter !== (state.character ?? '一二')) {
    characterSwitch = null;
    if (selectedCharacter !== (state.character ?? '一二')) {
      state.character = selectedCharacter;
      syncHeadphonePreferences(now, false);
    }
    resetHandsSoft();
  }
  if (!afterHeadphoneTakeOff) {
    // 戴着耳机时先完成摘下过渡，再播「蹬桌下班」退场动画。
    if (headphones.requestTakeOffFor({ kind: 'exit' }, now)) {
      activeIdle = null;
      idleExit = null;
      pendingSleep = false;
      clearStageKeyProjections(canvasProjections);
      window.petResetInput?.();
      cadence.input();
      return;
    }
  }
  headphones.resetToOff(true);
  stopMusicMonitor();
  exitStartedAt = now;
  exitElapsedMs = 0;
  exitQuitRequested = false;
  activeIdle = null;
  idleExit = null;
  pendingSleep = false;
  clearStageKeyProjections(canvasProjections);
  window.petResetInput?.();
  cadence.input();
}

type InteractKind = 'noodle' | 'drumstick' | 'cookie' | 'tea' | 'boba' | 'cola' | 'whistle' | 'cheekRub'
  | 'stretch' | 'makeup' | 'nosePick' | 'headStack' | 'listen';
/** v1.35.0-dev：叠叠乐走舞台自己的矢量帧，其余待机仍沿用 vendor idleActions。 */
type StageIdleKind = IdleKind | 'headStack';
type HeadStackDeskPose = { kind: 'headStack'; pose: HeadStackPose };
type StageDeskPose = DeskIdlePose | HeadStackDeskPose;
const interactMs: Record<InteractKind, number> = {
  noodle: noodleDurationMs,
  drumstick: drumstickDurationMs,
  cookie: cookieDurationMs,
  tea: teaDurationMs,
  boba: bobaDurationMs,
  cola: colaDurationMs,
  whistle: whistleDurationMs,
  cheekRub: cheekRubDurationMs,
  stretch: stretchDurationMs,
  makeup: makeupDurationMs,
  nosePick: nosePickDurationMs,
  headStack: headStackDurationMs,
  listen: 0,
};

type ShortIdleKind = Exclude<InteractKind, 'listen'>;
const shortIdleActions: Record<ShortIdleKind, {
  durationMs: number; weight: number; ready?: (character: Character) => boolean;
  nextFrameIn?: (elapsedMs: number) => number;
}> = {
  tea: { durationMs: teaDurationMs, weight: 2 },
  boba: { durationMs: bobaDurationMs, weight: 2 },
  cola: { durationMs: colaDurationMs, weight: 2 },
  cheekRub: { durationMs: cheekRubDurationMs, weight: 2 },
  stretch: { durationMs: stretchDurationMs, weight: 2 },
  whistle: { durationMs: whistleDurationMs, weight: 1 }, // 吹口哨权重是其他短待机的一半
  makeup: { durationMs: makeupDurationMs, weight: 2, ready: c => c === '一二' },
  nosePick: {
    durationMs: nosePickDurationMs, weight: 2, ready: c => c === '布布',
    nextFrameIn: elapsedMs => nosePickNextFrameIn(elapsedMs, deskIdleFrameMs),
  },
  headStack: { durationMs: headStackDurationMs, weight: 2 },
  noodle: { durationMs: noodleDurationMs, weight: 0 },
  drumstick: { durationMs: drumstickDurationMs, weight: 0 },
  cookie: { durationMs: cookieDurationMs, weight: 2 },
};
const shortIdleKinds = Object.keys(shortIdleActions) as ShortIdleKind[];

type IdleExit =
  | { kind: 'desk'; at: number; from: StageDeskPose; manual?: boolean }
  | { kind: 'fishing'; at: number; elapsedMs: number };
const fishingExitMs = 1_340;
let activeIdle: { kind: StageIdleKind; startedAt: number; manual?: boolean } | null = null;
let idleExit: IdleExit | null = null;
let pendingSleep = false;
let lastActivityAt = performance.now();
let lastLongIdle: 'fishing' | 'phone' | null = null;
let lastShortIdleEndedAt = -Infinity;
// 对齐上游：每个空闲周期只掷一次骰子，未命中就等下一次真实键鼠活动。
let shortIdleDelayMs = randomShortIdleDelay();
let shortIdleAttemptedForAt = -Infinity;

function pickShortIdle(character: Character): ShortIdleKind {
  const available = shortIdleKinds.filter(kind => {
    const action = shortIdleActions[kind];
    return action.weight > 0 && (!action.ready || action.ready(character));
  });
  let draw = Math.random() * available.reduce((total, kind) => total + shortIdleActions[kind].weight, 0);
  for (const kind of available) {
    draw -= shortIdleActions[kind].weight;
    if (draw < 0) return kind;
  }
  return available[available.length - 1] ?? 'tea';
}

function randomShortIdleDelay(): number {
  return shortIdleMinMs + Math.random() * (shortIdleMaxMs - shortIdleMinMs);
}

function isShortIdle(kind: StageIdleKind): kind is ShortIdleKind {
  return Object.hasOwn(shortIdleActions, kind);
}

function restartRestTimer(now: number): void {
  restDueAt = stagePrefs.restReminder.enabled
    ? now + stagePrefs.restReminder.minutes * 60_000 : Infinity;
  if (restButton) restButton.hidden = true;
}

function finishRestReminder(now: number): void {
  restReminderState = null;
  if (restButton) restButton.hidden = true;
  restartRestTimer(now);
}

function dismissRestReminder(now: number, stretch: boolean): void {
  if (restReminderState?.phase !== 'rubbing') return;
  if (!activeIdle || activeIdle.kind !== 'cheekRub') {
    finishRestReminder(now);
    return;
  }
  const manual = Boolean(activeIdle.manual);
  restReminderState = {
    phase: 'closing',
    rubbingElapsedMs: Math.max(0, now - restReminderState.startedAt),
    stretch,
  };
  if (restButton) restButton.hidden = true;
  beginIdleExit(now, false, manual);
}

function updateRestReminder(now: number): void {
  if (stagePrefs.gameMode) {
    if (restReminderState?.phase === 'rubbing') dismissRestReminder(now, false);
    return;
  }
  const rem = restReminderState;
  if (rem?.phase === 'waiting') {
    if (activeIdle?.kind === 'cheekRub') {
      restReminderState = { phase: 'rubbing', startedAt: activeIdle.startedAt, respondBy: null };
    } else if (!activeIdle && !idleExit && !headphones.isTransitioning() && !headphones.pending) {
      if (requestStartIdle('cheekRub', now, true)) return;
      if (!headphones.pending && !headphones.isTransitioning()) finishRestReminder(now);
    }
    return;
  }
  if (rem?.phase === 'rubbing') {
    if (!activeIdle || activeIdle.kind !== 'cheekRub') {
      finishRestReminder(now);
      return;
    }
    if (rem.respondBy === null) {
      if (now - activeIdle.startedAt >= restReminderButtonDelayMs) {
        rem.respondBy = now + restReminderResponseMs;
        if (restButton) restButton.hidden = false;
      }
    } else if (now >= rem.respondBy) {
      dismissRestReminder(now, false);
    }
    return;
  }
  if (rem) {
    if (activeIdle || idleExit) return;
    if (rem.phase === 'closing' && rem.stretch) {
      restReminderState = { phase: 'stretching' };
      startIdle('stretch', now, true);
      return;
    }
    finishRestReminder(now);
    return;
  }
  if (now < restDueAt) return;
  if (characterSwitch !== null || selectedCharacter !== (state.character ?? '一二')
      || idleExit || entranceStartedAt !== null || isManualInteractionActive()
      || activeIdle || headphones.pending || headphones.isTransitioning()) return;
  restDueAt = Infinity;
  restReminderState = { phase: 'waiting' };
  requestStartIdle('cheekRub', now, true);
}

function resizeStageCanvas(): void {
  // 600×500 画布上 87 键帽的字母只有 5–6px：固定 2× 超采样，
  // CSS 尺寸不变，键帽文字、鼠标轮廓和角色描边才会真正锐利。
  const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  const cssWidth = Math.max(1, canvas.clientWidth || window.innerWidth);
  const cssHeight = Math.max(1, canvas.clientHeight || window.innerHeight);
  canvas.width = Math.max(1, Math.round(cssWidth * dpr));
  canvas.height = Math.max(1, Math.round(cssHeight * dpr));
  renderScale = canvas.width / scene.width;
  if (restButton) positionRestReminderButton(restButton);
  lastHandsAt = performance.now();
}

function stepHands(now: number): {
  left: PawMotion | null; right: PawMotion | null; pressDepths: Map<any, number>;
} {
  const dt = Math.min(0.05, Math.max(0, (now - lastHandsAt) / 1000));
  lastHandsAt = now;
  // 待机/互动/入场演出期间不让键盘输入抢走手臂，动作收完后自然接回。
  if (activeIdle || idleExit || entranceStartedAt !== null || characterSwitch !== null
    || selectedCharacter !== (state.character ?? '一二') || !window.petKeyLinkEnabled?.()) {
    resetHandsSoft(dt);
    return { left: null, right: null, pressDepths: new Map() };
  }
  const resolved = resolveHands();
  const activeLeft = state.mouseLeft ? null : (state.leftKey ?? resolved.leftKey);
  const activeRight = state.mouseRight ? null : (state.rightKey ?? resolved.rightKey);
  const pressDepths = new Map<any, number>();
  for (const code of resolved.keys) {
    const key = keyForCode(code, layout);
    if (key) pressDepths.set(key, 0.72);
  }
  for (const [code, press] of [[state.leftKey, state.leftPress], [state.rightKey, state.rightPress]] as const) {
    if (code) {
      const key = keyForCode(code, layout);
      if (key) pressDepths.set(key, Math.max(0, Math.min(1, press ?? 0)));
    }
  }
  const mouseButtons = state.mouseButtons ?? emptyMouseButtonDepths;
  // 宿主只下发按住的键码，没给压键深度时按 0.72 落指，和键盘高亮同步。
  const leftPress = state.mouseLeft ? state.leftPress : (activeLeft ? (state.leftPress || 0.72) : 0);
  const rightPress = state.mouseRight ? state.rightPress : (activeRight ? (state.rightPress || 0.72) : 0);
  const left = stepHand(leftHand, activeLeft, leftPress, dt, !!state.mouseLeft, mouseButtons, state.mouse ?? mouseHome);
  const right = stepHand(rightHand, activeRight, rightPress, dt, !!state.mouseRight, mouseButtons, state.mouse ?? mouseHome);
  return { left, right, pressDepths };
}

function resetHandsSoft(dt?: number): void {
  // 收手而不是瞬间消失：下一次输入会从当前位置继续。
  const step = dt ?? Math.min(0.05, Math.max(0, (performance.now() - lastHandsAt) / 1000));
  if (dt === undefined) lastHandsAt = performance.now();
  stepHand(leftHand, null, 0, step);
  stepHand(rightHand, null, 0, step);
}

function currentDeskIdleAt(now: number): StageDeskPose | null {
  const character = state.character ?? '一二';
  if (activeIdle && activeIdle.kind !== 'fishing') {
    if (activeIdle.kind === 'headStack') {
      return { kind: 'headStack', pose: headStackPoseAt(character, now - activeIdle.startedAt) };
    }
    return deskIdlePoseAt(activeIdle.kind as any, now - activeIdle.startedAt, character);
  }
  if (idleExit?.kind === 'desk') {
    if (idleExit.from.kind === 'headStack') {
      const pose = headStackExitPoseAt(idleExit.from.pose, now - idleExit.at);
      if (!pose) {
        idleExit = null;
        return null;
      }
      return { kind: 'headStack', pose };
    }
    const pose = deskIdleExitPoseAt(idleExit.from, now - idleExit.at);
    if (!pose) idleExit = null;
    return pose;
  }
  return null;
}

function fishingMotionAt(now: number): { elapsedMs: number; amount: number } | null {
  if (activeIdle?.kind === 'fishing') {
    const elapsedMs = now - activeIdle.startedAt;
    return { elapsedMs, amount: Math.min(1, elapsedMs / fishingEnterMs) };
  }
  if (idleExit?.kind !== 'fishing') return null;
  // 上游 1.34 秒的收竿/转椅归位：保留当前帧，随余量把整体姿态平滑收回到坐姿。
  const remaining = 1 - (now - idleExit.at) / fishingExitMs;
  if (remaining <= 0) {
    idleExit = null;
    return null;
  }
  const { elapsedMs } = idleExit;
  return { elapsedMs, amount: Math.min(1, elapsedMs / fishingEnterMs) * remaining };
}

function pickLongIdle(now: number): IdleKind {
  // 深夜 23:00–05:00 满 2 分钟，或任意时段持续无操作满 8 分钟，直接趴睡。
  if (isLateNight() || now - lastActivityAt >= deepSleepIdleMs) return 'sleep';
  const next: 'fishing' | 'phone' = lastLongIdle
    ? (lastLongIdle === 'fishing' ? 'phone' : 'fishing')
    : (Math.random() < 0.5 ? 'fishing' : 'phone');
  lastLongIdle = next;
  return next;
}

function nextShortIdleAt(): number {
  if (shortIdleAttemptedForAt === lastActivityAt) return Infinity;
  return Math.max(lastActivityAt + shortIdleDelayMs, lastShortIdleEndedAt + shortIdleCooldownMs);
}

function startIdle(kind: StageIdleKind, now: number, manual = false): void {
  activeIdle = manual ? { kind, startedAt: now, manual: true } : { kind, startedAt: now };
  idleExit = null;
  pendingSleep = false;
  resetHandsSoft();
  if ((kind === 'fishing' || kind === 'phone') && !restReminderState
    && stagePrefs.restReminder.enabled && stagePrefs.restReminder.condition === 'noFishing') {
    restartRestTimer(now);
  }
}

// 需要摘耳机的动作（揉脸/伸懒腰/叠叠乐/补妆/钓鱼/睡觉）先等摘下过渡播完再开始。
function requestStartIdle(kind: StageIdleKind, now: number, manual = false): boolean {
  if (actionRequiresHeadphonesOff(kind)
    && headphones.requestTakeOffFor({ kind: 'idle', idleKind: kind, manual }, now)) {
    resetHandsSoft();
    cadence.input();
    return false;
  }
  startIdle(kind, now, manual);
  return true;
}

// 推进耳机过渡，并在所有阻塞态结束后自动补上「排队中的戴回 / 摘下」。
function advanceHeadphones(now: number): void {
  if (exitStartedAt !== null) return;
  const { readyAction, changed } = headphones.advance(now);
  if (changed) cadence.input();
  if (readyAction) {
    if (readyAction.kind === 'exit') {
      beginExit(true);
      return;
    }
    if (readyAction.kind === 'idle' && !isHiddenNow()
      && characterSwitch === null && selectedCharacter === (state.character ?? '一二')) {
      startIdle(readyAction.idleKind, now, readyAction.manual);
    }
    // characterSwitch 由 updateCharacterSwitch 在下一帧按最新选择启动换班动画。
  }
  if (headphones.onBlockerFinished(now, isHeadphonePutOnBlocked(now))) {
    cadence.input();
  }
  syncMusicMonitor();
}

function beginIdleExit(now: number, queueSleep = false, keepManual = true): void {
  if (!activeIdle) return;
  const elapsedMs = now - activeIdle.startedAt;
  const manual = keepManual && Boolean(activeIdle.manual);
  if (isShortIdle(activeIdle.kind)) lastShortIdleEndedAt = now;
  if (activeIdle.kind === 'fishing') {
    // 收竿回位：保留当前帧并从当前展开量平滑收回坐姿（不再瞬间硬切）。
    idleExit = { kind: 'fishing', at: now, elapsedMs };
    activeIdle = null;
    pendingSleep = queueSleep;
    return;
  }
  if (activeIdle.kind === 'headStack') {
    // 叠叠乐用专属的「跳回右边、缩回脑袋、松爪」退场姿态。
    const pose = headStackPoseAt(state.character ?? '一二', elapsedMs);
    idleExit = { kind: 'desk', at: now, from: { kind: 'headStack', pose }, ...(manual ? { manual: true } : {}) };
    activeIdle = null;
    pendingSleep = queueSleep;
    return;
  }
  const from = deskIdlePoseAt(activeIdle.kind as any, elapsedMs, state.character ?? '一二');
  idleExit = from ? { kind: 'desk', at: now, from, ...(manual ? { manual: true } : {}) } : null;
  activeIdle = null;
  pendingSleep = queueSleep;
}

function isManualInteractionActive(): boolean {
  // 手动短互动（喝茶/叠叠乐等）有固定时长，期间不被输入打断；
  // 手动摸鱼/趴睡/玩手机是开放式长待机，真实键鼠输入必须能把它们唤醒。
  return Boolean((activeIdle?.manual && isShortIdle(activeIdle.kind)) || (idleExit?.kind === 'desk' && idleExit.manual));
}

function wakeFromIdle(force = false): void {
  const now = performance.now();
  lastActivityAt = now;
  shortIdleDelayMs = randomShortIdleDelay();
  if (!force && headphones.cancelAutoPending(now)) {
    // 自动待机刚触发摘耳机，用户就恢复键鼠活动：取消排队并反向戴回。
    cadence.input();
    if (!activeIdle) return;
  }
  if (!force && restReminderState?.phase === 'waiting') finishRestReminder(now);
  if (!force && isManualInteractionActive()) return;
  pendingSleep = false;
  if (activeIdle) {
    beginIdleExit(now, false, false);
  }
}

function markActivity(force = false): void {
  // 暂停键鼠响应时，真实输入仍然打断深睡；待机调度继续按实际空闲时间运行。
  wakeFromIdle(force);
}

function selectCharacter(next: Character): void {
  if (selectedCharacter === next) return;
  const now = performance.now();
  selectedCharacter = next;
  // 与上游 selectCharacter 一致：先收掉出场/待机/揉头与按键投影，再在后续帧里走换班或摘耳机。
  if (entranceStartedAt !== null) entranceStartedAt = null;
  lastActivityAt = now;
  shortIdleDelayMs = randomShortIdleDelay();
  pendingSleep = false;
  rubStartedAt = -Infinity;
  if (activeIdle) beginIdleExit(now, false, false);
  clearStageKeyProjections(canvasProjections);
  window.petResetInput?.();
  resetHandsSoft();
  cadence.input();
  publishPanelState();
}

function updateCharacterSwitch(now: number): void {
  const displayed = state.character ?? '一二';
  if (characterSwitch === null && selectedCharacter === displayed) return;

  if (characterSwitch && now - characterSwitch.startedAt >= characterSwitchMs) {
    state.character = characterSwitch.to;
    characterSwitch = null;
    // 新角色站定后按它自己的配饰配置重新戴耳机；未戴耳机时不会插入额外过渡。
    syncHeadphonePreferences(now, false);
    publishPanelState();
    cadence.input();
  }
  // 快速来回切换：先完整送走当前换班，再继续最后一次选择。
  if (!characterSwitch && selectedCharacter !== (state.character ?? '一二')) {
    if (currentDeskIdleAt(now) || fishingMotionAt(now)) return;
    if (headphones.pending?.kind === 'characterSwitch') return;
    if (headphones.requestTakeOffFor({ kind: 'characterSwitch' }, now)) {
      cadence.input();
      return;
    }
    characterSwitch = { to: selectedCharacter, startedAt: now };
    clearStageKeyProjections(canvasProjections);
    resetHandsSoft();
    cadence.input();
  }
}

function updateIdle(now: number): void {
  if (entranceStartedAt !== null) {
    if (now - entranceStartedAt >= entranceMs) entranceStartedAt = null;
    else return;
  }
  // 换班/待切换期间不排新待机，也不启动排队中的趴睡。
  if (characterSwitch !== null || selectedCharacter !== (state.character ?? '一二')) return;
  updateRestReminder(now);
  if (restReminderState?.phase === 'waiting' || restReminderState?.phase === 'rubbing') return;
  if (pendingSleep && !activeIdle && !idleExit) {
    pendingSleep = false;
    requestStartIdle('sleep', now);
  }
  if (!activeIdle && !idleExit && !headphones.isTransitioning() && !headphones.pending) {
    if (now - lastActivityAt >= idleDelayMs) {
      requestStartIdle(pickLongIdle(now), now);
      return;
    }
    if (now >= nextShortIdleAt()) {
      shortIdleAttemptedForAt = lastActivityAt;
      shortIdleDelayMs = randomShortIdleDelay();
      if (Math.random() < shortIdleTriggerChance) {
        requestStartIdle(pickShortIdle(state.character ?? '一二'), now);
      }
      return;
    }
  }
  if (!activeIdle) return;
  const elapsed = now - activeIdle.startedAt;
  if (isShortIdle(activeIdle.kind)) {
    const action = shortIdleActions[activeIdle.kind];
    if (elapsed >= action.durationMs) {
      beginIdleExit(now);
      return;
    }
  }
  if (activeIdle.kind !== 'sleep' && now - lastActivityAt >= deepSleepIdleMs) {
    beginIdleExit(now, true);
    return;
  }
  // 长待机不是一张静止图：摸鱼/玩手机每 2 分钟换一次，直到用户回来。
  if ((activeIdle.kind === 'fishing' || activeIdle.kind === 'phone')
      && elapsed >= 120000) {
    const next: 'fishing' | 'phone' = activeIdle.kind === 'fishing' ? 'phone' : 'fishing';
    lastLongIdle = next;
    startIdle(next, now);
  }
}

function stepHand(
  hand: HandAnim,
  code: string | null | undefined,
  press: number | undefined,
  dt: number,
  mouseMode = false,
  mouseButtons: MouseButtonDepths = emptyMouseButtonDepths,
  mouse: MousePosition = mouseHome,
): PawMotion | null {
  if (mouseMode) {
    const aim = mouseGripPoint(mouse, devicesFacePet, mouseButtons);
    const blend = Math.min(1, dt * 16);
    hand.aim.x += (aim.x - hand.aim.x) * blend;
    hand.aim.y += (aim.y - hand.aim.y) * blend;
    hand.swing += (1 - hand.swing) * Math.min(1, dt * 14);
    hand.pressDepth += (0.55 - hand.pressDepth) * blend;
    hand.mouseGrip += (1 - hand.mouseGrip) * blend;
    return {
      aim: hand.aim, swing: hand.swing, pressDepth: hand.pressDepth, mouseGrip: hand.mouseGrip,
    };
  }
  hand.mouseGrip += (0 - hand.mouseGrip) * Math.min(1, dt * 14);
  const targetCode = code || null;
  if (!targetCode) {
    hand.swing += (0 - hand.swing) * Math.min(1, dt * 14);
    hand.pressDepth += (0 - hand.pressDepth) * Math.min(1, dt * 14);
    return hand.swing > 0.02
      ? { aim: hand.aim, swing: hand.swing, pressDepth: hand.pressDepth, mouseGrip: hand.mouseGrip }
      : null;
  }
  const key = keyForCode(targetCode, layout);
  if (!key) return null;
  const depth = Math.max(0, Math.min(1, press ?? 0));
  const aim = keyPoint(key, depth, devicesFacePet, layout);
  const blend = Math.min(1, dt * 18);
  hand.aim.x += (aim.x - hand.aim.x) * blend;
  hand.aim.y += (aim.y - hand.aim.y) * blend;
  hand.swing += (1 - hand.swing) * Math.min(1, dt * 16);
  hand.pressDepth += (depth - hand.pressDepth) * blend;
  return { aim: hand.aim, swing: hand.swing, pressDepth: hand.pressDepth, mouseGrip: hand.mouseGrip };
}

function resolveHands() {
  const keys = state.keys ?? [];
  let leftKey: string | null = null;
  let rightKey: string | null = null;
  for (const code of keys) {
    const key = keyForCode(code, layout);
    if (!key) continue;
    const hand = keyHand(key, devicesFacePet, false);
    if (hand === 'left') leftKey = code;
    else rightKey = code;
  }
  return { leftKey, rightKey, keys };
}

function headRubMotionAt(now: number): HeadRubMotion {
  const fallback = state.rub ?? { x: 118, y: 74, amount: 0 };
  const elapsed = now - rubStartedAt;
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= HEAD_RUB_MS) {
    return fallback;
  }
  const t = elapsed / 1000;
  // 180ms 淡入、260ms 收势；中间左右各抚两轮，并带每秒约 4.7 次的轻抬落。
  const fade = Math.min(1, elapsed / 180, (HEAD_RUB_MS - elapsed) / 260);
  const stroke = Math.sin(t * Math.PI * 2 * 2.35) * 26;
  const lift = (1 - Math.cos(t * Math.PI * 2 * 4.7)) * 2.2;
  return {
    x: 118 + stroke * 0.35,
    y: 74 + Math.sin(t * Math.PI * 2 * 4.7) * 3,
    amount: Math.max(0, Math.min(1, fade)),
    stroke,
    lift,
    progress: elapsed / HEAD_RUB_MS,
  };
}

function stageFxColors() {
  return keyboardFxColors(state.character ?? '一二', skinLook.style);
}

function drawSideButtonFx(now: number): void {
  const mouse = state.mouse ?? mouseHome;
  const backAge = now - sideFxAt.back;
  const forwardAge = now - sideFxAt.forward;
  const backLive = sideButtons.back || backAge < SIDE_FX_MS;
  const forwardLive = sideButtons.forward || forwardAge < SIDE_FX_MS;
  if (!backLive && !forwardLive) return;
  const colors = stageFxColors();
  const chips: { label: string; live: boolean; pressed: boolean; age: number; color: string; glow: string }[] = [
    { label: '◀', live: backLive, pressed: sideButtons.back, age: backAge, color: colors.accent.released, glow: colors.accent.pressed },
    { label: '▶', live: forwardLive, pressed: sideButtons.forward, age: forwardAge, color: colors.secondary.released, glow: colors.secondary.pressed },
  ];
  const baseX = mouse.x + 4;
  const baseY = mouse.y - 68;
  ctx.save();
  chips.forEach((chip, index) => {
    const x = baseX + index * 30;
    const fade = chip.pressed ? 1 : Math.max(0, 1 - chip.age / SIDE_FX_MS);
    const alpha = Math.max(0.28, fade);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(30,20,24,0.82)';
    ctx.beginPath();
    ctx.roundRect(x, baseY - 8, 26, 16, 7);
    ctx.fill();
    if (chip.pressed || fade > 0.35) {
      ctx.shadowColor = chip.glow;
      ctx.shadowBlur = chip.pressed ? 8 : 4;
    }
    ctx.strokeStyle = chip.pressed ? chip.glow : chip.color;
    ctx.lineWidth = chip.pressed ? 1.6 : 1.1;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = chip.pressed ? chip.glow : '#fff8f3';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(chip.label, x + 13, baseY + 0.5);
    ctx.restore();
  });
  ctx.restore();
}

function drawWheelFx(now: number): void {
  drawSideButtonFx(now);
  if (!wheelDir || now >= wheelShownUntil) return;
  const colors = stageFxColors();
  // 滚轮方向刻度配色跟随当前键盘皮肤：上滚用主色（按下态更亮），下滚用副色。
  const stroke = wheelDir > 0 ? colors.primary.pressed : colors.secondary.released;
  const glow = wheelDir > 0 ? colors.primary.released : colors.secondary.pressed;
  const mouse = state.mouse ?? mouseHome;
  const remain = (wheelShownUntil - now) / WHEEL_FX_MS;
  const alpha = Math.max(0, Math.min(1, remain * 1.6));
  const x = mouse.x + 26;
  const y = mouse.y - 46;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(30,20,24,0.82)';
  ctx.beginPath();
  ctx.roundRect(x - 18, y - 10, 44, 21, 10);
  ctx.fill();
  ctx.shadowColor = glow;
  ctx.shadowBlur = 6;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff8f3';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${wheelDir > 0 ? '↑' : '↓'} 滚轮`, x + 4, y + 1);
  ctx.restore();
}

function frameIntervalFor(now: number): number {
  const lowPower = stagePrefs.powerSaving;
  if (headphones.isTransitioning() || characterSwitch !== null || entranceStartedAt !== null
    || exitStartedAt !== null || rubMotionActive(now) > 0.01) {
    return lowPower ? 1000 / 30 : 1000 / 60;
  }
  const desk = activeIdle || idleExit;
  if (desk) {
    if (desk.kind === 'headStack') return lowPower ? 1000 / 30 : 1000 / 60;
    return idleInterval(deskIdleFrameMs, desk.kind === 'sleep', lowPower);
  }
  if (musicMotion.active) return lowPower ? 1000 / 15 : 1000 / 30;
  return lowPower ? 1000 / 30 : 1000 / 60;
}

let nextSlowFrameAt = 0;

function render(now: number) {
  // v1.36.0：常规 60fps / 省电 30fps；待机、深睡、听歌按各自节奏降频。
  if (hiddenPaused) {
    frameStats.hiddenPauses += 1;
    requestAnimationFrame(render);
    return;
  }
  const interval = frameIntervalFor(now);
  const baseDue = cadence.due(now, stagePrefs.powerSaving);
  const slowDue = interval >= 33 ? now >= nextSlowFrameAt : true;
  if (!baseDue || !slowDue) {
    frameStats.skippedForFps += 1;
    requestAnimationFrame(render);
    return;
  }
  if (interval >= 33) nextSlowFrameAt = now + Math.max(1, interval - 2);
  else nextSlowFrameAt = 0;
  if (frameStats.lastFrameAt >= 0) frameStats.lastDrawnIntervalMs = now - frameStats.lastFrameAt;
  frameStats.lastFrameAt = now;
  frameStats.drawn += 1;
  if (exitStartedAt === null) {
    updateIdle(now);
    advanceHeadphones(now);
    updateCharacterSwitch(now);
  }
  lastHeadHit = null;
  ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, scene.width, scene.height);
  const rubMotion = headRubMotionAt(now);
  const gazeOffset = gazeOffsetNow(now);
  const { left, right, pressDepths } = stepHands(now);
  const mouseButtons = state.mouseButtons ?? emptyMouseButtonDepths;
  const character = state.character ?? '一二';
  const workstation: Workstation = {
    pressDepths,
    mouse: state.mouse ?? mouseHome,
    mouseButtons,
    devicesFacePet,
    keyboardLayout: layout,
    keyboardBackground: skinImage
      ? { image: skinImage, mode: skinLook.mode, focusX: skinLook.focusX, focusY: skinLook.focusY, zoom: skinLook.zoom }
      : null,
    keyboardStyle: skinLook.style,
    mouseFinish,
    mouseTone: mouseTone === 'auto' ? undefined : mouseTone,
  };

  ctx.save();
  try {
    if (exitStartedAt !== null) {
      if (exitQuitRequested) return;
      const elapsed = Math.min(Math.max(0, now - exitStartedAt), exitMs);
      exitElapsedMs = elapsed;
      drawExit(ctx, elapsed, character, workstation);
      if (elapsed >= exitMs) finishExit();
      return;
    }
    if (entranceStartedAt !== null && now - entranceStartedAt < entranceMs) {
      drawEntrance(ctx, now - entranceStartedAt, character, workstation);
      return;
    }

    // v1.37.1：换班交接为独占演出（旧角色离席、新角色两跳入场、双人击掌、走回座位）。
    if (characterSwitch !== null) {
      drawCharacterSwitch(
        ctx, now - characterSwitch.startedAt, character, characterSwitch.to,
        state.facing ?? 'center', workstation,
      );
      return;
    }

    // 耳机戴/摘过渡帧：优先于所有待机与互动演出绘制（与上游 runtime 一致）。
    const hpFrame = headphones.frameState();
    if (hpFrame?.kind === 'transition') {
      const transitionWorn = headphoneWornFromFrame(character, hpFrame);
      if (transitionWorn) {
        const progress = hpFrame.progress ?? 0;
        if (hpFrame.model === EARPODS_MODEL_ID) {
          drawEarPodsTransitionFrame(ctx, workstation, character, progress);
        } else {
          drawOverEarTransitionFrame(ctx, workstation, character, progress, Boolean(hpFrame.reverse), transitionWorn as OverEarColor);
        }
        return;
      }
    }
    const wornNow = hpFrame?.kind === 'wearing' ? headphoneWornFromFrame(character, hpFrame) : null;

    const deskIdle = currentDeskIdleAt(now);
    if (deskIdle?.kind === 'headStack') {
      if (headphones.isVisiblyWorn()) {
        const fallen = headphones.isWearingEarPods()
          ? deskIdle.pose.impactMs >= earPodsFallMs
          : deskIdle.pose.swatMs >= headphoneFlightMs;
        if (fallen) headphones.resetToOff();
      }
      // 戴着耳机玩叠叠乐：耳机被同伴拍飞；为 null 时只演叠叠乐本体。
      const stackWorn = headphones.isVisiblyWorn()
        ? headphoneWornFromFrame(character, headphones.frameState())
        : null;
      drawHeadStackFrame(ctx, workstation, character, deskIdle.pose, stackWorn);
      return;
    }
    if (deskIdle?.kind === 'makeup') {
      drawMakeupFrame(ctx, workstation, deskIdle.pose);
      return;
    }
    if (deskIdle?.kind === 'cheekRub') {
      const rem = restReminderState;
      const exitInfo = rem?.phase === 'closing' && idleExit?.kind === 'desk' && idleExit.from.kind === 'cheekRub'
        ? { elapsed: now - idleExit.at, duration: cheekRubExitDuration(idleExit.from.pose) }
        : null;
      const offset = rem?.phase === 'rubbing' ? restReminderSceneOffset
        : exitInfo ? restReminderSceneOffset * (1 - smoothStep(exitInfo.elapsed / exitInfo.duration)) : 0;
      ctx.save();
      ctx.translate(0, offset);
      drawCheekRubFrame(ctx, workstation, character, deskIdle.pose);
      ctx.restore();
      const reduceMotion = typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (rem?.phase === 'rubbing' && activeIdle && activeIdle.kind === 'cheekRub') {
        drawRestReminderTitle(ctx, now - activeIdle.startedAt, reduceMotion);
        if (rem.respondBy !== null && restButton) {
          const bubbleElapsed = now - rem.respondBy + restReminderResponseMs;
          drawRestReminderButton(ctx, restButton, reduceMotion, bubbleElapsed);
        }
      } else if (rem?.phase === 'closing' && exitInfo) {
        drawRestReminderTitle(ctx, rem.rubbingElapsedMs + exitInfo.elapsed, reduceMotion, exitInfo.elapsed);
      }
      return;
    }
    if (deskIdle?.kind === 'stretch') {
      const { artwork, chairMs } = deskIdle.pose;
      const chair = stretchChairMotion(chairMs);
      if (artwork) drawStretchFrame(ctx, workstation, character, artwork, chair);
      else drawBearScene(ctx, left, right, workstation, character, 'center', rubMotion, null, chair, 1, null, false, gazeOffset);
      return;
    }
    const fishing = fishingMotionAt(now);
    if (fishing && fishing.amount >= fishingHandoff) {
      drawSceneChair(ctx, character, fishingChairMotion(1));
      drawFishingFrame(ctx, character, fishing.elapsedMs, smoothStep((fishing.amount - 0.82) / 0.18));
      return;
    }
    const { pose: musicNow } = musicPoseNow(now, character);
    lastHeadHit = drawBearScene(
      ctx, left, right, workstation, character, state.facing ?? 'center',
      rubMotion, null,
      fishing ? fishingChairMotion(fishing.amount) : undefined,
      1,
      deskIdle as any,
      false,
      gazeOffset,
      0,
      wornNow,
      wornNow ? musicNow : undefined,
    );
  } catch (error) {
    (window as any).petError = (error as Error)?.stack || String(error);
    console.error(error);
  } finally {
    if (exitStartedAt === null && characterSwitch === null) {
      if (window.petKeyLinkEnabled?.()) {
        // v1.34.0：把按住状态同步进投影（长按拖尾 / 松键余辉），再交给增强层绘制。
        syncStageHeld(canvasProjections, state.keys ?? [], now);
        if (canvasProjections.length) drawStageKeyProjections(ctx, canvasProjections, now);
      } else {
        clearStageKeyProjections(canvasProjections);
      }
      drawWheelFx(now);
    } else if (canvasProjections.length) {
      clearStageKeyProjections(canvasProjections);
    }
    ctx.restore();
    requestAnimationFrame(render);
  }
}

declare global {
  interface Window {
    petSetState?: (next: PetState) => void;
    petGetState?: () => PetState;
    petReady?: boolean;
    petResetInput?: () => void;
    petQuit?: () => void;
    petKeyLinkEnabled?: () => boolean;
    petApplyLook?: (look: LookSettings) => void;
    petApplyStagePrefs?: (prefs: StagePrefs, persist?: boolean) => void;
    petCloseStage?: () => void;
    petInteract?: (kind: InteractKind | 'headRub') => boolean;
    petSetClickThrough?: (enabled: boolean) => void;
    petGetHands?: () => {
      leftReach: number; rightReach: number; mouseReach: number;
      leftSwing: number; rightSwing: number; at: number;
    };
    petGetFx?: () => {
      exiting: boolean; exitElapsedMs: number; exitQuitRequested: boolean;
      projectionCount: number; holdingCount: number; maxStack: number;
      lastProjection: { key: string; beam: string; shadow: string; stack: number; holding: boolean } | null;
      wheelColors: { up: string; down: string; back: string; forward: string };
      sideButtons: { back: boolean; forward: boolean };
      frames: { drawn: number; skippedForFps: number; hiddenPauses: number; targetFps: number; lastIntervalMs: number };
      hiddenPaused: boolean;
      character: Character;
      selectedCharacter: Character;
      characterSwitch: { from: Character; to: Character; elapsedMs: number; durationMs: number } | null;
      activeIdle: StageIdleKind | null;
      idleExit: 'headStack' | 'desk' | 'fishing' | null;
      music: {
        active: boolean; override: boolean | null; systemPlaying: boolean; systemAvailable: boolean;
        autoMusic: boolean; amount: number; worn: WornHeadphones; monitoring?: boolean;
      };
      accessory: { model: string; color: string };
      headphones?: {
        phase: string; desired: boolean; progress: number; transitioning: boolean;
        visiblyWorn: boolean; model: string;
      };
      powerSaving?: boolean;
      restReminder?: {
        phase: 'waiting' | 'rubbing' | 'closing' | 'stretching' | null;
        dueAt: number;
        buttonVisible: boolean;
        enabled: boolean;
        minutes: number;
        condition: string;
      };
    };
    petTriggerIdle?: (kind: StageIdleKind) => boolean;
    petTriggerRestReminder?: () => boolean;
    petSetMusicOverride?: (value: boolean | null) => void;
    petFxStats?: () => {
      drawn: number; skippedForFps: number; hiddenPauses: number;
      targetFps: number; minIntervalMs: number; lastIntervalMs: number; hiddenPaused: boolean;
      powerSaving?: boolean;
    };
  }
}

window.petSetState = (next: PetState) => {
  const displayedBefore = state.character ?? '一二';
  const requestedCharacter = next.character;
  const previousKeys = state.keys ?? [];
  Object.assign(state, next);
  if (requestedCharacter) {
    // 画面上的角色由 updateCharacterSwitch 播完换班后才替换，这里先保留当前登台者。
    state.character = displayedBefore;
    if (requestedCharacter !== selectedCharacter) selectCharacter(requestedCharacter);
  }
  state.keys = next.keys ?? state.keys ?? [];
  state.mouseButtons = next.mouseButtons ?? state.mouseButtons ?? emptyMouseButtonDepths;
  cadence.input();
  if (exitStartedAt === null && characterSwitch === null
      && selectedCharacter === (state.character ?? '一二')) {
    const heldBefore = new Set(previousKeys);
    for (const code of state.keys) {
      if (!heldBefore.has(code)) pushKeyProjection(code);
    }
  }
};
window.petGetState = () => state;
window.petGetHands = () => ({
  leftReach: pawTelemetry.leftReach,
  rightReach: pawTelemetry.rightReach,
  mouseReach: pawTelemetry.mouseReach,
  leftSwing: pawTelemetry.leftSwing,
  rightSwing: pawTelemetry.rightSwing,
  at: pawTelemetry.at,
});
window.petGetFx = () => {
  const summary = summarizeProjections(canvasProjections);
  const colors = stageFxColors();
  return {
    exiting: exitStartedAt !== null,
    exitElapsedMs,
    exitQuitRequested,
    projectionCount: summary.projectionCount,
    holdingCount: summary.holdingCount,
    maxStack: summary.maxStack,
    lastProjection: summary.lastProjection,
    wheelColors: {
      up: colors.primary.pressed,
      down: colors.secondary.released,
      back: colors.accent.released,
      forward: colors.secondary.pressed,
    },
    sideButtons: { back: sideButtons.back, forward: sideButtons.forward },
    frames: {
      drawn: frameStats.drawn,
      skippedForFps: frameStats.skippedForFps,
      hiddenPauses: frameStats.hiddenPauses,
      targetFps: stagePrefs.powerSaving ? 30 : 60,
      lastIntervalMs: frameStats.lastDrawnIntervalMs,
    },
    hiddenPaused,
    character: currentCharacterName(),
    selectedCharacter,
    characterSwitch: characterSwitch ? {
      from: currentCharacterName(),
      to: characterSwitch.to,
      elapsedMs: Math.max(0, performance.now() - characterSwitch.startedAt),
      durationMs: characterSwitchMs,
    } : null,
    activeIdle: activeIdle?.kind ?? null,
    idleExit: idleExit
      ? (idleExit.kind === 'fishing' ? 'fishing' : (idleExit.from.kind === 'headStack' ? 'headStack' : 'desk'))
      : null,
    music: {
      active: musicMotion.active,
      override: musicOverride,
      systemPlaying: systemMusicPlaying,
      systemAvailable: systemMusicAvailable,
      autoMusic: stagePrefs.autoMusic,
      monitoring: musicMonitoring,
      autoHeadphones: musicHeadphonesWanted(),
      amount: musicMotion.amount(performance.now()),
      worn: wornHeadphonesFor(currentCharacterName()),
    },
    accessory: { ...accessoryFor(stagePrefs, currentCharacterName() as StageCharacterName) },
    headphones: {
      phase: headphones.phase,
      desired: headphones.desired,
      progress: headphones.progress,
      transitioning: headphones.isTransitioning(),
      visiblyWorn: headphones.isVisiblyWorn(),
      model: headphones.configuredModel,
    },
    powerSaving: stagePrefs.powerSaving,
    restReminder: {
      phase: restReminderState?.phase ?? null,
      dueAt: restDueAt,
      buttonVisible: Boolean(restButton && !restButton.hidden),
      enabled: stagePrefs.restReminder.enabled,
      minutes: stagePrefs.restReminder.minutes,
      condition: stagePrefs.restReminder.condition,
    },
  };
};
window.petTriggerIdle = (kind: StageIdleKind) => {
  if (stagePrefs.gameMode || exitStartedAt !== null) return false;
  if (characterSwitch !== null || selectedCharacter !== (state.character ?? '一二')) return false;
  if (activeIdle || idleExit) return false;
  if (!actionRequiresHeadphonesOff(kind)) headphones.cancelPendingIdle(performance.now());
  return requestStartIdle(kind, performance.now(), true);
};
window.petSetMusicOverride = (value: boolean | null) => {
  musicOverride = value;
  cadence.input();
  syncHeadphonePreferences(performance.now(), false);
  syncMusicMonitor();
};
window.petFxStats = () => ({
  drawn: frameStats.drawn,
  skippedForFps: frameStats.skippedForFps,
  hiddenPauses: frameStats.hiddenPauses,
  targetFps: stagePrefs.powerSaving ? 30 : 60,
  minIntervalMs: stagePrefs.powerSaving ? 1000 / 30 : 1000 / 60,
  lastIntervalMs: frameStats.lastDrawnIntervalMs,
  hiddenPaused,
  powerSaving: stagePrefs.powerSaving,
});
window.petReady = true;
(window as any).petKeyPoint = (code: string, press = 0) => {
  const k = keyForCode(code, layout);
  return k ? keyPoint(k, press, devicesFacePet, layout) : null;
};

type TauriPetInput =
  | { kind: 'backgroundKey'; code: string; down: boolean }
  | { kind: 'mouse'; dx: number; dy: number }
  | { kind: 'mouseButton'; button: 'left' | 'right' | 'middle' | 'back' | 'forward'; down: boolean }
  | { kind: 'wheel'; delta: number }
  | { kind: 'activity' }
  | { kind: 'reset' };

function installSideButtonFallback() {
  // 舞台窗口内的鼠标侧键（X1/X2 = button 3/4）：不依赖宿主转发也能点亮侧键指示。
  const map: Record<number, 'back' | 'forward'> = { 3: 'back', 4: 'forward' };
  window.addEventListener('mousedown', (event) => {
    const which = map[event.button];
    if (!which || exitStartedAt !== null || !window.petKeyLinkEnabled?.()) return;
    markActivity();
    sideButtons[which] = true;
    sideFxAt[which] = performance.now();
  }, true);
  window.addEventListener('mouseup', (event) => {
    const which = map[event.button];
    if (!which) return;
    sideButtons[which] = false;
  }, true);
}

function installWheelFallback() {
  // 舞台窗口内的滚轮：不依赖原生进程重建也能立即给出刻度与中键反馈。
  window.addEventListener('wheel', (event) => {
    if (exitStartedAt !== null) return;
    if (!window.petKeyLinkEnabled?.()) return;
    markActivity();
    wheelDir = event.deltaY < 0 ? 1 : -1;
    wheelShownUntil = performance.now() + WHEEL_FX_MS;
    state.mouseButtons = { left: 0, right: 0, middle: 1 };
    state.mouseLeft = true;
    state.mouseRight = true;
    window.setTimeout(() => {
      state.mouseButtons = { left: 0, right: 0, middle: 0 };
      state.mouseLeft = false;
      state.mouseRight = false;
    }, 110);
  }, { passive: true });
}

function installTauriInput() {
  const tauri = (window as any).__TAURI__;
  if (!tauri?.event?.listen) return;
  const held = new Set<string>();
  const buttons = { left: false, right: false, middle: false };
  const reset = () => {
    held.clear();
    buttons.left = buttons.right = buttons.middle = false;
    state.keys = [];
    state.leftKey = null;
    state.rightKey = null;
    state.leftPress = 0;
    state.rightPress = 0;
    state.mouse = { ...mouseHome };
    state.mouseButtons = emptyMouseButtonDepths;
    state.mouseLeft = false;
    state.mouseRight = false;
    sideButtons.back = false;
    sideButtons.forward = false;
    sideFxAt.back = -Infinity;
    sideFxAt.forward = -Infinity;
  };
  window.petResetInput = reset;
  tauri.event.listen('pet-input', ({ payload }: { payload: TauriPetInput }) => {
    if (exitStartedAt !== null) return;
    if (payload.kind === 'reset') {
      reset();
      return;
    }
    if (payload.kind === 'activity') {
      markActivity();
      return;
    }
    if (payload.kind === 'mouse') {
      markActivity();
      // 键鼠响应关闭 / 游戏模式时只保留外观：不跟鼠标，也不抬手。
      if (!window.petKeyLinkEnabled?.()) {
        state.mouse = { ...mouseHome };
        return;
      }
      const home = mouseHome;
      state.mouse = {
        x: Math.max(home.x - 10, Math.min(home.x + 10, (state.mouse ?? home).x + payload.dx * 0.18)),
        y: Math.max(home.y - 12, Math.min(home.y + 12, (state.mouse ?? home).y + payload.dy * 0.18)),
      };
      return;
    }
    if (payload.kind === 'wheel') {
      markActivity();
      if (!window.petKeyLinkEnabled?.()) return;
      wheelDir = payload.delta >= 0 ? 1 : -1;
      wheelShownUntil = performance.now() + WHEEL_FX_MS;
      // 滚轮刻度让中键短促下压，松手后恢复真实按键状态。
      state.mouseButtons = { left: buttons.left ? 1 : 0, right: buttons.right ? 1 : 0, middle: 1 };
      state.mouseLeft = true;
      state.mouseRight = true;
      window.setTimeout(() => {
        if (!buttons.middle) {
          state.mouseButtons = {
            left: buttons.left ? 1 : 0,
            right: buttons.right ? 1 : 0,
            middle: 0,
          };
          state.mouseLeft = buttons.left;
          state.mouseRight = buttons.right;
        }
      }, 110);
      return;
    }
    if (payload.kind === 'mouseButton') {
      markActivity();
      if (payload.button === 'back' || payload.button === 'forward') {
        // v1.34.0：侧键（后退/前进）单独一路，不占左右键与中键的按下深度。
        if (!window.petKeyLinkEnabled?.()) {
          sideButtons.back = false;
          sideButtons.forward = false;
          return;
        }
        sideButtons[payload.button] = payload.down;
        if (payload.down) sideFxAt[payload.button] = performance.now();
        return;
      }
      if (!window.petKeyLinkEnabled?.()) {
        buttons.left = buttons.right = buttons.middle = false;
        state.mouseButtons = emptyMouseButtonDepths;
        state.mouseLeft = false;
        state.mouseRight = false;
        return;
      }
      buttons[payload.button] = payload.down;
      state.mouseButtons = {
        left: buttons.left ? 1 : 0,
        right: buttons.right ? 1 : 0,
        middle: buttons.middle ? 1 : 0,
      };
      state.mouseLeft = buttons.left || buttons.middle;
      state.mouseRight = buttons.right || buttons.middle;
      return;
    }
    if (payload.kind !== 'backgroundKey') return;
    markActivity();
    if (payload.down) {
      held.add(payload.code);
      const ctrl = held.has('ControlLeft') || held.has('ControlRight');
      const alt = held.has('AltLeft') || held.has('AltRight');
      if (ctrl && alt) {
        const shift = held.has('ShiftLeft') || held.has('ShiftRight');
        if (shift && payload.code === 'KeyT') {
          // 窗口穿透开启后鼠标完全落到桌面，必须留一个全局恢复键。
          if (stagePrefs.clickThrough) applyStagePrefs({ ...stagePrefs, clickThrough: false }, true);
          held.delete(payload.code);
          return;
        }
        if (payload.code === 'KeyB') {
          selectCharacter(selectedCharacter === '一二' ? '布布' : '一二');
          held.delete(payload.code);
          return;
        }
        if (payload.code === 'KeyQ') {
          window.petQuit?.();
          return;
        }
      }
      if (!window.petKeyLinkEnabled?.()) {
        held.delete(payload.code);
        state.keys = Array.from(held);
        return;
      }
      pushKeyProjection(payload.code);
    } else {
      held.delete(payload.code);
      if (!window.petKeyLinkEnabled?.()) {
        state.keys = Array.from(held);
        return;
      }
    }
    state.keys = Array.from(held);
  });
}

function emitPanelEvent(name: string, payload?: unknown): void {
  const tauri = (window as any).__TAURI__;
  const emit = tauri?.event?.emit;
  if (typeof emit !== 'function') return;
  try {
    void Promise.resolve(emit(name, payload)).catch?.(() => {});
  } catch { /* panel 未就绪时忽略 */ }
}

function publishPanelState(): void {
  emitPanelEvent('bubu-state', { character: selectedCharacter });
}

function hitHeadZone(clientX: number, clientY: number): 'head' | 'cheek' | null {
  const hit = lastHeadHit;
  if (!hit) return null;
  try {
    const px = clientX * (canvas.width / Math.max(1, canvas.clientWidth));
    const py = clientY * (canvas.height / Math.max(1, canvas.clientHeight));
    const point = hit.transform.inverse().transformPoint(new DOMPoint(px, py));
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const cheek = Boolean(hit.cheek && ctx.isPointInPath(hit.cheek, point.x, point.y));
    const head = ctx.isPointInPath(hit.path, point.x, point.y);
    ctx.restore();
    if (cheek) return 'cheek';
    return head ? 'head' : null;
  } catch {
    return null;
  }
}

function stageDragBegin(): void {
  const invoke = (window as any).__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') {
    try {
      void invoke('stage_drag_begin').catch?.(() => {});
    } catch { /* 非 Tauri 环境忽略 */ }
  }
}

function stageDragMove(): void {
  const invoke = (window as any).__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') {
    try {
      void invoke('stage_drag_move').catch?.(() => {});
    } catch { /* 非 Tauri 环境忽略 */ }
  }
}

function stageDragEnd(): void {
  const invoke = (window as any).__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') {
    try {
      void invoke('stage_drag_end').catch?.(() => {});
    } catch { /* 非 Tauri 环境忽略 */ }
  }
}

function installPanelBridge(): void {
  const tauri = (window as any).__TAURI__;
  if (typeof tauri?.event?.listen !== 'function') return;

  tauri.event.listen('bubu-prefs', ({ payload }: { payload: Partial<StagePrefs> }) => {
    if (!payload) return;
    lastStageWriteAt = Date.now();
    applyStagePrefs({ ...stagePrefs, ...payload }, false);
  });
  tauri.event.listen('bubu-look', () => applyLook(readLook()));
  tauri.event.listen('bubu-skin', ({ payload }: { payload?: { url?: string | null } }) => {
    const nextLook = readLook();
    void applyKeyboardSkin(payload?.url ?? null, nextLook.keyboard).then(() => applyLook(nextLook));
  });
  tauri.event.listen('bubu-command', ({ payload }: { payload?: { type?: string; character?: Character; kind?: string } }) => {
    if (!payload?.type) return;
    if (payload.type === 'role' && payload.character) {
      window.petSetState?.({ character: payload.character });
      publishPanelState();
      return;
    }
    if (payload.type === 'interact' && payload.kind) {
      const ok = window.petInteract?.(payload.kind as InteractKind | 'headRub') ?? false;
      emitPanelEvent('bubu-interact-result', { ok, kind: payload.kind });
      return;
    }
    if (payload.type === 'quit') {
      window.petQuit?.();
      return;
    }
    if (payload.type === 'close-stage') {
      window.petCloseStage?.();
      return;
    }
    if (payload.type === 'request-state') {
      publishPanelState();
      return;
    }
    if (payload.type === 'reset-input') window.petResetInput?.();
  });
  tauri.event.listen('bubu-state-request', publishPanelState);

  let lastMenuAt = 0;
  const openMenuAt = (x: number, y: number) => {
    if (exitStartedAt !== null) return;
    const now = Date.now();
    if (now - lastMenuAt < 240) return;
    lastMenuAt = now;
    window.petResetInput?.();
    emitPanelEvent('bubu-panel-open', {
      mode: 'menu',
      x: window.screenX + x,
      y: window.screenY + y,
    });
  };
  window.addEventListener('contextmenu', event => {
    event.preventDefault();
    openMenuAt(event.clientX, event.clientY);
  });

  // 舞台不能整窗设置系统拖拽区，否则 WebView 收不到真实鼠标事件：
  // 右键菜单、揉头、捏脸和拖动全部失效。这里只对空白/身体/键盘区域做原生拖动，
  // 头部和脸颊优先判定成互动。
  let gesture: {
    pointerId: number;
    startX: number;
    startY: number;
    zone: 'head' | 'cheek' | null;
    moved: boolean;
  } | null = null;
  window.addEventListener('pointerdown', event => {
    if (exitStartedAt !== null) return;
    if (event.button === 2) {
      event.preventDefault();
      openMenuAt(event.clientX, event.clientY);
      return;
    }
    if (event.button !== 0 || !canvas.contains(event.target as Node)) return;
    gesture = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      zone: hitHeadZone(event.clientX, event.clientY),
      moved: false,
    };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch { /* 指针捕获失败时仍可在窗口内移动 */ }
    if (!gesture.zone) stageDragBegin();
  }, true);
  let lastDragMove = 0;
  window.addEventListener('pointermove', event => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!gesture.moved) {
      if (Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < 5) return;
      gesture.moved = true;
      if (gesture.zone === 'head') {
        window.petInteract?.('headRub');
        return;
      }
      if (gesture.zone === 'cheek') {
        window.petInteract?.('cheekRub');
        return;
      }
    }
    if (gesture.zone) return;
    const now = performance.now();
    if (now - lastDragMove < 16) return;
    lastDragMove = now;
    stageDragMove();
  }, true);
  const endGesture = (event: PointerEvent) => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch { /* ignore */ }
    if (!gesture.zone) stageDragEnd();
    gesture = null;
  };
  window.addEventListener('pointerup', endGesture, true);
  window.addEventListener('pointercancel', endGesture, true);
  publishPanelState();
}

installTauriInput();
installWheelFallback();
installSideButtonFallback();
installPanelBridge();
window.petApplyLook = applyLook;
window.petApplyStagePrefs = applyStagePrefs;
window.petCloseStage = () => {
  const invoke = (window as any).__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') void invoke('close_stage').catch?.(() => {});
};
window.petQuit = () => {
  // 先播放 697/698.gif 还原的「蹬桌下班」退场动画，动画播完再由 finishExit() 真正退出。
  beginExit();
};
window.petInteract = (kind: InteractKind | 'headRub') => {
  if (stagePrefs.gameMode) return false;
  if (characterSwitch !== null || selectedCharacter !== (state.character ?? '一二')) return false;
  if (kind === 'headRub') {
    rubStartedAt = performance.now();
    return true;
  }
  if (kind === 'listen') {
    const now = performance.now();
    const currentlyOn = musicOverride === true
      || (musicOverride === null && musicShouldPlay());
    if (!currentlyOn) {
      // 手动听歌律动：不修改用户持久化的配饰配置，仅临时戴上耳机；关闭后自动摘回。
      headphones.cancelPendingIdle(now);
      musicOverride = true;
      if (activeIdle && isShortIdle(activeIdle.kind)) wakeFromIdle(true);
    } else {
      musicOverride = false;
    }
    cadence.input();
    syncHeadphonePreferences(performance.now(), false);
    syncMusicMonitor();
    return true;
  }
  if (kind === 'makeup' && (state.character ?? '一二') !== '一二') return false;
  if (kind === 'nosePick' && (state.character ?? '一二') !== '布布') return false;
  if (activeIdle || idleExit) return false;
  const now = performance.now();
  if (!actionRequiresHeadphonesOff(kind as StageIdleKind)) headphones.cancelPendingIdle(now);
  requestStartIdle(kind as StageIdleKind, now, true);
  return true;
};
window.petSetClickThrough = (enabled: boolean) => {
  applyStagePrefs({ ...stagePrefs, clickThrough: enabled }, true);
};
window.petTriggerRestReminder = () => {
  if (!stagePrefs.restReminder.enabled || restReminderState) return false;
  restDueAt = performance.now();
  return true;
};
if (restButton) {
  restButton.addEventListener('click', () => {
    if (restReminderState?.phase !== 'rubbing' || restReminderState.respondBy === null) return;
    dismissRestReminder(performance.now(), true);
    cadence.input();
  });
}
window.petKeyLinkEnabled = () => stageEnabled && stagePrefs.response && !stagePrefs.gameMode;
bootstrapKeyboardSkin(applyKeyboardSkin, builtinSkins);
resizeStageCanvas();
window.addEventListener('resize', resizeStageCanvas);
window.addEventListener('pointerdown', () => markActivity(), true);
window.addEventListener('keydown', () => markActivity(), true);
// 设置窗是独立页面，改了 localStorage 后通过 storage 事件实时同步到舞台主窗口。
window.addEventListener('storage', event => {
  if (event.key === 'redice.stagePrefs' && event.newValue) {
    applyStagePrefs(cachedStagePrefs(), false);
  }
});
// v1.34.0：舞台窗口隐藏（最小化/被遮挡到不可见）时暂停 rAF 绘制，恢复可见后首帧立即放行。
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    hiddenPaused = document.hidden;
    if (!hiddenPaused) {
      frameStats.lastFrameAt = -1;
      nextSlowFrameAt = 0;
      cadence.reset();
      lastHandsAt = performance.now();
      lastGazeAt = performance.now();
      window.petResetInput?.();
    }
    syncMusicMonitor();
    syncHeadphonePreferences(performance.now(), false);
  });
}
// v1.36.0：启动时按缓存偏好初始化耳机（出场动画期间先暂停，结束后自动戴）。
restartRestTimer(performance.now());
syncHeadphonePreferences(performance.now(), true);
syncMusicMonitor();
requestAnimationFrame(render);

async function syncStagePrefs(): Promise<void> {
  const next = await loadStagePrefs();
  if (next.enabled !== stageEnabled) {
    applyStagePrefs({ ...stagePrefs, enabled: next.enabled }, false);
    if (!next.enabled) window.petCloseStage?.();
    return;
  }
  // 舞台自己的改动会先写命令文件、再由宿主 0.9 秒轮询落盘。
  // 刚写过命令时不要立刻读回旧配置，否则会把用户刚点的开关顶回去。
  if (Date.now() - lastStageWriteAt < 2200) return;
  if (
    next.layout !== stagePrefs.layout ||
    next.reverse !== stagePrefs.reverse ||
    next.response !== stagePrefs.response ||
    next.gameMode !== stagePrefs.gameMode ||
    next.autoMusic !== stagePrefs.autoMusic ||
    next.powerSaving !== stagePrefs.powerSaving ||
    JSON.stringify(next.restReminder ?? {}) !== JSON.stringify(stagePrefs.restReminder) ||
    JSON.stringify(next.accessories ?? {}) !== JSON.stringify(stagePrefs.accessories ?? {})
  ) {
    applyStagePrefs(
      {
        ...stagePrefs,
        layout: next.layout,
        reverse: next.reverse,
        response: next.response,
        gameMode: next.gameMode,
        autoMusic: next.autoMusic,
        powerSaving: next.powerSaving,
        accessories: next.accessories,
        accessoryModel: next.accessoryModel,
        accessoryColor: next.accessoryColor,
      },
      false,
    );
  }
  // 宿主全局热键会写 stage_ui.json 解除穿透；这里回读并落到真实窗口。
  if (next.clickThrough !== stagePrefs.clickThrough) {
    stagePrefs.clickThrough = next.clickThrough;
    const invoke = (window as any).__TAURI__?.core?.invoke;
    if (typeof invoke === 'function') {
      void invoke('set_stage_ui', {
        clickThrough: next.clickThrough,
        scale: stagePrefs.scale,
      }).catch(() => {});
    }
  }
}
void syncStagePrefs();
setInterval(() => void syncStagePrefs(), 2000);

// v1.25.5：宿主退出请求轮询。托盘/设置/全局快捷键退出时宿主只写 exitRequest，
// 由舞台自己播「蹬桌下班」再 quit，四条退出路径表现一致。
async function syncExitRequest(): Promise<void> {
  if (exitStartedAt !== null) return;
  const invoke = (window as any).__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return;
  try {
    const ui = await invoke('stage_ui');
    const request = Number((ui as { exitRequest?: number } | null)?.exitRequest ?? 0);
    if (Number.isFinite(request) && request > handledExitRequest) {
      handledExitRequest = request;
      beginExit();
    }
  } catch {
    // 退出/重载期间拒绝调用属正常，忽略。
  }
}
void syncExitRequest();
setInterval(() => void syncExitRequest(), 400);

void sampleGaze();
setInterval(() => void sampleGaze(), 90);
// v1.36.0：听歌检测改为按需轮询（只在戴着耳机且页面可见时由 syncMusicMonitor 启动）。
