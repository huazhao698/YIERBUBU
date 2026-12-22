import type { Character } from '../vendor/redice/src/bearScene';
import type { KeyboardLayout } from '../vendor/redice/src/keyboard';
import {
  defaultLook, KEYBOARD_STYLE_LABELS, MOUSE_FINISH_LABELS, MOUSE_TONE_LABELS,
  type KeyboardLook, type LookSettings,
} from './look';
import {
  accessoryFor, clampScale, REST_REMINDER_MINUTES, STAGE_SCALES, STAGE_SCALE_MAX, STAGE_SCALE_MIN,
  type StagePrefs, type StageAccessoryModel, type StageRestReminder,
} from './stagePrefs';
import {
  AIRPODS_MAX_COLORS, BEIHAI_BEAR_COLORS,
} from '../vendor/redice/src/accessories';
import avatarUrl from './assets/avatar.png';

type SkinItem = { name: string; url: string };
export type PetUiMode = 'stage' | 'menu' | 'settings';
export type PanelKind = 'menu' | 'settings';
export type SettingsTab = 'stage' | 'keyboard' | 'mouse';

export interface PetUiController {
  openMenu: (x: number, y: number) => void;
  openSettings: (x: number, y: number, tab?: SettingsTab) => void;
  closeMenu: () => void;
  closeSettings: () => void;
  refresh: () => void;
}

interface PetUiOptions {
  skins: SkinItem[];
  currentSkin: () => string;
  applySkin: (url: string | null, keyboard?: KeyboardLook) => Promise<void>;
  applyLook: (look: LookSettings) => void;
  readLook: () => LookSettings;
  stagePrefs: () => StagePrefs;
  applyStagePrefs: (prefs: StagePrefs) => void;
  closeStage: () => void;
  mode?: PetUiMode;
  setPanel?: (visible: boolean) => void;
  showPanel?: (kind: PanelKind, x: number | null, y: number | null, width: number, height: number) => void;
  hidePanel?: (kind: PanelKind) => void;
  requestSettings?: (tab?: SettingsTab) => void;
}

const SKIN_KEY = 'redice.keyboardSkin';
const CUSTOM_KEY = 'redice.keyboardSkinCustom';

function readSkin(): string {
  return localStorage.getItem(SKIN_KEY) ?? '背景_01.jpg';
}

function saveSkin(name: string): void {
  localStorage.setItem(SKIN_KEY, name);
}

function createButton(label: string, className = ''): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (className) button.className = className;
  return button;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function compressImage(file: File, maxSize = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('图片无法解析'));
      image.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function clampMenuHeight(height: number): number {
  return Math.max(120, Math.min(height, Math.max(140, window.screen.availHeight - 24)));
}

function settingsHeight(): number {
  return Math.max(520, Math.min(700, window.screen.availHeight - 24));
}

