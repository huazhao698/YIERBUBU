#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{LogicalPosition, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::HiDpi::{
    GetDpiForWindow, SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
};
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

mod input;

/// 舞台窗口手动拖动状态：(鼠标起点 x, y, 窗口起点 x, y)。
/// 不使用 startDragging：透明无边框窗口里 WebView 持有指针捕获时，原生拖拽消息会被吞掉。
static DRAG_START: Mutex<Option<(i32, i32, i32, i32)>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StagePrefs {
    layout: String,
    reverse: bool,
    enabled: bool,
    response: bool,
    game_mode: bool,
}

impl Default for StagePrefs {
    fn default() -> Self {
        Self {
            layout: "87".to_string(),
            reverse: false,
            enabled: false,
            response: false,
            game_mode: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StageUi {
    click_through: bool,
    scale: f64,
    #[serde(default)]
    x: Option<i32>,
    #[serde(default)]
    y: Option<i32>,
    /// v1.25.5：宿主写 stage_ui.json 的 exitRequest（毫秒时间戳），
    /// 舞台读到新值后先播「蹬桌下班」再退出，托盘/设置/快捷键退出也能看到退场。
    #[serde(default)]
    exit_request: Option<i64>,
}

impl Default for StageUi {
    fn default() -> Self {
        Self {
            click_through: false,
            scale: 1.0,
            x: None,
            y: None,
            exit_request: None,
        }
    }
}

fn config_path() -> PathBuf {
    if let Ok(path) = std::env::var("BUBU_CONFIG_FILE") {
        return PathBuf::from(path);
    }
    let base = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("."));
    base.join("BubuYier").join("data").join("config.json")
}

fn stage_command_path() -> PathBuf {
    if let Ok(path) = std::env::var("BUBU_STAGE_COMMAND_FILE") {
        return PathBuf::from(path);
    }
    config_path()
        .parent()
        .map(|dir| dir.join("stage_command.json"))
        .unwrap_or_else(|| PathBuf::from("stage_command.json"))
}

fn stage_ui_path() -> PathBuf {
    if let Ok(path) = std::env::var("BUBU_STAGE_UI_FILE") {
        return PathBuf::from(path);
    }
    config_path()
        .parent()
        .map(|dir| dir.join("stage_ui.json"))
        .unwrap_or_else(|| PathBuf::from("stage_ui.json"))
}

fn read_json(path: &Path) -> serde_json::Value {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}

fn write_json_atomic(path: &Path, value: &serde_json::Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

fn read_stage_ui() -> StageUi {
    let value = read_json(&stage_ui_path());
    StageUi {
        click_through: value
            .get("clickThrough")
            .and_then(|v| v.as_bool())
            .unwrap_or(false),
        scale: value
            .get("scale")
            .and_then(|v| v.as_f64())
            .map(clamp_scale)
            .unwrap_or(1.0),
        x: value
            .get("x")
            .and_then(|v| v.as_i64())
            .map(|v| v as i32),
        y: value
            .get("y")
            .and_then(|v| v.as_i64())
            .map(|v| v as i32),
        exit_request: value
            .get("exitRequest")
            .and_then(|v| v.as_i64())
            .filter(|v| *v > 0),
    }
}

fn clamp_scale(scale: f64) -> f64 {
    if scale.is_finite() {
        (scale.clamp(0.2, 1.5) * 100.0).round() / 100.0
    } else {
        1.0
    }
}

#[tauri::command]
fn stage_config() -> StagePrefs {
    let value = read_json(&config_path());
    StagePrefs {
        layout: value
            .get("keyboard_layout")
            .and_then(|v| v.as_str())
            .filter(|v| matches!(*v, "60" | "87" | "98" | "104" | "108"))
            .unwrap_or("87")
            .to_string(),
        reverse: value
            .get("keyboard_reverse")
            .and_then(|v| v.as_bool())
            .unwrap_or(false),
        enabled: value
            .get("enable_keyboard_link")
            .and_then(|v| v.as_bool())
            .unwrap_or(false),
        response: value
            .get("stage_response")
            .and_then(|v| v.as_bool())
            // 旧配置里没有 stage_response 时退回舞台开关本身：舞台开着就默认响应，
            // 绝不能拿 enable_keyboard_visual（经典模式专用，舞台模式下必为 false）。
            .or_else(|| value.get("enable_keyboard_link").and_then(|v| v.as_bool()))
            .unwrap_or(false),
        game_mode: value
            .get("game_mode")
            .and_then(|v| v.as_bool())
            .unwrap_or(false),
    }
}

#[tauri::command]
fn stage_ui() -> StageUi {
    read_stage_ui()
}

/// v1.26.0：视线跟随。返回光标相对舞台窗口的归一化坐标（0–1，可越界），
/// 前端换算成 gazeOffset 后交给矢量角色的眼睛/头部位移。
#[tauri::command]
fn cursor_gaze(window: WebviewWindow) -> Option<(f64, f64)> {
    let mut point = POINT::default();
    if unsafe { GetCursorPos(&mut point) }.is_err() {
        return None;
    }
    let pos = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    if size.width == 0 || size.height == 0 {
        return None;
    }
    let x = (point.x - pos.x) as f64 / size.width as f64;
    let y = (point.y - pos.y) as f64 / size.height as f64;
    Some((x, y))
}

#[tauri::command]
fn write_stage_config(prefs: StagePrefs) -> Result<(), String> {
    // 舞台不直接写 config.json：宿主进程持有同一份配置，两边同时写会互相覆盖。
    // 布局/反向/响应/游戏模式走命令文件，由 Tk 宿主在自己的线程里合并。
    let command = serde_json::json!({
        "layout": prefs.layout,
        "reverse": prefs.reverse,
        "response": prefs.response,
        "gameMode": prefs.game_mode,
        "updatedAt": std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0),
    });
    write_json_atomic(&stage_command_path(), &command)
}

fn write_config_enabled(enabled: bool) {
    // 先清掉待消费的舞台命令，避免宿主轮询用旧内存里的 link=true 覆盖本次写入。
    let _ = fs::remove_file(stage_command_path());
    let path = config_path();
    let mut value = read_json(&path);
    if !value.is_object() {
        value = serde_json::json!({});
    }
    if let Some(object) = value.as_object_mut() {
        object.insert(
            "enable_keyboard_link".to_string(),
            serde_json::json!(enabled),
        );
    }
    let _ = write_json_atomic(&path, &value);
}

fn request_quit() {
    if let Ok(flag) = std::env::var("BUBU_STAGE_EXIT_FLAG") {
        let _ = fs::write(flag, b"quit");
    }
}

#[tauri::command]
fn quit(app: tauri::AppHandle) {
    save_stage_position(&app);
    request_quit();
    app.exit(0);
}

#[tauri::command]
fn close_stage(app: tauri::AppHandle) {
    // 关闭舞台 = 回到经典桌宠；顺手把总开关落盘，避免宿主读回 true 又自动拉起舞台。
    // 先清掉待消费的舞台命令，否则宿主轮询会用旧内存里的 link=true 覆盖下面的 false。
    save_stage_position(&app);
    let _ = fs::remove_file(stage_command_path());
    write_config_enabled(false);
    app.exit(0);
}

fn dpi_scale(window: &WebviewWindow) -> f64 {
    window
        .hwnd()
        .ok()
        .map(|handle| unsafe { GetDpiForWindow(handle) })
        .filter(|dpi| *dpi > 0)
        .map(|dpi| f64::from(dpi) / 96.0)
        .unwrap_or(1.0)
}

fn apply_ui_centered(window: &WebviewWindow, ui: &StageUi) -> Result<(), String> {
    let old_pos = window.outer_position().ok();
    let old_size = window.outer_size().ok();
    let dpi = dpi_scale(window);
    let width = (600.0 * ui.scale * dpi).round() as u32;
    let height = (500.0 * ui.scale * dpi).round() as u32;
    window
        .set_size(PhysicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
    if let (Some(pos), Some(size)) = (old_pos, old_size) {
        let mut x = pos.x + (size.width as i32 - width as i32) / 2;
        let mut y = pos.y + (size.height as i32 - height as i32) / 2;
        if let Ok(Some(monitor)) = window.current_monitor() {
            let mpos = monitor.position();
            let msize = monitor.size();
            let max_x = mpos.x + msize.width as i32 - width as i32;
            let max_y = mpos.y + msize.height as i32 - height as i32;
            x = x.clamp(mpos.x, max_x.max(mpos.x));
            y = y.clamp(mpos.y, max_y.max(mpos.y));
        }
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
    let _ = window.set_ignore_cursor_events(ui.click_through);
    Ok(())
}

fn write_stage_ui(window: &WebviewWindow, ui: &StageUi) -> Result<(), String> {
    let position = window.outer_position().ok();
    write_json_atomic(
        &stage_ui_path(),
        &serde_json::json!({
            "clickThrough": ui.click_through,
            "scale": ui.scale,
            "x": position.map(|p| p.x),
            "y": position.map(|p| p.y),
            "exitRequest": ui.exit_request,
        }),
    )
}

/// v1.21.8：舞台关闭/退出前把当前位置落盘；下次启动在同一个位置出现。
fn save_stage_position(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if let Ok(position) = window.outer_position() {
            let mut ui = read_stage_ui();
            ui.x = Some(position.x);
            ui.y = Some(position.y);
            let _ = write_stage_ui(&window, &ui);
        }
    }
}

#[tauri::command]
fn set_stage_ui(app: tauri::AppHandle, click_through: bool, scale: f64) -> Result<StageUi, String> {
    // 菜单/设置是独立窗口，缩放与穿透必须始终落到舞台主窗，不能改动面板自身。
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;
    let current = read_stage_ui();
    let ui = StageUi {
        click_through,
        scale: clamp_scale(scale),
        x: current.x,
        y: current.y,
        exit_request: current.exit_request,
    };
    apply_ui_centered(&window, &ui)?;
    write_stage_ui(&window, &ui)?;
    Ok(read_stage_ui())
}

fn panel_window(app: &tauri::AppHandle, kind: &str) -> Result<WebviewWindow, String> {
    if kind != "menu" && kind != "settings" {
        return Err(format!("unknown panel: {kind}"));
    }
    app.get_webview_window(kind)
        .ok_or_else(|| format!("panel window missing: {kind}"))
}

fn clamp_panel_to_monitor(window: &WebviewWindow) {
    let (Ok(position), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return;
    };
    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let monitor_position = monitor.position();
    let monitor_size = monitor.size();
    let max_x = monitor_position.x + monitor_size.width as i32 - size.width as i32;
    let max_y = monitor_position.y + monitor_size.height as i32 - size.height as i32;
    let x = position
        .x
        .clamp(monitor_position.x, max_x.max(monitor_position.x));
    let y = position
        .y
        .clamp(monitor_position.y, max_y.max(monitor_position.y));
    if x != position.x || y != position.y {
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
}

#[tauri::command]
fn panel_show(
    app: tauri::AppHandle,
    kind: String,
    x: Option<f64>,
    y: Option<f64>,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let window = panel_window(&app, &kind)?;
    let width = if width.is_finite() { width.max(1.0) } else { 318.0 };
    let height = if height.is_finite() { height.max(1.0) } else { 420.0 };
    window
        .set_size(LogicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
    if let (Some(x), Some(y)) = (x, y) {
        if x.is_finite() && y.is_finite() {
            window
                .set_position(LogicalPosition::new(x, y))
                .map_err(|e| e.to_string())?;
        }
    }
    // 同一时刻只保留一个舞台面板，避免菜单和设置叠在一起。
    for other in ["menu", "settings"] {
        if other != kind {
            if let Some(panel) = app.get_webview_window(other) {
                let _ = panel.hide();
            }
        }
    }
    window.show().map_err(|e| e.to_string())?;
    let _ = window.set_focus();
    clamp_panel_to_monitor(&window);
    if kind == "settings" {
        avoid_stage_overlap(&app, &window);
        clamp_panel_to_monitor(&window);
    }
    Ok(())
}

/// 设置页是预览用的旁路面板：若记忆位置压住舞台，就自动挪到舞台右侧（放不下再挪左侧），
/// 保证打开设置时桌宠和键盘仍然完整可见。用户已经拖到舞台外时保持原位置不动。
fn avoid_stage_overlap(app: &tauri::AppHandle, panel: &WebviewWindow) {
    let Some(stage) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(panel_pos), Ok(panel_size)) = (panel.outer_position(), panel.outer_size()) else {
        return;
    };
    let (Ok(stage_pos), Ok(stage_size)) = (stage.outer_position(), stage.outer_size()) else {
        return;
    };
    let gap = 14;
    let overlap = panel_pos.x < stage_pos.x + stage_size.width as i32
        && panel_pos.x + panel_size.width as i32 > stage_pos.x
        && panel_pos.y < stage_pos.y + stage_size.height as i32
        && panel_pos.y + panel_size.height as i32 > stage_pos.y;
    if !overlap {
        return;
    }
    let right = stage_pos.x + stage_size.width as i32 + gap;
    let left = stage_pos.x - panel_size.width as i32 - gap;
    let monitor_right = panel
        .current_monitor()
        .ok()
        .flatten()
        .map(|monitor| monitor.position().x + monitor.size().width as i32)
        .unwrap_or(i32::MAX);
    let monitor_left = panel
        .current_monitor()
        .ok()
        .flatten()
        .map(|monitor| monitor.position().x)
        .unwrap_or(i32::MIN);
    let target_x = if right + panel_size.width as i32 <= monitor_right {
        right
    } else if left >= monitor_left {
        left
    } else {
        panel_pos.x
    };
    let target_y = panel_pos
        .y
        .clamp(stage_pos.y, (stage_pos.y + stage_size.height as i32 - panel_size.height as i32).max(stage_pos.y));
    let _ = panel.set_position(PhysicalPosition::new(target_x, target_y));
}

#[tauri::command]
fn stage_drag_begin(window: WebviewWindow) -> Result<(), String> {
    let mut cursor = POINT::default();
    unsafe { GetCursorPos(&mut cursor) }.map_err(|e| e.to_string())?;
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    if let Ok(mut drag) = DRAG_START.lock() {
        *drag = Some((cursor.x, cursor.y, pos.x, pos.y));
    }
    Ok(())
}

#[tauri::command]
fn stage_drag_move(window: WebviewWindow) -> Result<(), String> {
    let mut cursor = POINT::default();
    unsafe { GetCursorPos(&mut cursor) }.map_err(|e| e.to_string())?;
    let start = DRAG_START
        .lock()
        .ok()
        .and_then(|drag| *drag);
    if let Some((sx, sy, wx, wy)) = start {
        let x = wx + (cursor.x - sx);
        let y = wy + (cursor.y - sy);
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
    Ok(())
}

#[tauri::command]
fn stage_drag_end(window: WebviewWindow) {
    if let Ok(mut drag) = DRAG_START.lock() {
        *drag = None;
    }
    if let Ok(position) = window.outer_position() {
        let mut ui = read_stage_ui();
        ui.x = Some(position.x);
        ui.y = Some(position.y);
        let _ = write_stage_ui(&window, &ui);
    }
}

#[tauri::command]
fn panel_resize(app: tauri::AppHandle, kind: String, width: f64, height: f64) -> Result<(), String> {
    let window = panel_window(&app, &kind)?;
    let width = if width.is_finite() { width.max(1.0) } else { 318.0 };
    let height = if height.is_finite() { height.max(1.0) } else { 420.0 };
    window
        .set_size(LogicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
    clamp_panel_to_monitor(&window);
    Ok(())
}

#[tauri::command]
fn panel_hide(app: tauri::AppHandle, kind: String) -> Result<(), String> {
    let window = panel_window(&app, &kind)?;
    window.hide().map_err(|e| e.to_string())
}

fn place_window(window: &WebviewWindow) {
    let ui = read_stage_ui();
    let dpi = dpi_scale(window);
    let width = (600.0 * ui.scale * dpi).round() as u32;
    let height = (500.0 * ui.scale * dpi).round() as u32;
    let _ = window.set_size(PhysicalSize::new(width, height));
    let saved_visible = match (ui.x, ui.y) {
        (Some(x), Some(y)) => window
            .available_monitors()
            .map(|monitors| {
                monitors.iter().any(|monitor| {
                    let pos = monitor.position();
                    let size = monitor.size();
                    x >= pos.x
                        && x < pos.x + size.width as i32
                        && y >= pos.y
                        && y < pos.y + size.height as i32
                })
            })
            .unwrap_or(false),
        _ => false,
    };
    if saved_visible {
        let _ = window.set_position(PhysicalPosition::new(ui.x.unwrap(), ui.y.unwrap()));
    } else if let Ok(Some(monitor)) = window.primary_monitor() {
        let pos = monitor.position();
        let _ = window.set_position(PhysicalPosition::new(
            pos.x + (40.0 * dpi) as i32,
            pos.y + (60.0 * dpi) as i32,
        ));
    }
    let _ = window.set_ignore_cursor_events(ui.click_through);
}

fn is_quitting() -> bool {
    std::env::var("BUBU_STAGE_EXIT_FLAG")
        .map(|flag| Path::new(&flag).exists())
        .unwrap_or(false)
}

fn main() {
    let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
    let app = tauri::Builder::default()
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if window.label() == "main" {
                    save_stage_position(window.app_handle());
                    if !is_quitting() {
                        write_config_enabled(false);
                    }
                    window.app_handle().exit(0);
                } else {
                    // 菜单/设置是常驻独立窗口：关闭动作只隐藏，下次还能立即打开。
                    let _ = window.hide();
                }
            }
        })
        .setup(|app| {
            let window = app
                .get_webview_window("main")
                .expect("main window is configured");
            // 菜单/设置是独立面板，每次启动必须从隐藏开始，否则会盖住舞台导致点不到桌宠。
            for label in ["menu", "settings"] {
                if let Some(panel) = app.get_webview_window(label) {
                    let _ = panel.hide();
                }
            }
            place_window(&window);
            let input = input::PetInput::start(app.handle().clone())?;
            app.manage(input);
            if std::env::var_os("REDICE_SELFTEST").is_some() {
                input::selftest(app.handle().clone());
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            quit,
            close_stage,
            stage_config,
            stage_ui,
            cursor_gaze,
            write_stage_config,
            set_stage_ui,
            stage_drag_begin,
            stage_drag_move,
            stage_drag_end,
            panel_show,
            panel_resize,
            panel_hide
        ])
        .build(tauri::generate_context!())
        .expect("failed to build RedIceStage");

    app.run(|app, event| match event {
        tauri::RunEvent::Ready => {
            if let Some(window) = app.get_webview_window("main") {
                place_window(&window);
            }
        }
        tauri::RunEvent::Exit => {
            if let Some(input) = app.try_state::<input::PetInput>() {
                input.stop();
            }
        }
        _ => {}
    });
}
