use std::{
    cell::Cell,
    collections::HashMap,
    io,
    sync::{mpsc, Mutex},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

use serde::Serialize;
use tao::keyboard::KeyCode;
use tauri::{AppHandle, Emitter, EventTarget};
use windows::{
    core::{w, Error, PCWSTR},
    Win32::{
        Devices::HumanInterfaceDevice::{
            HID_USAGE_GENERIC_KEYBOARD, HID_USAGE_GENERIC_MOUSE, HID_USAGE_PAGE_GENERIC,
        },
        Foundation::{ERROR_CLASS_ALREADY_EXISTS, HANDLE, HWND, LPARAM, LRESULT, WPARAM},
        System::{
            Power::{
                RegisterSuspendResumeNotification, UnregisterSuspendResumeNotification,
                HPOWERNOTIFY,
            },
            RemoteDesktop::{
                WTSRegisterSessionNotification, WTSUnRegisterSessionNotification,
                NOTIFY_FOR_THIS_SESSION,
            },
            Threading::GetCurrentThreadId,
        },
        UI::{
            Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK},
            Input::{
                GetRawInputData,
                KeyboardAndMouse::{MapVirtualKeyW, MAPVK_VK_TO_VSC_EX, VK_NUMLOCK, VK_SHIFT},
                RegisterRawInputDevices, HRAWINPUT, MOUSE_MOVE_ABSOLUTE, MOUSE_VIRTUAL_DESKTOP,
                RAWINPUT, RAWINPUTDEVICE, RAWINPUTHEADER, RAWKEYBOARD, RAWMOUSE, RIDEV_DEVNOTIFY,
                RIDEV_INPUTSINK, RIDEV_REMOVE, RID_INPUT, RIM_TYPEKEYBOARD, RIM_TYPEMOUSE,
            },
            WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetMessageW,
                GetSystemMetrics, KillTimer, PostMessageW, PostThreadMessageW, RegisterClassW,
                SetTimer, UnregisterClassW, DEVICE_NOTIFY_WINDOW_HANDLE,
                EVENT_SYSTEM_DESKTOPSWITCH, GIDC_REMOVAL, HWND_MESSAGE, MSG,
                PBT_APMRESUMEAUTOMATIC, PBT_APMRESUMESUSPEND, PBT_APMSUSPEND, RIM_INPUTSINK,
                RI_KEY_BREAK, RI_KEY_E0, RI_KEY_E1,
                RI_MOUSE_BUTTON_4_DOWN, RI_MOUSE_BUTTON_4_UP, RI_MOUSE_BUTTON_5_DOWN,
                RI_MOUSE_BUTTON_5_UP, RI_MOUSE_HWHEEL,
                RI_MOUSE_LEFT_BUTTON_DOWN, RI_MOUSE_LEFT_BUTTON_UP, RI_MOUSE_MIDDLE_BUTTON_DOWN,
                RI_MOUSE_MIDDLE_BUTTON_UP, RI_MOUSE_RIGHT_BUTTON_DOWN, RI_MOUSE_RIGHT_BUTTON_UP,
                RI_MOUSE_WHEEL, SM_CXSCREEN, SM_CXVIRTUALSCREEN, SM_CYSCREEN, SM_CYVIRTUALSCREEN,
                WINEVENT_OUTOFCONTEXT, WM_APP, WM_INPUT, WM_INPUT_DEVICE_CHANGE, WM_POWERBROADCAST,
                WM_QUIT, WM_TIMER, WM_WTSSESSION_CHANGE, WNDCLASSW, WTS_CONSOLE_CONNECT,
                WTS_CONSOLE_DISCONNECT, WTS_REMOTE_CONNECT, WTS_REMOTE_DISCONNECT,
                WTS_SESSION_LOCK, WTS_SESSION_LOGOFF, WTS_SESSION_UNLOCK,
            },
        },
    },
};

const WTS_RETRY_TIMER: usize = 2;
const WTS_RETRY_INTERVAL_MS: u32 = 2_000;
const WTS_MAX_RETRIES: u8 = 15;
const WM_RESET_INPUT: u32 = WM_APP + 1;
const RESET_GATE_TTL: Duration = Duration::from_secs(60 * 60);
const INPUT_WINDOW_CLASS: PCWSTR = w!("YierBubuPetInput");

thread_local! {
    static INPUT_WINDOW: Cell<Option<HWND>> = const { Cell::new(None) };
}