export function setupPetUi({
  skins, currentSkin, applySkin, applyLook, readLook: loadLook,
  stagePrefs, applyStagePrefs, closeStage, setPanel,
  mode = 'stage', showPanel, hidePanel, requestSettings,
}: PetUiOptions): PetUiController {
  document.getElementById('pet-ui')?.remove();
  const root = document.createElement('div');
  root.id = 'pet-ui';
  document.body.appendChild(root);

  let look: LookSettings = loadLook();
  const isPanel = mode !== 'stage';
  const readStage = (): StagePrefs => stagePrefs();
  const roleName = (): Character => (window.petGetState?.().character as Character) ?? '一二';
  let roleButtons: HTMLButtonElement[] = [];
  const refreshRole = () => {
    roleButtons.forEach(button => {
      button.classList.toggle('active', button.dataset.role === roleName());
    });
  };

  const setStageEnabled = (enabled: boolean) => {
    const current = stagePrefs();
    applyStagePrefs({ ...current, enabled });
    const knob = root.querySelector<HTMLButtonElement>('[data-switch="stage"]');
    if (knob) {
      knob.classList.toggle('on', enabled);
      knob.setAttribute('aria-checked', enabled ? 'true' : 'false');
    }
    window.petResetInput?.();
  };

  const toast = (text: string) => {
    if (readStage().gameMode && mode !== 'settings') return;
    const tip = document.createElement('div');
    tip.className = 'pet-toast';
    tip.textContent = text;
    root.appendChild(tip);
    requestAnimationFrame(() => tip.classList.add('show'));
    setTimeout(() => {
      tip.classList.remove('show');
      setTimeout(() => tip.remove(), 260);
    }, 1500);
  };

  const settings = document.createElement('div');
  settings.className = `pet-settings${mode === 'menu' ? ' hidden' : ''}`;
  settings.innerHTML = `
    <div class="pet-panel-head" data-drag-handle="1">
      <div class="pet-panel-title">
        <img class="pet-panel-avatar" src="${avatarUrl}" alt="" />
        <div class="pet-panel-title-text">
          <strong>布布一二 · 键鼠舞台</strong>
          <small>拖动标题栏可移到屏幕任意位置 · 不再遮挡桌宠</small>
        </div>
      </div>
      <div class="pet-panel-tools">
        <button type="button" data-panel="preview" title="收起内容，只留标题条">收起</button>
        <button type="button" data-close="settings" aria-label="关闭">×</button>
      </div>
    </div>
    <div class="pet-panel-meta">
      <span class="pet-meta-pill" data-pill="stage"><i></i><span data-pill-text="stage">舞台</span></span>
      <span class="pet-meta-pill" data-pill="response"><i></i><span data-pill-text="response">键鼠响应</span></span>
      <span class="pet-meta-pill" data-pill="game"><i></i><span data-pill-text="game">游戏模式</span></span>
      <span class="pet-meta-note">独立窗口 · 可自由移动</span>
    </div>
    <div class="pet-panel-body">
      <div class="pet-role-strip">
        <div class="pet-role-row"></div>
        <span class="pet-role-hint">切换角色会播放换班动画</span>
      </div>
      <div class="pet-tabs" role="tablist">
        <button type="button" class="pet-tab active" data-tab="stage"><span>🖥️</span>舞台</button>
        <button type="button" class="pet-tab" data-tab="keyboard"><span>⌨️</span>键盘</button>
        <button type="button" class="pet-tab" data-tab="mouse"><span>🖱️</span>鼠标</button>
      </div>
      <div class="pet-tab-panels">
        <div class="pet-tab-panel" data-tab-panel="stage">
          <section>
            <h4>舞台状态 <span>与经典窗口共用同一只桌宠</span></h4>
            <div class="pet-card">
              <div class="pet-setting-line">
                <div class="pet-setting-copy">
                  <b>开启键鼠舞台</b>
                  <p>关闭后收起舞台，立即回到经典桌宠；设置、插件与聊天状态都会保留。</p>
                </div>
                <button type="button" class="pet-switch" data-switch="stage" role="switch"></button>
              </div>
              <div class="pet-setting-line">
                <div class="pet-setting-copy">
                  <b>键鼠响应</b>
                  <p>开启后真实键盘和鼠标才驱动手臂与视线；默认关闭，只保留桌面外观。</p>
                </div>
                <button type="button" class="pet-switch" data-switch="response" role="switch"></button>
              </div>
              <div class="pet-setting-line">
                <div class="pet-setting-copy">
                  <b>键鼠反向</b>
                  <p>键盘与鼠标转 180° 面向桌宠，左右键位和握持手同步互换。</p>
                </div>
                <button type="button" class="pet-switch" data-switch="reverse" role="switch"></button>
              </div>
            </div>
          </section>
          <section>
            <h4>桌面行为 <span>游戏时建议开启</span></h4>
            <div class="pet-card">
              <div class="pet-setting-line">
                <div class="pet-setting-copy">
                  <b>窗口穿透</b>
                  <p>只保留舞台外观，鼠标完全落到桌面；Ctrl+Alt+Shift+T 可紧急恢复。</p>
                </div>
                <button type="button" class="pet-switch" data-switch="click" role="switch"></button>
              </div>
              <div class="pet-setting-line">
                <div class="pet-setting-copy">
                  <b>游戏模式 · 全局勿打扰</b>
                  <p>暂停互动、待机演出与键鼠响应，避免游戏时抢焦点或打断操作。</p>
                </div>
                <button type="button" class="pet-switch" data-switch="game" role="switch"></button>
              </div>
              <div class="pet-setting-line">
                <div class="pet-setting-copy">
                  <b>省电模式</b>
                  <p>常规渲染降到 30fps、深睡待机 8fps，并降低听歌检测频率；画面更省电，手感略低一档。</p>
                </div>
                <button type="button" class="pet-switch" data-switch="powerSaving" role="switch"></button>
              </div>
            </div>
          </section>
          <section>
            <h4>键盘配列 <span>60 / 87 / 98 / 104 / 108</span></h4>
            <div class="pet-card">
              <div class="pet-chip-row" data-row="kblayout"></div>
            </div>
          </section>
          <section>
            <h4>舞台尺寸 <span>20% – 150%</span></h4>
            <div class="pet-scale-box">
              <div class="pet-scale-presets" data-row="scalePreset"></div>
              <label class="pet-slider">
                <span>滑动调节</span>
                <input type="range" min="20" max="150" step="1" data-scale-range="panel" />
                <output data-scale-output="panel"></output>
              </label>
              <label class="pet-number">
                <span>精确数值</span>
                <input type="number" min="20" max="150" step="1" data-scale-number="panel" />
                <em>%</em>
              </label>
            </div>
            <p class="pet-hint">固定档位、滑杆和数字输入三向同步；窗口从中心缩放并自动夹在当前屏幕内。</p>
          </section>
          <section>
            <h4>耳机配饰与听歌律动 <span>v1.36 按角色记忆</span></h4>
            <div class="pet-card">
              <div class="pet-sub-label">常驻配饰 <em data-accessory-role></em></div>
              <div class="pet-chip-row" data-row="accessoryModel"></div>
              <div class="pet-sub-label">配饰配色</div>
              <div class="pet-chip-row" data-row="accessoryColor"></div>
              <div class="pet-setting-line">
                <div class="pet-setting-copy">
                  <b>听歌自动摇摆</b>
                  <p>检测到受支持的音乐播放器正在放歌、且当前角色戴着耳机时，跟着节拍摇摆；关闭后仍可从互动菜单「🎧 听歌律动」手动开启。</p>
                </div>
                <button type="button" class="pet-switch" data-switch="autoMusic" role="switch"></button>
              </div>
            </div>
            <p class="pet-hint">配饰：BearPods Max（6 色）/ BearPods（EarPods）/ 北海巨熊（4 色）；一二和布布分别记住自己的型号与配色。选「关闭」时平时不戴耳机；检测到系统音乐时仍会临时戴上 BearPods Max 跟着节拍摇摆，停止播放后自动摘回。</p>
          </section>
          <section>
            <h4>久坐休息提醒 <span>对齐上游 RedIce007 新功能</span></h4>
            <div class="pet-card">
              <div class="pet-setting-line">
                <div class="pet-setting-copy">
                  <b>开启休息提醒</b>
                  <p>到点后桌宠会揉脸提醒并弹出「休息时间到」云朵按钮；点它伸个懒腰再继续。游戏模式、换班和手动互动期间会自动顺延。</p>
                </div>
                <button type="button" class="pet-switch" data-switch="restReminder" role="switch"></button>
              </div>
              <div class="pet-sub-label">提醒间隔</div>
              <div class="pet-chip-row" data-row="restMinutes"></div>
              <div class="pet-sub-label">计时条件</div>
              <div class="pet-chip-row" data-row="restCondition"></div>
            </div>
            <p class="pet-hint">「避开摸鱼/玩手机」会在桌宠自己摸鱼或玩手机时重新计时；关闭提醒后不影响其他待机与互动。</p>
          </section>
          <p class="pet-hint">右键菜单和本设置页都是独立窗口：可以拖到舞台范围之外，不会被舞台窗口裁剪。</p>
        </div>
        <div class="pet-tab-panel hidden" data-tab-panel="keyboard">
          <section>
            <h4>键盘皮肤 <span>内置图 + 自定义上传</span></h4>
            <div class="pet-skin-grid"></div>
            <div class="pet-sub-label">裁剪取景</div>
            <div class="pet-chip-row crop-grid" data-row="cropPreset"></div>
          </section>
          <section>
            <h4>键盘样式 <span>侧透霓虹 / 透明水晶</span></h4>
            <div class="pet-card">
              <div class="pet-chip-row" data-row="kbstyle"></div>
              <div class="pet-setting-line pet-inline-row">
                <b>显示方式</b>
                <div class="pet-chip-row compact" data-row="mode"></div>
              </div>
              <label class="pet-slider">
                <span>左右裁剪</span>
                <input type="range" min="0" max="100" step="1" data-range="focusX" />
                <output data-output="focusX"></output>
              </label>
              <label class="pet-slider">
                <span>上下裁剪</span>
                <input type="range" min="0" max="100" step="1" data-range="focusY" />
                <output data-output="focusY"></output>
              </label>
              <label class="pet-slider">
                <span>画面缩放</span>
                <input type="range" min="100" max="250" step="5" data-range="zoom" />
                <output data-output="zoom"></output>
              </label>
            </div>
            <p class="pet-hint">平铺保留完整双主角；铺满用裁剪定位取景。缩放对两种模式都生效。</p>
            <p class="pet-hint">推荐搭配：暗夜金属 + 碳纤维 + 香槟金 · 霓虹侧透 + 霓虹光效 + 电光青 · 樱花果冻 + 珠光贝母 + 樱花粉 · 黑金限定 + 金属拉丝 + 暖金。按键投影、长按拖尾和滚轮刻度的配色都会跟着这里的键盘样式走。</p>
          </section>
        </div>
        <div class="pet-tab-panel hidden" data-tab-panel="mouse">
          <section>
            <h4>鼠标外观 <span>样式 × 配色</span></h4>
            <div class="pet-card">
              <div class="pet-sub-label">鼠标样式</div>
              <div class="pet-chip-row" data-row="mfinish"></div>
              <div class="pet-sub-label">鼠标配色</div>
              <div class="pet-chip-row" data-row="mtone"></div>
            </div>
            <p class="pet-hint">「跟随角色」会按一二 / 布布自动切换粉、青两色；握鼠爪和按键高光会同步。滚轮上下滚动与侧键（◀ 后退 / ▶ 前进）的刻度反馈会自动跟随当前键盘配色。</p>
          </section>
          <section>
            <h4>养眼提示 <span>小窗与大屏都保留轮廓</span></h4>
            <div class="pet-card">
              <p class="pet-hint">舞台已把键帽、鼠标和手臂分开绘制；缩放时键帽文字会按比例收细，但仍保留完整轮廓。遇到模糊时优先检查画质与缩放档位。</p>
            </div>
          </section>
        </div>
      </div>
    </div>
    <div class="pet-panel-foot">
      <button type="button" data-action="reset-skin">恢复默认外观</button>
      <button type="button" data-action="quit" class="danger">退出桌宠</button>
    </div>
  `;
  root.appendChild(settings);

  const menu = document.createElement('div');
  menu.className = `pet-menu${mode === 'settings' ? ' hidden' : ''}`;
  menu.innerHTML = `
    <div class="pet-menu-head" data-drag-handle="1">
      <img class="pet-menu-avatar" src="${avatarUrl}" alt="" />
      <div class="pet-menu-head-text">
        <b>布布一二</b>
        <small>键鼠舞台 · 互动菜单</small>
      </div>
      <span class="pet-menu-badge" data-state="badge">舞台</span>
    </div>
    <div class="pet-menu-section">互动</div>
    <button type="button" class="pet-menu-item" data-action="toggle-interact">
      <span class="pet-menu-icon">🍜</span><span class="pet-menu-copy"><b>吃喝玩乐</b><small>吃饭 · 喝茶 · 揉脸 · 小动作</small></span><span class="menu-arrow">›</span>
    </button>
    <div class="pet-submenu pet-submenu-grid hidden" data-submenu="interact">
      <button type="button" data-action="interact" data-kind="noodle"><span>🍜</span>吃泡面</button>
      <button type="button" data-action="interact" data-kind="drumstick"><span>🍗</span>吃鸡腿</button>
      <button type="button" data-action="interact" data-kind="cookie"><span>🍪</span>吃饼干</button>
      <button type="button" data-action="interact" data-kind="tea"><span>🍵</span>喝热茶</button>
      <button type="button" data-action="interact" data-kind="boba"><span>🧋</span>喝奶茶</button>
      <button type="button" data-action="interact" data-kind="cola"><span>🥤</span>喝可乐</button>
      <button type="button" data-action="interact" data-kind="cheekRub"><span>🥰</span>揉揉脸</button>
      <button type="button" data-action="interact" data-kind="stretch"><span>🙌</span>伸懒腰</button>
      <button type="button" data-action="interact" data-kind="whistle"><span>🎵</span>吹口哨</button>
      <button type="button" data-action="interact" data-kind="headRub"><span>🤍</span>摸摸头</button>
      <button type="button" data-action="interact" data-kind="makeup" data-role-only="一二"><span>🎀</span>补个妆</button>
      <button type="button" data-action="interact" data-kind="nosePick" data-role-only="布布"><span>👃</span>抠鼻屎</button>
      <button type="button" data-action="interact" data-kind="headStack"><span>🧸</span>叠叠乐</button>
      <button type="button" data-action="interact" data-kind="listen"><span>🎧</span>听歌律动</button>
    </div>
    <div class="pet-menu-section">舞台控制</div>
    <button type="button" class="pet-menu-item" data-action="toggle-response">
      <span class="pet-menu-icon">⌨️</span><span class="pet-menu-copy"><b>键鼠响应</b><small>真实键鼠驱动手臂与视线</small></span><span class="menu-state" data-state="response">关</span>
    </button>
    <button type="button" class="pet-menu-item" data-action="toggle-click">
      <span class="pet-menu-icon">🫥</span><span class="pet-menu-copy"><b>窗口穿透</b><small>只显示外观，不挡桌面操作</small></span><span class="menu-state" data-state="click">关</span>
    </button>
    <button type="button" class="pet-menu-item" data-action="toggle-game">
      <span class="pet-menu-icon">🎮</span><span class="pet-menu-copy"><b>游戏模式</b><small>全局勿打扰 · 暂停互动</small></span><span class="menu-state" data-state="game">关</span>
    </button>
    <button type="button" class="pet-menu-item" data-action="toggle-scale">
      <span class="pet-menu-icon">📐</span><span class="pet-menu-copy"><b>尺寸缩放</b><small>档位 · 滑杆 · 精确数值</small></span><span class="menu-state" data-state="scale">100%</span>
    </button>
    <div class="pet-submenu pet-scale-menu hidden" data-submenu="scale">
      <div class="pet-scale-presets" data-row="scalePresetMenu"></div>
      <label class="pet-slider">
        <span>滑动</span>
        <input type="range" min="20" max="150" step="1" data-scale-range="menu" />
        <output data-scale-output="menu"></output>
      </label>
      <label class="pet-number">
        <span>数值</span>
        <input type="number" min="20" max="150" step="1" data-scale-number="menu" />
        <em>%</em>
      </label>
    </div>
    <button type="button" class="pet-menu-item" data-action="toggle-stage">
      <span class="pet-menu-icon">🖥️</span><span class="pet-menu-copy"><b>键鼠舞台</b><small>关闭后回到经典窗口</small></span><span class="menu-state" data-state="stage">关</span>
    </button>
    <div class="menu-sep"></div>
    <button type="button" class="pet-menu-item" data-action="settings">
      <span class="pet-menu-icon">⚙️</span><span class="pet-menu-copy"><b>舞台设置</b><small>舞台 · 键盘 · 鼠标 · 尺寸</small></span><span class="menu-arrow">›</span>
    </button>
    <button type="button" class="pet-menu-item" data-action="change-skin">
      <span class="pet-menu-icon">🖼️</span><span class="pet-menu-copy"><b>更换键盘背景</b><small>打开键盘页，上传或切换内置图</small></span><span class="menu-arrow">›</span>
    </button>
    <button type="button" class="pet-menu-item" data-action="switch-role">
      <span class="pet-menu-icon">🔄</span><span class="pet-menu-copy"><b>切换角色</b><small>一二 ⇄ 布布</small></span><kbd>Ctrl+Alt+B</kbd>
    </button>
    <button type="button" class="pet-menu-item danger" data-action="quit">
      <span class="pet-menu-icon">🚪</span><span class="pet-menu-copy"><b>退出桌宠</b><small>关闭舞台与主程序</small></span><kbd>Ctrl+Alt+Q</kbd>
    </button>
  `;
  root.appendChild(menu);

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/jpeg,image/webp';
  fileInput.style.display = 'none';
  root.appendChild(fileInput);

  const roleRow = settings.querySelector('.pet-role-row')!;
  for (const role of ['一二', '布布'] as Character[]) {
    const button = createButton(role, 'pet-role');
    button.dataset.role = role;
    button.addEventListener('click', () => {
      window.petSetState?.({ character: role });
      refreshRole();
      refreshControls();
      rebuildAccessoryRows();
      toast(`已切换到${role}`);
    });
    roleRow.appendChild(button);
    roleButtons.push(button);
  }

  const stageSwitch = settings.querySelector<HTMLButtonElement>('[data-switch="stage"]')!;
  const reverseSwitch = settings.querySelector<HTMLButtonElement>('[data-switch="reverse"]')!;
  const responseSwitch = settings.querySelector<HTMLButtonElement>('[data-switch="response"]')!;
  const clickSwitch = settings.querySelector<HTMLButtonElement>('[data-switch="click"]')!;
  const gameSwitch = settings.querySelector<HTMLButtonElement>('[data-switch="game"]')!;
  const powerSavingSwitch = settings.querySelector<HTMLButtonElement>('[data-switch="powerSaving"]')!;
  const autoMusicSwitch = settings.querySelector<HTMLButtonElement>('[data-switch="autoMusic"]')!;
  const restReminderSwitch = settings.querySelector<HTMLButtonElement>('[data-switch="restReminder"]')!;

  stageSwitch.addEventListener('click', () => {
    const enabled = readStage().enabled;
    setStageEnabled(!enabled);
    if (enabled) {
      toast('正在关闭键鼠舞台…');
      window.setTimeout(() => closeStage(), 600);
    } else {
      toast('键鼠舞台已开启');
    }
    refreshControls();
  });
  reverseSwitch.addEventListener('click', () => {
    applyStagePrefs({ ...readStage(), reverse: !readStage().reverse });
    refreshControls();
  });
  responseSwitch.addEventListener('click', () => {
    const response = !readStage().response;
    applyStagePrefs({ ...readStage(), response });
    refreshControls();
    toast(response ? '键鼠响应已开启' : '键鼠响应已关闭，仅保留外观与待机');
  });
  clickSwitch.addEventListener('click', () => {
    const clickThrough = !readStage().clickThrough;
    applyStagePrefs({ ...readStage(), clickThrough });
    refreshControls();
    toast(clickThrough ? '窗口穿透已开启，Ctrl+Alt+Shift+T 可恢复' : '窗口穿透已关闭');
  });
  gameSwitch.addEventListener('click', () => {
    const gameMode = !readStage().gameMode;
    applyStagePrefs({ ...readStage(), gameMode });
    refreshControls();
    toast(gameMode ? '游戏模式：全局勿打扰' : '游戏模式已关闭');
  });
  autoMusicSwitch.addEventListener('click', () => {
    const autoMusic = !readStage().autoMusic;
    applyStagePrefs({ ...readStage(), autoMusic });
    refreshControls();
    toast(autoMusic ? '听歌自动摇摆已开启' : '听歌自动摇摆已关闭（仍可手动开启听歌律动）');
  });
  powerSavingSwitch.addEventListener('click', () => {
    const powerSaving = !readStage().powerSaving;
    applyStagePrefs({ ...readStage(), powerSaving });
    refreshControls();
    toast(powerSaving ? '省电模式已开启：30fps / 待机 15fps / 深睡 8fps' : '省电模式已关闭：恢复 60fps');
  });
  restReminderSwitch.addEventListener('click', () => {
    const current = readStage();
    const enabled = !current.restReminder.enabled;
    applyStagePrefs({ ...current, restReminder: { ...current.restReminder, enabled } });
    refreshControls();
    toast(enabled ? `休息提醒已开启：每 ${current.restReminder.minutes} 分钟` : '休息提醒已关闭');
  });

  const accessoryModelRow = settings.querySelector<HTMLElement>('[data-row="accessoryModel"]')!;
  const accessoryColorRow = settings.querySelector<HTMLElement>('[data-row="accessoryColor"]')!;
  const accessoryRoleLabel = settings.querySelector<HTMLElement>('[data-accessory-role]')!;
  const accessoryModelLabels: Record<StageAccessoryModel, string> = {
    off: '关闭',
    airpodsMax: 'BearPods Max',
    earPods: 'BearPods（EarPods）',
    beihaiBear: '北海巨熊',
  };
  const saveAccessoryChoice = (patch: Partial<{ model: StageAccessoryModel; color: string }>) => {
    const current = readStage();
    const role = roleName();
    const choice = { ...accessoryFor(current, role), ...patch };
    const accessories = {
      '一二': accessoryFor(current, '一二'),
      '布布': accessoryFor(current, '布布'),
      ...(current.accessories ?? {}),
      [role]: choice,
    };
    applyStagePrefs({
      ...current,
      accessories,
      // 旧字段跟随当前角色，兼容旧版读取与打包自检。
      accessoryModel: choice.model,
      accessoryColor: choice.color,
    });
  };
  const accessoryColorEntries = (model: StageAccessoryModel) => {
    if (model === 'airpodsMax') return AIRPODS_MAX_COLORS.map(c => ({ value: c.id as string, label: c.label }));
    if (model === 'beihaiBear') return BEIHAI_BEAR_COLORS.map(c => ({ value: c.id as string, label: c.label }));
    return [];
  };
  const rebuildAccessoryRows = () => {
    const current = readStage();
    const role = roleName();
    const choice = accessoryFor(current, role);
    accessoryRoleLabel.textContent = `（当前：${role}）`;
    makeChips(
      accessoryModelRow,
      (Object.keys(accessoryModelLabels) as StageAccessoryModel[])
        .map(value => ({ value, label: accessoryModelLabels[value] })),
      value => value === choice.model,
      value => {
        // 切型号时配色 id 不通用（Max 6 色 / 北海巨熊 4 色），回到「随角色默认」。
        saveAccessoryChoice({ model: value, color: '' });
        refreshControls();
        rebuildAccessoryRows();
        toast(`${role}常驻配饰：${accessoryModelLabels[value]}`);
      },
    );
    const colorEntries = accessoryColorEntries(choice.model);
    if (!colorEntries.length) {
      accessoryColorRow.innerHTML = '<span class="pet-hint">该配饰不需要额外配色选择。</span>';
    } else {
      makeChips(
        accessoryColorRow,
        [
          { value: '', label: choice.model === 'beihaiBear' ? '随角色（一二粉 / 布布黑）' : '随角色默认' },
          ...colorEntries,
        ],
        value => value === choice.color,
        value => {
          saveAccessoryChoice({ color: value });
          refreshControls();
          rebuildAccessoryRows();
        },
      );
    }
  };

  const grid = settings.querySelector('.pet-skin-grid')!;
  const refreshSkins = () => {
    const selected = currentSkin();
    grid.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach(button => {
      button.classList.toggle('active', button.dataset.skin === selected);
    });
  };

  const applyKeyboard = (patch: Partial<KeyboardLook>) => {
    look = { ...look, keyboard: { ...look.keyboard, ...patch } };
    applyLook(look);
    refreshControls();
  };

  const applyMouse = (patch: Partial<LookSettings['mouse']>) => {
    look = { ...look, mouse: { ...look.mouse, ...patch } };
    applyLook(look);
    refreshControls();
  };

  const useSkin = async (url: string | null, name: string) => {
    await applySkin(url, look.keyboard);
    applyLook(look);
    saveSkin(name);
    refreshSkins();
  };

  const makeChips = <T extends string>(
    row: HTMLElement,
    entries: Array<{ value: T; label: string }>,
    isActive: (value: T) => boolean,
    onSelect: (value: T) => void,
  ) => {
    row.innerHTML = '';
    for (const entry of entries) {
      const chip = createButton(entry.label, 'pet-chip');
      chip.dataset.value = entry.value;
      chip.classList.toggle('active', isActive(entry.value));
      chip.addEventListener('click', () => onSelect(entry.value));
      row.appendChild(chip);
    }
  };

  const styleRow = settings.querySelector<HTMLElement>('[data-row="kbstyle"]')!;
  const layoutRow = settings.querySelector<HTMLElement>('[data-row="kblayout"]')!;
  const modeRow = settings.querySelector<HTMLElement>('[data-row="mode"]')!;
  const finishRow = settings.querySelector<HTMLElement>('[data-row="mfinish"]')!;
  const toneRow = settings.querySelector<HTMLElement>('[data-row="mtone"]')!;
  const cropRow = settings.querySelector<HTMLElement>('[data-row="cropPreset"]')!;
  const scalePresetRow = settings.querySelector<HTMLElement>('[data-row="scalePreset"]')!;
  const scalePresetMenuRow = menu.querySelector<HTMLElement>('[data-row="scalePresetMenu"]')!;
  const restMinutesRow = settings.querySelector<HTMLElement>('[data-row="restMinutes"]')!;
  const restConditionRow = settings.querySelector<HTMLElement>('[data-row="restCondition"]')!;
  const setRestReminder = (patch: Partial<StageRestReminder>) => {
    const current = readStage();
    applyStagePrefs({ ...current, restReminder: { ...current.restReminder, ...patch } });
    refreshControls();
  };
  makeChips(
    restMinutesRow,
    REST_REMINDER_MINUTES.map(value => ({ value: String(value), label: `${value} 分钟` })),
    value => Number(value) === readStage().restReminder.minutes,
    value => setRestReminder({ minutes: Number(value) }),
  );
  makeChips(
    restConditionRow,
    [
      { value: 'noFishing', label: '避开摸鱼/玩手机' },
      { value: 'interval', label: '固定间隔' },
    ],
    value => value === readStage().restReminder.condition,
    value => setRestReminder({ condition: value as StageRestReminder['condition'] }),
  );
  let scaleTimer: number | null = null;

  const showScaleValue = (scale: number) => {
    for (const scope of ['panel', 'menu']) {
      const range = root.querySelector<HTMLInputElement>(`[data-scale-range="${scope}"]`);
      const number = root.querySelector<HTMLInputElement>(`[data-scale-number="${scope}"]`);
      const output = root.querySelector<HTMLOutputElement>(`[data-scale-output="${scope}"]`);
      const value = Math.round(scale * 100);
      if (range) range.value = String(value);
      if (number && document.activeElement !== number) number.value = String(value);
      if (output) output.textContent = `${value}%`;
    }
    root.querySelectorAll<HTMLElement>('[data-scale-preset]').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.scalePreset === String(Math.round(scale * 100)));
    });
  };

  const requestMenuResize = () => {
    if (mode !== 'menu' || !showPanel) return;
    window.requestAnimationFrame(() => {
      const height = clampMenuHeight(menu.scrollHeight);
      showPanel('menu', null, null, 318, height);
    });
  };

  const setStageScale = (raw: number, immediate = false) => {
    const scale = clampScale(raw / 100, 1);
    showScaleValue(scale);
    if (scaleTimer !== null) window.clearTimeout(scaleTimer);
    const commit = () => {
      scaleTimer = null;
      applyStagePrefs({ ...readStage(), scale });
      refreshMenuState();
      if (mode === 'settings') requestPanelResize();
    };
    if (immediate) commit();
    else scaleTimer = window.setTimeout(commit, 90);
  };

  const refreshMenuState = () => {
    const current = readStage();
    const states: Record<string, string> = {
      response: current.response ? '开' : '关',
      click: current.clickThrough ? '开' : '关',
      game: current.gameMode ? '开' : '关',
      scale: `${Math.round(current.scale * 100)}%`,
      stage: current.enabled ? '开' : '关',
      badge: current.enabled ? '舞台' : '经典',
    };
    menu.querySelectorAll<HTMLElement>('[data-state]').forEach(element => {
      const key = element.dataset.state ?? '';
      element.textContent = states[key] ?? '';
      element.classList.toggle('on', states[key] === '开');
    });
    menu.querySelectorAll<HTMLElement>('[data-role-only]').forEach(button => {
      const allowed = button.dataset.roleOnly === roleName();
      button.classList.toggle('role-off', !allowed);
      button.setAttribute('aria-disabled', allowed ? 'false' : 'true');
    });
  };

  const refreshControls = () => {
    const currentStage = readStage();
    const switchState = (button: HTMLButtonElement, on: boolean) => {
      button.classList.toggle('on', on);
      button.setAttribute('aria-checked', on ? 'true' : 'false');
    };
    switchState(stageSwitch, currentStage.enabled);
    switchState(reverseSwitch, currentStage.reverse);
    switchState(responseSwitch, currentStage.response);
    switchState(clickSwitch, currentStage.clickThrough);
    switchState(gameSwitch, currentStage.gameMode);
    switchState(powerSavingSwitch, currentStage.powerSaving);
    switchState(autoMusicSwitch, currentStage.autoMusic);
    switchState(restReminderSwitch, currentStage.restReminder.enabled);
    restMinutesRow.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', Number(chip.dataset.value) === currentStage.restReminder.minutes);
    });
    restConditionRow.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.value === currentStage.restReminder.condition);
    });
    const accessoryNow = accessoryFor(currentStage, roleName());
    accessoryModelRow?.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.value === accessoryNow.model);
    });
    accessoryColorRow?.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.value === accessoryNow.color);
    });

    const pills: Record<string, { on: boolean; text: string }> = {
      stage: { on: currentStage.enabled, text: currentStage.enabled ? '舞台已开启' : '经典窗口' },
      response: { on: currentStage.response, text: currentStage.response ? '键鼠响应开' : '键鼠响应关' },
      game: { on: currentStage.gameMode, text: currentStage.gameMode ? '游戏勿扰中' : '游戏模式关' },
    };
    settings.querySelectorAll<HTMLElement>('[data-pill]').forEach(pill => {
      const key = pill.dataset.pill ?? '';
      const state = pills[key];
      if (!state) return;
      pill.classList.toggle('on', state.on);
      const text = pill.querySelector<HTMLElement>('[data-pill-text]');
      if (text) text.textContent = state.text;
    });

    for (const button of roleButtons) {
      button.classList.toggle('active', button.dataset.role === roleName());
    }
    layoutRow?.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.value === currentStage.layout);
    });
    styleRow.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.value === look.keyboard.style);
    });
    modeRow.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.value === look.keyboard.mode);
    });
    finishRow.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.value === look.mouse.finish);
    });
    toneRow.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.value === look.mouse.tone);
    });
    cropRow.querySelectorAll<HTMLButtonElement>('.pet-chip').forEach(chip => {
      const [x, y] = (chip.dataset.value ?? '50-50').split('-').map(Number);
      chip.classList.toggle(
        'active',
        Math.abs(look.keyboard.focusX * 100 - x) < 3 && Math.abs(look.keyboard.focusY * 100 - y) < 3,
      );
    });
    for (const key of ['focusX', 'focusY', 'zoom'] as const) {
      const input = settings.querySelector<HTMLInputElement>(`[data-range="${key}"]`)!;
      const output = settings.querySelector<HTMLOutputElement>(`[data-output="${key}"]`)!;
      const value = look.keyboard[key];
      input.value = String(Math.round(value * 100));
      output.textContent = key === 'zoom' ? `${Math.round(value * 100)}%` : percent(value);
    }
    showScaleValue(currentStage.scale);
    refreshMenuState();
  };

  const buildStyleChips = () => {
    makeChips(
      styleRow,
      (Object.keys(KEYBOARD_STYLE_LABELS) as Array<KeyboardLook['style']>)
        .map(value => ({ value, label: KEYBOARD_STYLE_LABELS[value] })),
      value => value === look.keyboard.style,
      value => {
        applyKeyboard({ style: value });
        toast(`键盘样式：${KEYBOARD_STYLE_LABELS[value]}`);
      },
    );
    makeChips(
      layoutRow,
      (['60', '87', '98', '104', '108'] as KeyboardLayout[])
        .map(value => ({ value, label: `${value} 键` })),
      value => value === readStage().layout,
      value => {
        applyStagePrefs({ ...readStage(), layout: value });
        refreshControls();
        toast(`键盘配列：${value} 键`);
      },
    );
    makeChips(
      modeRow,
      [
        { value: 'tile' as const, label: '平铺' },
        { value: 'cover' as const, label: '铺满' },
      ],
      value => value === look.keyboard.mode,
      value => applyKeyboard({ mode: value }),
    );
    makeChips(
      finishRow,
      (Object.keys(MOUSE_FINISH_LABELS) as Array<LookSettings['mouse']['finish']>)
        .map(value => ({ value, label: MOUSE_FINISH_LABELS[value] })),
      value => value === look.mouse.finish,
      value => {
        applyMouse({ finish: value });
        toast(`鼠标样式：${MOUSE_FINISH_LABELS[value]}`);
      },
    );
    makeChips(
      toneRow,
      (Object.keys(MOUSE_TONE_LABELS) as Array<LookSettings['mouse']['tone']>)
        .map(value => ({ value, label: MOUSE_TONE_LABELS[value] })),
      value => value === look.mouse.tone,
      value => applyMouse({ tone: value }),
    );
    const scaleEntries = STAGE_SCALES.map(scale => ({
      value: String(Math.round(scale * 100)),
      label: `${Math.round(scale * 100)}%`,
    }));
    for (const row of [scalePresetRow, scalePresetMenuRow]) {
      makeChips(
        row,
        scaleEntries,
        value => Math.round(readStage().scale * 100) === Number(value),
        value => {
          setStageScale(Number(value), true);
          requestMenuResize();
        },
      );
      row.querySelectorAll<HTMLElement>('.pet-chip').forEach(chip => {
        chip.dataset.scalePreset = chip.dataset.value;
      });
    }
    makeChips(
      cropRow,
      [25, 50, 75].flatMap(y => [25, 50, 75].map(x => ({
        value: `${x}-${y}`,
        label: `${x === 25 ? '左' : x === 75 ? '右' : '中'}${y === 25 ? '上' : y === 75 ? '下' : '中'}`,
      }))),
      value => {
        const [x, y] = value.split('-').map(Number);
        return Math.abs(look.keyboard.focusX * 100 - x) < 3
          && Math.abs(look.keyboard.focusY * 100 - y) < 3;
      },
      value => {
        const [x, y] = value.split('-').map(Number);
        applyKeyboard({ focusX: x / 100, focusY: y / 100 });
        toast(`裁剪位置：左右 ${x}% · 上下 ${y}%`);
      },
    );
  };

  for (const skin of skins) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pet-skin';
    button.dataset.skin = skin.name;
    button.title = skin.name;
    const image = document.createElement('img');
    image.src = skin.url;
    image.alt = skin.name;
    button.appendChild(image);
    button.addEventListener('click', async () => {
      await useSkin(skin.url, skin.name);
      toast(`已应用 ${skin.name.replace(/\.jpg$/, '')}`);
    });
    grid.appendChild(button);
  }
  const upload = createButton('＋ 上传自定义', 'pet-skin upload');
  upload.addEventListener('click', () => fileInput.click());
  grid.appendChild(upload);

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImage(file);
      localStorage.setItem(CUSTOM_KEY, dataUrl);
      await useSkin(dataUrl, 'custom');
      toast('自定义背景已应用');
    } catch {
      toast('这张图片无法读取，请换一张');
    }
    fileInput.value = '';
  });

  for (const key of ['focusX', 'focusY', 'zoom'] as const) {
    const input = settings.querySelector<HTMLInputElement>(`[data-range="${key}"]`)!;
    input.addEventListener('input', () => {
      const raw = Number(input.value);
      const value = key === 'zoom' ? raw / 100 : raw / 100;
      applyKeyboard({ [key]: value } as Partial<KeyboardLook>);
    });
  }
  for (const input of root.querySelectorAll<HTMLInputElement>('[data-scale-range]')) {
    input.addEventListener('input', () => {
      setStageScale(Number(input.value));
      requestMenuResize();
    });
    input.addEventListener('change', () => {
      setStageScale(Number(input.value), true);
      requestMenuResize();
    });
  }
  for (const input of root.querySelectorAll<HTMLInputElement>('[data-scale-number]')) {
    input.addEventListener('change', () => {
      const raw = Number(input.value);
      const current = Math.round(readStage().scale * 100);
      const value = Number.isFinite(raw)
        ? Math.max(STAGE_SCALE_MIN * 100, Math.min(STAGE_SCALE_MAX * 100, raw))
        : current;
      input.value = String(Math.round(value));
      setStageScale(value, true);
      requestMenuResize();
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        input.blur();
      }
    });
  }

  buildStyleChips();
  rebuildAccessoryRows();
  refreshControls();
  refreshRole();
  refreshSkins();

  const tabs = settings.querySelectorAll<HTMLButtonElement>('.pet-tab');
  const activateTab = (tab: SettingsTab) => {
    tabs.forEach(button => button.classList.toggle('active', button.dataset.tab === tab));
    settings.querySelectorAll<HTMLElement>('[data-tab-panel]').forEach(panel => {
      panel.classList.toggle('hidden', panel.dataset.tabPanel !== tab);
    });
  };
  tabs.forEach(button => {
    button.addEventListener('click', () => activateTab((button.dataset.tab ?? 'stage') as SettingsTab));
  });

  let menuOpen = false;
  let settingsOpen = false;
  let previewCollapsed = false;
  const syncPanelPresence = () => setPanel?.(menuOpen || settingsOpen);

  const requestPanelResize = () => {
    if (mode !== 'settings' || !showPanel) return;
    const height = previewCollapsed ? 64 : settingsHeight();
    showPanel('settings', null, null, 560, height);
  };

  const closeSubmenus = (keep?: string) => {
    menu.querySelectorAll<HTMLElement>('.pet-submenu').forEach(submenu => {
      submenu.classList.toggle('hidden', submenu.dataset.submenu !== keep);
    });
    menu.querySelectorAll<HTMLElement>('.menu-arrow').forEach(arrow => {
      const action = arrow.closest<HTMLButtonElement>('button')?.dataset.action;
      arrow.classList.toggle('open', action === 'toggle-interact' && keep === 'interact'
        || action === 'toggle-scale' && keep === 'scale');
      if (action === 'toggle-interact' || action === 'toggle-scale') {
        arrow.textContent = arrow.classList.contains('open') ? '▾' : '›';
      }
    });
  };
  const hideMenu = () => {
    closeSubmenus();
    menuOpen = false;
    if (isPanel) {
      hidePanel?.('menu');
      return;
    }
    menu.classList.add('hidden');
    syncPanelPresence();
  };
  const hideSettings = () => {
    settingsOpen = false;
    if (isPanel) {
      if (mode === 'settings') {
        try {
          localStorage.setItem('redice.stageSettingsPos', JSON.stringify({ x: window.screenX, y: window.screenY }));
        } catch { /* ignore */ }
      }
      hidePanel?.('settings');
      return;
    }
    settings.classList.add('hidden');
    syncPanelPresence();
  };
  const showMenuPanel = (x: number, y: number) => {
    if (mode !== 'menu') return;
    closeSubmenus();
    menu.classList.remove('hidden');
    menuOpen = true;
    refreshMenuState();
    refreshControls();
    if (!showPanel) {
      syncPanelPresence();
      return;
    }
    window.requestAnimationFrame(() => {
      const width = 318;
      const height = clampMenuHeight(menu.scrollHeight);
      showPanel('menu', x, y, width, height);
    });
  };
  const showSettingsPanel = (x: number, y: number, tab: SettingsTab = 'stage') => {
    if (mode !== 'settings') return;
    settings.classList.remove('hidden');
    settings.classList.remove('preview');
    previewCollapsed = false;
    const previewButton = settings.querySelector<HTMLElement>('[data-panel="preview"]');
    if (previewButton) previewButton.textContent = '收起';
    settingsOpen = true;
    activateTab(tab);
    look = loadLook();
    refreshRole();
    refreshSkins();
    refreshControls();
    if (!showPanel) {
      syncPanelPresence();
      return;
    }
    window.requestAnimationFrame(() => {
      showPanel('settings', x, y, 560, settingsHeight());
    });
  };

  if (isPanel) {
    const panelHead = settings.querySelector<HTMLElement>('.pet-panel-head')!;
    const menuHead = menu.querySelector<HTMLElement>('.pet-menu-head')!;
    // 独立窗口用 Tauri 原生拖动；舞台内嵌版继续用 DOM 拖动。
    panelHead.setAttribute('data-tauri-drag-region', '');
    panelHead.querySelector('.pet-panel-title')?.setAttribute('data-tauri-drag-region', '');
    menuHead.setAttribute('data-tauri-drag-region', '');
  }

  menu.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button) return;
    const action = button.dataset.action;
    if (button.dataset.scalePreset) return;
    if (action === 'toggle-interact' || action === 'toggle-scale') {
      const key = action === 'toggle-interact' ? 'interact' : 'scale';
      const submenu = menu.querySelector<HTMLElement>(`[data-submenu="${key}"]`);
      const open = Boolean(submenu?.classList.contains('hidden'));
      closeSubmenus(open ? key : undefined);
      requestMenuResize();
      return;
    }
    if (action === 'interact') {
      if (button.classList.contains('role-off')) {
        toast(button.dataset.kind === 'makeup' ? '补妆是一二的专属互动' : '抠鼻屎是布布的专属互动');
        return;
      }
      const kind = button.dataset.kind as Parameters<NonNullable<typeof window.petInteract>>[0];
      const ok = window.petInteract?.(kind) ?? false;
      window.setTimeout(hideMenu, 260);
      if (!ok) toast(readStage().gameMode ? '游戏模式中，互动已暂停' : '桌宠正在忙，稍等一下');
      else if (kind === 'listen') {
        const music = window.petGetFx?.().music;
        const on = music?.override === true || (music?.override === null && Boolean(music?.systemPlaying) && Boolean(music?.autoMusic));
        toast(on ? '🎧 听歌律动已开启' : '🎧 听歌律动已关闭');
      }
      return;
    }
    if (action === 'settings') {
      if (isPanel && requestSettings) {
        requestSettings('stage');
        window.setTimeout(hideMenu, 40);
      } else {
        showSettingsPanel(window.screenX + 80, window.screenY + 30);
      }
      return;
    }
    if (action === 'change-skin') {
      if (isPanel && requestSettings) {
        requestSettings('keyboard');
        window.setTimeout(hideMenu, 40);
      } else {
        fileInput.click();
      }
      return;
    }
    if (action === 'switch-role') {
      const next: Character = roleName() === '一二' ? '布布' : '一二';
      window.petSetState?.({ character: next });
      refreshRole();
      refreshMenuState();
      toast(`已切换到${next}`);
    } else if (action === 'toggle-response') {
      const response = !readStage().response;
      applyStagePrefs({ ...readStage(), response });
      refreshControls();
      toast(response ? '键鼠响应已开启' : '键鼠响应已关闭，仅保留外观与待机');
    } else if (action === 'toggle-click') {
      const clickThrough = !readStage().clickThrough;
      applyStagePrefs({ ...readStage(), clickThrough });
      refreshControls();
      toast(clickThrough ? '窗口穿透已开启，Ctrl+Alt+Shift+T 可恢复' : '窗口穿透已关闭');
    } else if (action === 'toggle-game') {
      const gameMode = !readStage().gameMode;
      applyStagePrefs({ ...readStage(), gameMode });
      refreshControls();
      toast(gameMode ? '游戏模式：全局勿打扰' : '游戏模式已关闭');
    } else if (action === 'toggle-stage') {
      const enabled = readStage().enabled;
      setStageEnabled(!enabled);
      if (enabled) {
        toast('键鼠舞台已关闭，回到经典桌宠');
        window.setTimeout(() => closeStage(), 600);
      } else {
        toast('键鼠舞台已开启');
      }
    } else if (action === 'quit') {
      window.petQuit?.();
    }
    window.setTimeout(hideMenu, 320);
  });

  const panelHead = settings.querySelector<HTMLElement>('.pet-panel-head')!;
  if (!isPanel) {
    let panelDrag: { pointerId: number; startX: number; startY: number; left: number; top: number } | null = null;
    panelHead.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      if ((event.target as HTMLElement).closest('button')) return;
      panelDrag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        left: settings.offsetLeft,
        top: settings.offsetTop,
      };
      panelHead.setPointerCapture(event.pointerId);
      settings.classList.add('dragging');
      event.preventDefault();
    });
    panelHead.addEventListener('pointermove', event => {
      if (!panelDrag || panelDrag.pointerId !== event.pointerId) return;
      const left = Math.max(4, Math.min(window.innerWidth - settings.offsetWidth - 4,
        panelDrag.left + event.clientX - panelDrag.startX));
      const top = Math.max(4, Math.min(window.innerHeight - settings.offsetHeight - 4,
        panelDrag.top + event.clientY - panelDrag.startY));
      settings.style.left = `${left}px`;
      settings.style.top = `${top}px`;
    });
    const endPanelDrag = (event: PointerEvent) => {
      if (!panelDrag || panelDrag.pointerId !== event.pointerId) return;
      panelDrag = null;
      settings.classList.remove('dragging');
    };
    panelHead.addEventListener('pointerup', endPanelDrag);
    panelHead.addEventListener('pointercancel', endPanelDrag);
  }

  settings.addEventListener('click', event => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>('button');
    if (target.dataset.close === 'settings') hideSettings();
    if (button?.dataset.panel === 'preview') {
      const preview = settings.classList.toggle('preview');
      previewCollapsed = preview;
      button.textContent = preview ? '展开' : '收起';
      requestPanelResize();
      return;
    }
    const action = button?.dataset.action;
    if (action === 'quit') window.petQuit?.();
    if (action === 'reset-skin') {
      const first = skins[0];
      look = structuredClone(defaultLook);
      applyLook(look);
      refreshControls();
      if (!first) return;
      void useSkin(first.url, first.name).then(() => toast('已恢复默认外观'));
    }
  });
  panelHead.addEventListener('dblclick', event => {
    if ((event.target as HTMLElement).closest('button')) return;
    hideSettings();
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      hideMenu();
      hideSettings();
    }
  });
  window.addEventListener('blur', () => {
    window.petResetInput?.();
    if (mode === 'menu') hideMenu();
  });

  const controller: PetUiController = {
    openMenu: showMenuPanel,
    openSettings: showSettingsPanel,
    closeMenu: hideMenu,
    closeSettings: hideSettings,
    refresh: () => {
      look = loadLook();
      refreshRole();
      refreshSkins();
      rebuildAccessoryRows();
      refreshControls();
    },
  };

  if (mode === 'stage') {
    window.addEventListener('contextmenu', event => {
      event.preventDefault();
      window.petResetInput?.();
      showMenuPanel(event.clientX, event.clientY);
    });
    window.addEventListener('pointerdown', event => {
      if (event.button !== 2) return;
      event.preventDefault();
      window.petResetInput?.();
      showMenuPanel(event.clientX, event.clientY);
    }, true);
  }

  return controller;
}

export function bootstrapKeyboardSkin(applySkin: (url: string | null) => Promise<void>, skins: SkinItem[]): void {
  const selected = readSkin();
  if (selected === 'custom') {
    const custom = localStorage.getItem(CUSTOM_KEY);
    if (custom) {
      void applySkin(custom);
      return;
    }
  }
  const found = skins.find(skin => skin.name === selected) ?? skins[0];
  if (found) void applySkin(found.url);
}
