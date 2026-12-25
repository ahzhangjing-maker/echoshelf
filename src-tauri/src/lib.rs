use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{Emitter, Manager, State, WindowEvent};

struct CloseToTrayState(AtomicBool);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NativeHttpRequest {
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body_text: Option<String>,
    body_base64: Option<String>,
    timeout_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeHttpResponse {
    status: u16,
    ok: bool,
    content_type: String,
    body_base64: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ScannedLocalFile {
    path: String,
    name: String,
    ext: String,
    size_bytes: u64,
    parent_dir: String,
}

#[tauri::command]
fn set_close_to_tray(enabled: bool, state: State<'_, CloseToTrayState>) {
    state.0.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

/// CORS-free native HTTP client for Desktop (enables WebDAV, Ollama, local/remote TTS & RSS feeds seamlessly).
#[tauri::command]
async fn native_http_request(req: NativeHttpRequest) -> Result<NativeHttpResponse, String> {
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(25_000).clamp(1_000, 180_000));
    let client = reqwest::Client::builder()
        .timeout(timeout)
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let method_str = req.method.unwrap_or_else(|| "GET".to_string()).to_uppercase();
    let method = reqwest::Method::from_bytes(method_str.as_bytes())
        .map_err(|e| format!("Invalid HTTP method {method_str}: {e}"))?;

    let mut builder = client.request(method, &req.url);

    if let Some(headers) = req.headers {
        for (k, v) in headers {
            builder = builder.header(&k, &v);
        }
    }

    if let Some(b64) = req.body_base64 {
        let decoded = base64::engine::general_purpose::STANDARD
            .decode(b64)
            .map_err(|e| format!("Invalid base64 body: {e}"))?;
        builder = builder.body(decoded);
    } else if let Some(txt) = req.body_text {
        builder = builder.body(txt);
    }

    let resp = builder
        .send()
        .await
        .map_err(|e| format!("Network request failed: {e}"))?;

    let status = resp.status().as_u16();
    let ok = resp.status().is_success();
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed reading response body: {e}"))?;

    let body_base64 = base64::engine::general_purpose::STANDARD.encode(&bytes);

    Ok(NativeHttpResponse {
        status,
        ok,
        content_type,
        body_base64,
    })
}

/// Zero-copy local folder scanner for Desktop audiobook & ebook libraries.
#[tauri::command]
fn scan_local_folder(dir_path: String) -> Result<Vec<ScannedLocalFile>, String> {
    let root = Path::new(&dir_path);
    if !root.exists() || !root.is_dir() {
        return Err("所选路径不存在或不是文件夹".to_string());
    }

    let supported = [
        "mp3", "m4b", "m4a", "wav", "ogg", "flac", "aac", "opus", "txt", "epub", "pdf", "docx",
        "mobi", "prc",
    ];

    let mut results = Vec::new();
    for entry in walkdir::WalkDir::new(root)
        .max_depth(3)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();
        if !supported.contains(&ext.as_str()) {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        let parent_dir = path
            .parent()
            .and_then(|p| p.file_name())
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
        results.push(ScannedLocalFile {
            path: path.to_string_lossy().to_string(),
            name,
            ext,
            size_bytes,
            parent_dir,
        });
        if results.len() >= 1500 {
            break;
        }
    }

    Ok(results)
}

/// Read a local file into base64 for parsing ebooks (TXT/EPUB/PDF/DOCX/MOBI) or M4B headers.
#[tauri::command]
fn read_local_file_bytes(file_path: String, max_bytes: Option<usize>) -> Result<String, String> {
    use std::fs::File;
    use std::io::Read;

    let mut file = File::open(&file_path).map_err(|e| format!("无法读取本地文件: {e}"))?;
    let cap = max_bytes.unwrap_or(150 * 1024 * 1024).min(200 * 1024 * 1024);
    let mut buf = Vec::new();
    file.by_ref()
        .take(cap as u64)
        .read_to_end(&mut buf)
        .map_err(|e| format!("读取文件失败: {e}"))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(&buf))
}

#[cfg(desktop)]
fn focus_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        // 1. Single-instance lock MUST be registered first (focus existing window instead of opening duplicates)
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main_window(app);
        }));

        // 2. Remember window size & position across sessions
        builder = builder.plugin(tauri_plugin_window_state::Builder::default().build());
    }

    builder = builder
        .manage(CloseToTrayState(AtomicBool::new(true)))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init());

    builder
        .invoke_handler(tauri::generate_handler![
            set_close_to_tray,
            quit_app,
            native_http_request,
            scan_local_folder,
            read_local_file_bytes,
        ])
        .setup(|app| {
            #[cfg(desktop)]
            {
                use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
                use tauri_plugin_global_shortcut::{
                    Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
                };

                // Updater plugin
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;

                // Native System Tray Icon + Playback Menu
                let handle = app.handle();
                let show_item =
                    MenuItem::with_id(handle, "show", "显示 / 隐藏 EchoShelf", true, None::<&str>)?;
                let play_item =
                    MenuItem::with_id(handle, "toggle-play", "播放 / 暂停", true, None::<&str>)?;
                let prev_item =
                    MenuItem::with_id(handle, "prev-chapter", "上一章", true, None::<&str>)?;
                let next_item =
                    MenuItem::with_id(handle, "next-chapter", "下一章", true, None::<&str>)?;
                let sep = PredefinedMenuItem::separator(handle)?;
                let quit_item =
                    MenuItem::with_id(handle, "quit", "完全退出 EchoShelf", true, None::<&str>)?;

                let menu = Menu::with_items(
                    handle,
                    &[&show_item, &play_item, &prev_item, &next_item, &sep, &quit_item],
                )?;

                let mut tray_builder = TrayIconBuilder::with_id("echoshelf-tray")
                    .tooltip("EchoShelf 回声书架")
                    .menu(&menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "show" => {
                            if let Some(window) = app.get_webview_window("main") {
                                if window.is_visible().unwrap_or(false) {
                                    let _ = window.hide();
                                } else {
                                    focus_main_window(app);
                                }
                            }
                        }
                        "toggle-play" => {
                            let _ = app.emit("echoshelf://tray-action", "toggle-play");
                        }
                        "prev-chapter" => {
                            let _ = app.emit("echoshelf://tray-action", "prev-chapter");
                        }
                        "next-chapter" => {
                            let _ = app.emit("echoshelf://tray-action", "next-chapter");
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            focus_main_window(tray.app_handle());
                        }
                    });

                if let Some(icon) = app.default_window_icon() {
                    tray_builder = tray_builder.icon(icon.clone());
                }
                let _ = tray_builder.build(app)?;

                // Global OS-level Media Hotkeys (non-fatal if another app already claimed a key)
                let sc_play_media = Shortcut::new(None, Code::MediaPlayPause);
                let sc_prev_media = Shortcut::new(None, Code::MediaTrackPrevious);
                let sc_next_media = Shortcut::new(None, Code::MediaTrackNext);
                let sc_ctrl_alt_space =
                    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space);

                let _ = app.handle().plugin(
                    tauri_plugin_global_shortcut::Builder::new()
                        .with_handler(move |app, shortcut, event| {
                            if event.state() != ShortcutState::Pressed {
                                return;
                            }
                            if shortcut == &sc_play_media || shortcut == &sc_ctrl_alt_space {
                                let _ = app.emit("echoshelf://tray-action", "toggle-play");
                            } else if shortcut == &sc_prev_media {
                                let _ = app.emit("echoshelf://tray-action", "prev-chapter");
                            } else if shortcut == &sc_next_media {
                                let _ = app.emit("echoshelf://tray-action", "next-chapter");
                            }
                        })
                        .build(),
                );

                let _ = app.global_shortcut().register(sc_play_media);
                let _ = app.global_shortcut().register(sc_prev_media);
                let _ = app.global_shortcut().register(sc_next_media);
                let _ = app.global_shortcut().register(sc_ctrl_alt_space);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(desktop)]
            if let WindowEvent::CloseRequested { api, .. } = event {
                let close_to_tray = window
                    .state::<CloseToTrayState>()
                    .0
                    .load(Ordering::Relaxed);
                if close_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running EchoShelf desktop application");
}