fn should_reset_for_session_change(event: u32) -> bool {
    matches!(
        event,
        WTS_CONSOLE_CONNECT
            | WTS_CONSOLE_DISCONNECT
            | WTS_REMOTE_CONNECT
            | WTS_REMOTE_DISCONNECT
            | WTS_SESSION_LOGOFF
            | WTS_SESSION_LOCK
            | WTS_SESSION_UNLOCK
    )
}

fn should_reset_for_power_broadcast(event: u32) -> bool {
    matches!(
        event,
        PBT_APMSUSPEND | PBT_APMRESUMEAUTOMATIC | PBT_APMRESUMESUSPEND
    )
}

unsafe extern "system" fn wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let should_reset = match msg {
        WM_WTSSESSION_CHANGE => should_reset_for_session_change(wparam.0 as u32),
        WM_POWERBROADCAST => should_reset_for_power_broadcast(wparam.0 as u32),
        _ => false,
    };
    if should_reset {
        let _ = unsafe { PostMessageW(Some(hwnd), WM_RESET_INPUT, WPARAM(0), LPARAM(0)) };
    }
    unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
}

unsafe extern "system" fn desktop_switch_proc(
    _hook: HWINEVENTHOOK,
    event: u32,
    _hwnd: HWND,
    _id_object: i32,
    _id_child: i32,
    _event_thread: u32,
    _event_time: u32,
) {
    if event != EVENT_SYSTEM_DESKTOPSWITCH {
        return;
    }
    INPUT_WINDOW.with(|slot| {
        if let Some(hwnd) = slot.get() {
            let _ = unsafe { PostMessageW(Some(hwnd), WM_RESET_INPUT, WPARAM(0), LPARAM(0)) };
        }
    });
}

fn create_input_window() -> windows::core::Result<HWND> {
    let class = WNDCLASSW {
        lpfnWndProc: Some(wnd_proc),
        lpszClassName: INPUT_WINDOW_CLASS,
        ..Default::default()
    };
    if unsafe { RegisterClassW(&class) } == 0 {
        let error = Error::from_thread();
        if error.code() != ERROR_CLASS_ALREADY_EXISTS.to_hresult() {
            return Err(error);
        }
    }
    unsafe {
        CreateWindowExW(
            Default::default(),
            INPUT_WINDOW_CLASS,
            PCWSTR::null(),
            Default::default(),
            0,
            0,
            0,
            0,
            Some(HWND_MESSAGE),
            None,
            None,
            None,
        )
    }
}

struct SessionWatchers {
    window: HWND,
    wts_registered: bool,
    wts_retry_timer: bool,
    wts_retries_left: u8,
    power_notify: Option<HPOWERNOTIFY>,
    desktop_switch_hook: Option<HWINEVENTHOOK>,
}

impl SessionWatchers {
    fn install(window: HWND) -> Self {
        INPUT_WINDOW.with(|slot| slot.set(Some(window)));
        let mut watchers = Self {
            window,
            wts_registered: false,
            wts_retry_timer: false,
            wts_retries_left: WTS_MAX_RETRIES,
            power_notify: None,
            desktop_switch_hook: None,
        };
        match unsafe { WTSRegisterSessionNotification(window, NOTIFY_FOR_THIS_SESSION) } {
            Ok(()) => {
                watchers.wts_registered = true;
            }
            Err(error) => {
                // Autostart can race TermService initialization; retry on the input message loop.
                watchers.wts_retry_timer =
                    unsafe { SetTimer(Some(window), WTS_RETRY_TIMER, WTS_RETRY_INTERVAL_MS, None) }
                        != 0;
                if !watchers.wts_retry_timer {
                    eprintln!("failed to register Windows session notifications: {error}");
                }
            }
        }
        match unsafe {
            RegisterSuspendResumeNotification(HANDLE(window.0), DEVICE_NOTIFY_WINDOW_HANDLE)
        } {
            Ok(handle) => {
                watchers.power_notify = Some(handle);
            }
            Err(error) => {
                eprintln!("failed to register Windows power notifications: {error}");
            }
        }
        let hook = unsafe {
            SetWinEventHook(
                EVENT_SYSTEM_DESKTOPSWITCH,
                EVENT_SYSTEM_DESKTOPSWITCH,
                None,
                Some(desktop_switch_proc),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            )
        };
        if !hook.is_invalid() {
            watchers.desktop_switch_hook = Some(hook);
        }
        watchers
    }

