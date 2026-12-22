import { setupPetUi, type PanelKind, type SettingsTab } from './petUi';
import { builtinSkins } from './skins';
import { readLook, writeLook, type LookSettings } from './look';
import { cachedStagePrefs, loadStagePrefs, saveStagePrefs, type StagePrefs } from './stagePrefs';

const tauri = (window as any).__TAURI__;
const mode = (document.body.dataset.panelMode === 'settings' ? 'settings' : 'menu') as 'menu' | 'settings';

function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> | null {
  const fn = tauri?.core?.invoke;
  if (typeof fn !== 'function') return null;
  try {
    return fn(command, args) as Promise<T>;
  } catch {
    return null;
  }
}

function emit(name: string, payload?: unknown): void {
  const fn = tauri?.event?.emit;
  if (typeof fn !== 'function') return;
  try {
    void Promise.resolve(fn(name, payload)).catch?.(() => {});
  } catch { /* ignore */ }
}

function listen(name: string, handler: (payload: any) => void): void {
  const fn = tauri?.event?.listen;
  if (typeof fn !== 'function') return;
  try {
    void Promise.resolve(fn(name, (event: { payload: any }) => handler(event.payload))).catch?.(() => {});
  } catch { /* ignore */ }
}

function readSettingsPosition(): { x: number; y: number } | null {
  try {
    const raw = localStorage.getItem('redice.stageSettingsPos');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { x?: number; y?: number };
    if (typeof parsed.x !== 'number' || typeof parsed.y !== 'number') return null;
    return { x: parsed.x, y: parsed.y };
  } catch {
    return null;
  }
}

let prefs: StagePrefs = cachedStagePrefs();
const panelState: { character: '一二' | '布布' } = { character: '一二' };

(window as any).petGetState = () => panelState;
(window as any).petSetState = (next: { character?: '一二' | '布布' }) => {
  if (!next.character) return;
  panelState.character = next.character;
  emit('bubu-command', { type: 'role', character: next.character });
};
(window as any).petInteract = (kind: string) => {
  if (prefs.gameMode) return false;
  emit('bubu-command', { type: 'interact', kind });
  return true;
};
(window as any).petQuit = () => {
  // 舞台窗口负责先播「蹬桌下班」退场动画（约 2.7s）再退出；面板只发指令。
  // 若舞台窗口不在（异常情况），3.2s 后兜底直接退出，避免点了没反应。
  emit('bubu-command', { type: 'quit' });
  window.setTimeout(() => { void invoke('quit'); }, 3200);
};
(window as any).petResetInput = () => { /* 独立面板不持有键鼠状态 */ };

function clampPosition(x: number, y: number, width: number, height: number): { x: number; y: number } {
  const maxX = Math.max(8, window.screen.availWidth - width - 8);
  const maxY = Math.max(8, window.screen.availHeight - height - 8);
  return {
    x: Math.max(8, Math.min(x, maxX)),
    y: Math.max(8, Math.min(y, maxY)),
  };
}

const controller = setupPetUi({
  mode,
  skins: builtinSkins,
  currentSkin: () => localStorage.getItem('redice.keyboardSkin') ?? builtinSkins[0]?.name ?? '',
  applySkin: async url => {
    emit('bubu-skin', { url });
  },
  applyLook: (next: LookSettings) => {
    writeLook(next);
    emit('bubu-look', next);
  },
  readLook,
  stagePrefs: () => prefs,
  applyStagePrefs: next => {
    prefs = { ...next };
    void saveStagePrefs(prefs);
    emit('bubu-prefs', prefs);
  },
  closeStage: () => { void invoke('close_stage'); },
  showPanel: (kind: PanelKind, x: number | null, y: number | null, width: number, height: number) => {
    const size = {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
    let pos: { x: number | null; y: number | null } = { x, y };
    if (x !== null && y !== null) pos = clampPosition(x, y, size.width, size.height);
    void invoke('panel_show', { kind, ...pos, ...size });
    emit('bubu-state-request');
  },
  hidePanel: kind => { void invoke('panel_hide', { kind }); },
  requestSettings: (tab: SettingsTab = 'stage') => {
    const saved = readSettingsPosition();
    const menuWidth = 318;
    let x = saved?.x ?? (window.screenX + menuWidth + 18);
    let y = saved?.y ?? window.screenY;
    const size = { width: 560, height: Math.max(520, Math.min(700, window.screen.availHeight - 24)) };
    if (x + size.width > window.screen.availWidth - 8) x = window.screenX - size.width - 10;
    const pos = clampPosition(x, y, size.width, size.height);
    emit('bubu-panel-open', { mode: 'settings', tab, x: pos.x, y: pos.y });
  },
});

listen('bubu-panel-open', payload => {
  if (!payload || payload.mode !== mode) return;
  const width = mode === 'menu' ? 318 : 560;
  const height = mode === 'menu' ? 420 : Math.max(520, Math.min(700, window.screen.availHeight - 24));
  let x = Number(payload.x ?? window.screenX);
  let y = Number(payload.y ?? window.screenY);
  if (mode === 'settings') {
    const saved = readSettingsPosition();
    if (saved) {
      x = saved.x;
      y = saved.y;
    }
  }
  const pos = clampPosition(x, y, width, height);
  if (mode === 'menu') {
    controller.openMenu(pos.x, pos.y);
    void loadStagePrefs().then(next => {
      prefs = next;
      controller.refresh();
    });
  } else {
    void loadStagePrefs().then(next => {
      prefs = next;
      controller.openSettings(pos.x, pos.y, (payload.tab ?? 'stage') as SettingsTab);
    });
  }
});

listen('bubu-state', payload => {
  if (payload?.character === '一二' || payload?.character === '布布') {
    panelState.character = payload.character;
    controller.refresh();
  }
});
listen('bubu-prefs', payload => {
  if (!payload) return;
  prefs = { ...prefs, ...payload };
  controller.refresh();
});
listen('bubu-look', () => controller.refresh());

window.addEventListener('focus', () => {
  void loadStagePrefs().then(next => {
    prefs = next;
    controller.refresh();
  });
});

window.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (mode === 'menu') {
    controller.closeMenu();
  } else {
    controller.closeSettings();
  }
});

// 菜单失焦即收起，避免挡住桌面；设置窗允许在任意位置长时间停留。
window.addEventListener('blur', () => {
  if (mode !== 'menu') return;
  window.setTimeout(() => controller.closeMenu(), 120);
});

void loadStagePrefs().then(next => {
  prefs = next;
  controller.refresh();
  // 浏览器里直接预览 menu.html / settings.html 时没有 Tauri，也要把内容显示出来。
  if (!tauri?.core?.invoke) {
    if (mode === 'menu') controller.openMenu(0, 0);
    else controller.openSettings(0, 0, 'stage');
  }
});