    fn retry_wts_registration(&mut self) {
        match unsafe { WTSRegisterSessionNotification(self.window, NOTIFY_FOR_THIS_SESSION) } {
            Ok(()) => {
                self.wts_registered = true;
                self.cancel_wts_retry_timer();
            }
            Err(error) => {
                self.wts_retries_left = self.wts_retries_left.saturating_sub(1);
                if self.wts_retries_left == 0 {
                    eprintln!("failed to register Windows session notifications: {error}");
                    self.cancel_wts_retry_timer();
                }
            }
        }
    }

    fn cancel_wts_retry_timer(&mut self) {
        if std::mem::take(&mut self.wts_retry_timer) {
            let _ = unsafe { KillTimer(Some(self.window), WTS_RETRY_TIMER) };
        }
    }
}

impl Drop for SessionWatchers {
    fn drop(&mut self) {
        self.cancel_wts_retry_timer();
        if let Some(hook) = self.desktop_switch_hook.take() {
            let _ = unsafe { UnhookWinEvent(hook) };
        }
        if let Some(handle) = self.power_notify.take() {
            let _ = unsafe { UnregisterSuspendResumeNotification(handle) };
        }
        if self.wts_registered {
            let _ = unsafe { WTSUnRegisterSessionNotification(self.window) };
            self.wts_registered = false;
        }
        INPUT_WINDOW.with(|slot| slot.set(None));
    }
}

const MOUSE_INTERVAL: Duration = Duration::from_millis(16);
const MOUSE_TIMER: usize = 1;
const MOUSE_ACTIVATE: u32 = RI_MOUSE_LEFT_BUTTON_DOWN
    | RI_MOUSE_RIGHT_BUTTON_DOWN
    | RI_MOUSE_MIDDLE_BUTTON_DOWN
    | RI_MOUSE_BUTTON_4_DOWN
    | RI_MOUSE_BUTTON_5_DOWN
    | RI_MOUSE_WHEEL
    | RI_MOUSE_HWHEEL;
const MOUSE_BUTTON_MASK: u32 = RI_MOUSE_LEFT_BUTTON_DOWN
    | RI_MOUSE_LEFT_BUTTON_UP
    | RI_MOUSE_RIGHT_BUTTON_DOWN
    | RI_MOUSE_RIGHT_BUTTON_UP
    | RI_MOUSE_MIDDLE_BUTTON_DOWN
    | RI_MOUSE_MIDDLE_BUTTON_UP
    // v1.34.0：侧键（XButton1 后退 / XButton2 前进）也属于按键事件，单独转发给舞台画侧键反馈。
    | RI_MOUSE_BUTTON_4_DOWN
    | RI_MOUSE_BUTTON_4_UP
    | RI_MOUSE_BUTTON_5_DOWN
    | RI_MOUSE_BUTTON_5_UP;
const MOUSE_BUTTON_FLAGS: [(u32, MouseButton, bool); 10] = [
    (RI_MOUSE_LEFT_BUTTON_DOWN, MouseButton::Left, true),
    (RI_MOUSE_LEFT_BUTTON_UP, MouseButton::Left, false),
    (RI_MOUSE_RIGHT_BUTTON_DOWN, MouseButton::Right, true),
    (RI_MOUSE_RIGHT_BUTTON_UP, MouseButton::Right, false),
    (RI_MOUSE_MIDDLE_BUTTON_DOWN, MouseButton::Middle, true),
    (RI_MOUSE_MIDDLE_BUTTON_UP, MouseButton::Middle, false),
    (RI_MOUSE_BUTTON_4_DOWN, MouseButton::Back, true),
    (RI_MOUSE_BUTTON_4_UP, MouseButton::Back, false),
    (RI_MOUSE_BUTTON_5_DOWN, MouseButton::Forward, true),
    (RI_MOUSE_BUTTON_5_UP, MouseButton::Forward, false),
];

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
enum MouseButton {
    Left,
    Right,
    Middle,
    Back,
    Forward,
}

#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum PetAction {
    BackgroundKey {
        code: String,
        down: bool,
    },
    Mouse {
        dx: f64,
        dy: f64,
    },
    MouseButton {
        button: MouseButton,
        down: bool,
    },
    Wheel {
        delta: i16,
    },
    Activity,
    Reset,
}

impl PetAction {
    fn emit(&self, app: &AppHandle) {
        let _ = app.emit_to(EventTarget::window("main"), "pet-input", self);
    }
}

/// 无物理输入环境下的端到端自检：验证 Rust -> WebView 事件与画面响应。
pub fn selftest(app: AppHandle) {
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(900));
        PetAction::BackgroundKey { code: "KeyP".into(), down: true }.emit(&app);
        thread::sleep(Duration::from_millis(700));
        PetAction::Mouse { dx: 36.0, dy: -22.0 }.emit(&app);
        PetAction::MouseButton { button: MouseButton::Left, down: true }.emit(&app);
        thread::sleep(Duration::from_millis(1400));
        PetAction::MouseButton { button: MouseButton::Left, down: false }.emit(&app);
        PetAction::BackgroundKey { code: "KeyP".into(), down: false }.emit(&app);
        if std::env::var("REDICE_SELFTEST").as_deref() == Ok("quit") {
            thread::sleep(Duration::from_millis(1200));
            PetAction::BackgroundKey { code: "ControlLeft".into(), down: true }.emit(&app);
            PetAction::BackgroundKey { code: "AltLeft".into(), down: true }.emit(&app);
            thread::sleep(Duration::from_millis(120));
            PetAction::BackgroundKey { code: "KeyQ".into(), down: true }.emit(&app);
        }
    });
}

pub struct PetInput {
    thread_id: u32,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl PetInput {
    pub fn start(app: AppHandle) -> Result<Self, Box<dyn std::error::Error>> {
        let (ready, started) = mpsc::sync_channel(1);
        let worker = thread::Builder::new()
            .name("pet-input".into())
            .spawn(move || {
                // A message-only window can receive Raw Input and session/power notifications
                // without participating in focus or painting.
                let window = match create_input_window() {
                    Ok(window) => window,
                    Err(error) => {
                        let _ = ready.send(Err(error));
                        return;
                    }
                };
                let watchers = SessionWatchers::install(window);
                let devices = |target, flags| {
                    [HID_USAGE_GENERIC_KEYBOARD, HID_USAGE_GENERIC_MOUSE].map(|usage| {
                        RAWINPUTDEVICE {
                            usUsagePage: HID_USAGE_PAGE_GENERIC,
                            usUsage: usage,
                            dwFlags: flags,
                            hwndTarget: target,
                        }
                    })
                };
                let size = size_of::<RAWINPUTDEVICE>() as u32;
                let registration = unsafe {
                    RegisterRawInputDevices(
                        &devices(window, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY),
                        size,
                    )
                };
                match registration {
                    Ok(()) => {
                        let thread_id = unsafe { GetCurrentThreadId() };
                        if ready.send(Ok(thread_id)).is_ok() {
                            InputState::new(app.clone(), window).run(&mut watchers);
                        }
                        let _ = unsafe {
                            RegisterRawInputDevices(&devices(HWND::default(), RIDEV_REMOVE), size)
                        };
                    }
                    Err(error) => {
                        let _ = ready.send(Err(error));
                    }
                }
                drop(watchers);
                let _ = unsafe { DestroyWindow(window) };
            })?;
        Ok(Self {
            thread_id: started.recv()??,
            worker: Mutex::new(Some(worker)),
        })
    }

    pub fn stop(&self) {
        let worker = self.worker.lock().unwrap().take();
        if let Some(worker) = worker {
            if unsafe { PostThreadMessageW(self.thread_id, WM_QUIT, WPARAM(0), LPARAM(0)) }.is_ok()
                || worker.is_finished()
            {
                let _ = worker.join();
            }
        }
    }
}

struct InputState {
    app: AppHandle,
    window: HWND,
    mouse_delta: (f64, f64),
    last_mouse: Option<Instant>,
    mouse_timer: bool,
    absolute_positions: HashMap<usize, (i32, i32)>,
    reset_gate_tick: Option<(u32, Instant)>,
}

impl InputState {
    fn new(app: AppHandle, window: HWND) -> Self {
        Self {
            app,
            window,
            mouse_delta: (0.0, 0.0),
            last_mouse: None,
            mouse_timer: false,
            absolute_positions: HashMap::new(),
            reset_gate_tick: None,
        }
    }

    fn run(&mut self, watchers: &mut SessionWatchers) {
        let mut message = MSG::default();
        loop {
            let result = unsafe { GetMessageW(&mut message, None, 0, 0) }.0;
            if result <= 0 {
                if result < 0 {
                    eprintln!(
                        "failed to receive Windows input: {}",
                        io::Error::last_os_error()
                    );
                    self.send(PetAction::Reset);
                }
                return;
            }
            match message.message {
                WM_RESET_INPUT => {
                    // v1.36.0：锁屏 / 切桌面 / 睡眠 / 解锁后复位输入，避免卡键、粘键。
                    self.reset_gate_tick = Some((message.time, Instant::now()));
                    self.reset_mouse();
                    self.send(PetAction::Reset);
                }
                WM_INPUT => {
                    // 丢弃复位前已排队的旧硬件输入，防止解锁后旧按键把状态重新压住。
                    if let Some((gate_tick, recorded_at)) = self.reset_gate_tick {
                        if recorded_at.elapsed() >= RESET_GATE_TTL {
                            self.reset_gate_tick = None;
                        } else if (message.time.wrapping_sub(gate_tick) as i32) <= 0 {
                            continue;
                        } else {
                            self.reset_gate_tick = None;
                        }
                    }
                    let background = (message.wParam.0 & 0xff) as u32 == RIM_INPUTSINK;
                    self.handle_raw_input(HRAWINPUT(message.lParam.0 as _), background);
                    if !background {
                        // Foreground Raw Input messages require DefWindowProcW for cleanup.
                        unsafe {
                            DefWindowProcW(
                                message.hwnd,
                                message.message,
                                message.wParam,
                                message.lParam,
                            );
                        }
                    }
                }
                WM_INPUT_DEVICE_CHANGE if message.wParam.0 == GIDC_REMOVAL as usize => {
                    self.reset_mouse();
                    self.send(PetAction::Reset);
                }
                WM_TIMER if message.wParam.0 == MOUSE_TIMER && self.mouse_timer => {
                    self.flush_mouse();
                }
                WM_TIMER if message.wParam.0 == WTS_RETRY_TIMER && watchers.wts_retry_timer => {
                    watchers.retry_wts_registration();
                }
                _ => {
                    unsafe { DispatchMessageW(&message) };
                }
            }
        }
    }

    fn handle_raw_input(&mut self, input: HRAWINPUT, background: bool) {
        let mut data = RAWINPUT::default();
        let mut size = size_of::<RAWINPUT>() as u32;
        let read = unsafe {
            GetRawInputData(
                input,
                RID_INPUT,
                Some((&mut data as *mut RAWINPUT).cast()),
                &mut size,
                size_of::<RAWINPUTHEADER>() as u32,
            )
        };
        if !(size_of::<RAWINPUTHEADER>() as u32..=size_of::<RAWINPUT>() as u32).contains(&read) {
            return;
        }
        match data.header.dwType {
            kind if kind == RIM_TYPEKEYBOARD.0 => {
                self.handle_key(unsafe { data.data.keyboard }, background);
            }
            kind if kind == RIM_TYPEMOUSE.0 => {
                self.handle_mouse(data.header.hDevice.0 as usize, unsafe { data.data.mouse });
            }
            _ => {}
        }
    }

    fn handle_key(&self, key: RAWKEYBOARD, background: bool) {
        let down = u32::from(key.Flags) & RI_KEY_BREAK == 0;
        // The DOM handles foreground presses. A release can finish a background hold.
        if down && !background {
            return;
        }
        // Windows can report a fake key when a keyboard's input buffer overflows.
        if key.MakeCode == 0xff || key.VKey == 0xff {
            return;
        }
        let extension = if u32::from(key.Flags) & RI_KEY_E0 != 0 {
            0xe000
        } else if u32::from(key.Flags) & RI_KEY_E1 != 0 {
            0xe100
        } else {
            0
        };
        let scancode = if key.MakeCode == 0 {
            unsafe { MapVirtualKeyW(u32::from(key.VKey), MAPVK_VK_TO_VSC_EX) }
        } else {
            u32::from(key.MakeCode) | extension
        };
        // Pause and Print Screen arrive with a synthetic modifier prefix.
        if matches!(scancode, 0xe11d | 0xe02a) {
            return;
        }
        let code = if key.VKey == VK_NUMLOCK.0 {
            KeyCode::NumLock
        } else {
            KeyCode::from_scancode(scancode)
        };
        if key.VKey == VK_SHIFT.0
            && matches!(
                code,
                KeyCode::NumpadDecimal
                    | KeyCode::Numpad0
                    | KeyCode::Numpad1
                    | KeyCode::Numpad2
                    | KeyCode::Numpad3
                    | KeyCode::Numpad4
                    | KeyCode::Numpad5
                    | KeyCode::Numpad6
                    | KeyCode::Numpad7
                    | KeyCode::Numpad8
                    | KeyCode::Numpad9
            )
        {
            // Shift with a numpad key can insert a fake Shift event with the numpad scan code.
            return;
        }
        let code = match code {
            KeyCode::SuperLeft => "MetaLeft".into(),
            KeyCode::SuperRight => "MetaRight".into(),
            KeyCode::Unidentified(_) => {
                self.send(PetAction::Activity);
                return;
            }
            code => code.to_string(),
        };
        self.send(PetAction::BackgroundKey { code, down });
    }

    fn handle_mouse(&mut self, device: usize, mouse: RAWMOUSE) {
        let flags = u32::from(unsafe { mouse.Anonymous.Anonymous.usButtonFlags });
        let (dx, dy) = self.mouse_movement(device, &mouse);
        self.mouse_delta.0 += dx;
        self.mouse_delta.1 += dy;

        let moved = dx != 0.0 || dy != 0.0;
        let has_button = flags & MOUSE_BUTTON_MASK != 0;
        if flags & MOUSE_ACTIVATE != 0
            || (moved
                && self
                    .last_mouse
                    .is_none_or(|last| last.elapsed() >= MOUSE_INTERVAL))
        {
            self.flush_mouse();
        } else if moved {
            if !self.mouse_timer {
                self.mouse_timer = unsafe {
                    SetTimer(
                        Some(self.window),
                        MOUSE_TIMER,
                        MOUSE_INTERVAL.as_millis() as u32,
                        None,
                    )
                } != 0;
                if !self.mouse_timer {
                    self.flush_mouse();
                }
            }
        } else if flags != 0 && !has_button {
            self.send(PetAction::Activity);
        }

        if has_button {
            if flags & RI_MOUSE_WHEEL != 0 {
                // 纵向滚轮：usButtonData 为有符号刻度，向上为正。
                self.send(PetAction::Wheel { delta: unsafe { mouse.Anonymous.Anonymous.usButtonData } as i16 });
            }
            for (flag, button, down) in MOUSE_BUTTON_FLAGS {
                if flags & flag != 0 {
                    self.send(PetAction::MouseButton { button, down });
                }
            }
        }
    }

    fn mouse_movement(&mut self, device: usize, mouse: &RAWMOUSE) -> (f64, f64) {
        let (x, y) = (mouse.lLastX, mouse.lLastY);
        if mouse.usFlags.0 & MOUSE_MOVE_ABSOLUTE.0 == 0 {
            return (f64::from(x), f64::from(y));
        }
        let Some((previous_x, previous_y)) = self.absolute_positions.insert(device, (x, y)) else {
            return (0.0, 0.0);
        };
        let (width_metric, height_metric) = if mouse.usFlags.0 & MOUSE_VIRTUAL_DESKTOP.0 != 0 {
            (SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN)
        } else {
            (SM_CXSCREEN, SM_CYSCREEN)
        };
        let width = f64::from(unsafe { GetSystemMetrics(width_metric) });
        let height = f64::from(unsafe { GetSystemMetrics(height_metric) });
        (
            (f64::from(x) - f64::from(previous_x)) * width / 65535.0,
            (f64::from(y) - f64::from(previous_y)) * height / 65535.0,
        )
    }

    fn send(&self, action: PetAction) {
        action.emit(&self.app);
    }

    fn flush_mouse(&mut self) {
        self.cancel_mouse_timer();
        let (dx, dy) = std::mem::take(&mut self.mouse_delta);
        self.last_mouse = Some(Instant::now());
        self.send(PetAction::Mouse { dx, dy });
    }

    fn reset_mouse(&mut self) {
        self.cancel_mouse_timer();
        self.mouse_delta = (0.0, 0.0);
        self.last_mouse = None;
        self.absolute_positions.clear();
    }

    fn cancel_mouse_timer(&mut self) {
        if std::mem::take(&mut self.mouse_timer) {
            let _ = unsafe { KillTimer(Some(self.window), MOUSE_TIMER) };
        }
    }
}
