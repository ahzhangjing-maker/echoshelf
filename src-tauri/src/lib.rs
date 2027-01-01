use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{Emitter, Manager, State, WindowEvent};

struct CloseToTrayState(AtomicBool);
/// Media hotkeys are only registered while EchoShelf is actively playing,
/// so we never hijack the user's Spotify/browser media keys when idle.
struct MediaHotkeysEnabledState(AtomicBool);

/// Directories explicitly chosen by the user through the native folder picker.
/// Native scan / file-read commands refuse any path outside these canonical roots.
struct AuthorizedDirs(Mutex<Vec<PathBuf>>);

/// Exact file paths explicitly chosen by the user through the native save dialog.
/// `write_text_file` refuses any path that did not come from that dialog.
struct AuthorizedWritePaths(Mutex<Vec<PathBuf>>);

#[derive(Clone)]
struct AudioProxySession {
    url: String,
    headers: HashMap<String, String>,
}

struct AudioProxyState {
    port: Mutex<u16>,
    token: String,
    sessions: Arc<Mutex<HashMap<String, AudioProxySession>>>,
    seq: AtomicU64,
}

fn generate_proxy_token() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    let s1 = RandomState::new().build_hasher().finish();
    let s2 = RandomState::new().build_hasher().finish();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{:016x}{:016x}{:016x}", s1, s2, now as u64)
}

fn authorized_dirs_file_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("authorized_dirs.json"))
}

fn load_authorized_dirs_from_disk(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let Some(path) = authorized_dirs_file_path(app) else {
        return Vec::new();
    };
    let Ok(raw) = std::fs::read_to_string(&path) else {
        return Vec::new();
    };
    let Ok(entries) = serde_json::from_str::<Vec<String>>(&raw) else {
        return Vec::new();
    };
    let mut valid = Vec::new();
    for entry in entries {
        if let Ok(canon) = canonical_dir(Path::new(&entry)) {
            if !valid.iter().any(|existing| existing == &canon) {
                valid.push(canon);
            }
        }
    }
    valid
}

fn save_authorized_dirs_to_disk(app: &tauri::AppHandle, dirs: &[PathBuf]) {
    let Some(path) = authorized_dirs_file_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let list: Vec<String> = dirs
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();
    if let Ok(json) = serde_json::to_string_pretty(&list) {
        let _ = std::fs::write(&path, json);
    }
}

/// Hard cap for `native_http_request` response bodies before base64 IPC encoding.
const MAX_NATIVE_HTTP_RESPONSE_BYTES: usize = 64 * 1024 * 1024;
/// Hard cap for `read_local_file_bytes` (base64-encoded over IPC into the WebView).
const MAX_LOCAL_FILE_READ_BYTES: usize = 64 * 1024 * 1024;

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
    headers: HashMap<String, String>,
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeNeuralVoice {
    name: String,
    short_name: String,
    locale: String,
    gender: String,
    friendly_name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NativeNeuralTtsRequest {
    text: String,
    voice_name: String,
    rate: Option<f32>,
    pitch: Option<f32>,
}

fn escape_ssml_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 16);
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            c if c.is_control() && c != '\n' && c != '\t' => {}
            c => out.push(c),
        }
    }
    out
}

#[tauri::command]
fn set_close_to_tray(enabled: bool, state: State<'_, CloseToTrayState>) {
    state.0.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn show_main_window(app: tauri::AppHandle) {
    #[cfg(desktop)]
    focus_main_window(&app);
}

/// Toggle a borderless always-on-top floating mini listening bar window on Desktop.
#[tauri::command]
fn toggle_mini_bar(show: bool, app: tauri::AppHandle) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        use tauri::{WebviewUrl, WebviewWindowBuilder};

        if let Some(win) = app.get_webview_window("mini-bar") {
            if show {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
                return Ok(true);
            } else {
                let _ = win.hide();
                return Ok(false);
            }
        }

        if !show {
            return Ok(false);
        }

        WebviewWindowBuilder::new(
            &app,
            "mini-bar",
            WebviewUrl::App("index.html?mode=mini-bar".into()),
        )
        .title("EchoShelf · 回声 Mini")
        .inner_size(520.0, 96.0)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .center()
        .build()
        .map_err(|e| format!("Failed to open floating mini-bar: {e}"))?;

        Ok(true)
    }
    #[cfg(not(desktop))]
    {
        let _ = (show, app);
        Ok(false)
    }
}

/// Toggle a borderless always-on-top floating desktop lyrics window on Desktop.
#[tauri::command]
fn toggle_desktop_lyrics(show: bool, app: tauri::AppHandle) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        use tauri::{WebviewUrl, WebviewWindowBuilder};

        if let Some(win) = app.get_webview_window("desktop-lyrics") {
            if show {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
                return Ok(true);
            } else {
                let _ = win.hide();
                return Ok(false);
            }
        }

        if !show {
            return Ok(false);
        }

        WebviewWindowBuilder::new(
            &app,
            "desktop-lyrics",
            WebviewUrl::App("index.html?mode=desktop-lyrics".into()),
        )
        .title("EchoShelf · 桌面歌词")
        .inner_size(680.0, 116.0)
        .min_inner_size(420.0, 92.0)
        .resizable(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .center()
        .build()
        .map_err(|e| format!("Failed to open desktop lyrics window: {e}"))?;

        Ok(true)
    }
    #[cfg(not(desktop))]
    {
        let _ = (show, app);
        Ok(false)
    }
}

/// Enable or disable OS-level mouse click-through on the floating desktop lyrics window.
#[tauri::command]
fn set_desktop_lyrics_click_through(ignore: bool, app: tauri::AppHandle) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        if let Some(win) = app.get_webview_window("desktop-lyrics") {
            win.set_ignore_cursor_events(ignore)
                .map_err(|e| format!("Failed to update desktop lyrics click-through: {e}"))?;
            return Ok(ignore);
        }
        Ok(false)
    }
    #[cfg(not(desktop))]
    {
        let _ = (ignore, app);
        Ok(false)
    }
}

const NEURAL_TTS_TIMEOUT: Duration = Duration::from_secs(20);
const NEURAL_TTS_MAX_CHARS: usize = 3000;

/// Fetch live free Microsoft Edge Neural voices directly from Rust (zero Docker required).
#[tauri::command]
async fn native_neural_tts_voices() -> Result<Vec<NativeNeuralVoice>, String> {
    #[cfg(desktop)]
    {
        let voices_fut = msedge_tts::voice::tokio_runtime::get_voices_list_async();
        let voices = tokio::time::timeout(NEURAL_TTS_TIMEOUT, voices_fut)
            .await
            .map_err(|_| "内置神经语音列表请求超时（20s），请检查网络或切换系统语音".to_string())?
            .map_err(|e| format!("Failed to fetch neural voice list: {e}"))?;

        let list = voices
            .into_iter()
            .map(|v| {
                let short = v.short_name.unwrap_or_else(|| v.name.clone());
                let locale = v.locale.unwrap_or_else(|| "en-US".to_string());
                let gender = v.gender.unwrap_or_else(|| "Neutral".to_string());
                let friendly = v.friendly_name.unwrap_or_else(|| short.clone());
                NativeNeuralVoice {
                    name: v.name,
                    short_name: short,
                    locale,
                    gender,
                    friendly_name: friendly,
                }
            })
            .collect();
        Ok(list)
    }
    #[cfg(not(desktop))]
    {
        Err("Desktop built-in neural TTS is only available on desktop clients".to_string())
    }
}

/// Synthesize high-quality neural MP3 directly via Rust WebSocket (zero Docker, zero API key).
#[tauri::command]
async fn native_neural_tts_synthesize(req: NativeNeuralTtsRequest) -> Result<String, String> {
    #[cfg(desktop)]
    {
        use msedge_tts::tts::{client::tokio_runtime::connect_async, SpeechConfig};

        if req.text.trim().chars().count() > NEURAL_TTS_MAX_CHARS {
            return Err(format!(
                "单次神经语音合成文本超过 {NEURAL_TTS_MAX_CHARS} 字上限，请分段合成"
            ));
        }
        let cleaned = escape_ssml_text(req.text.trim());
        if cleaned.is_empty() {
            return Err("Text to synthesize is empty".to_string());
        }

        let rate_pct = ((req.rate.unwrap_or(1.0) - 1.0) * 100.0)
            .round()
            .clamp(-50.0, 100.0) as i32;
        let pitch_hz = ((req.pitch.unwrap_or(1.0) - 1.0) * 50.0)
            .round()
            .clamp(-50.0, 50.0) as i32;

        let config = SpeechConfig {
            voice_name: req.voice_name,
            audio_format: "audio-24khz-48kbitrate-mono-mp3".to_string(),
            pitch: pitch_hz,
            rate: rate_pct,
            volume: 0,
        };

        let synthesize = async {
            let mut client = connect_async()
                .await
                .map_err(|e| format!("Failed to connect to built-in neural voice service: {e}"))?;
            client
                .synthesize(&cleaned, &config)
                .await
                .map_err(|e| format!("Neural voice synthesis failed: {e}"))
        };
        let audio = tokio::time::timeout(NEURAL_TTS_TIMEOUT, synthesize)
            .await
            .map_err(|_| "内置神经语音合成超时（20s），已触发前端备用语音".to_string())??;

        if audio.audio_bytes.is_empty() {
            return Err("Received empty audio stream from neural voice service".to_string());
        }

        Ok(base64::engine::general_purpose::STANDARD.encode(&audio.audio_bytes))
    }
    #[cfg(not(desktop))]
    {
        let _ = req;
        Err("Desktop built-in neural TTS is only available on desktop clients".to_string())
    }
}

/// Register/unregister OS-level media keys only while playback is active.
#[tauri::command]
fn set_media_hotkeys_enabled(
    enabled: bool,
    app: tauri::AppHandle,
    state: State<'_, MediaHotkeysEnabledState>,
) -> Result<(), String> {
    state.0.store(enabled, Ordering::Relaxed);
    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut};
        let keys = [
            Shortcut::new(None, Code::MediaPlayPause),
            Shortcut::new(None, Code::MediaTrackPrevious),
            Shortcut::new(None, Code::MediaTrackNext),
        ];
        if enabled {
            for key in keys {
                let _ = app.global_shortcut().register(key);
            }
        } else {
            for key in keys {
                let _ = app.global_shortcut().unregister(key);
            }
        }
    }
    #[cfg(not(desktop))]
    let _ = app;
    Ok(())
}

/// True for loopback / private / link-local / unspecified / multicast hosts.
/// Used to stop remote-origin requests (and their redirects) from reaching local services (SSRF).
fn is_local_or_private_host(url: &reqwest::Url) -> bool {
    use std::net::IpAddr;

    let Some(raw_host) = url.host_str() else {
        return true;
    };
    let host = raw_host
        .trim_matches(|c| c == '[' || c == ']')
        .to_ascii_lowercase();
    if host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
    {
        return true;
    }
    match host.parse::<IpAddr>() {
        Ok(IpAddr::V4(v4)) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || v4.is_multicast()
        }
        Ok(IpAddr::V6(v6)) => {
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xfe00) == 0xfc00
                || (v6.segments()[0] & 0xffc0) == 0xfe80
                || v6
                    .to_ipv4_mapped()
                    .map(|v4| {
                        v4.is_loopback()
                            || v4.is_private()
                            || v4.is_link_local()
                            || v4.is_unspecified()
                    })
                    .unwrap_or(false)
        }
        Err(_) => false,
    }
}

/// CORS-free native HTTP client for Desktop (enables Audiobookshelf, OPDS, WebDAV, Ollama, TTS & RSS seamlessly).
#[tauri::command]
async fn native_http_request(req: NativeHttpRequest) -> Result<NativeHttpResponse, String> {
    let lower_url = req.url.to_ascii_lowercase();
    if !lower_url.starts_with("http://") && !lower_url.starts_with("https://") {
        return Err("仅支持 http/https 网络请求".to_string());
    }

    let parsed_url = reqwest::Url::parse(&req.url).map_err(|e| format!("无效的请求地址: {e}"))?;
    let origin_is_local = is_local_or_private_host(&parsed_url);
    // A request that starts at a public host must never be bounced to localhost / RFC1918 /
    // link-local addresses by a redirect (malicious RSS/OPDS feeds pointing at local services).
    let redirect_policy = reqwest::redirect::Policy::custom(move |attempt| {
        if attempt.previous().len() >= 8 {
            return attempt.error("重定向次数过多");
        }
        if !origin_is_local && is_local_or_private_host(attempt.url()) {
            return attempt.error("已拒绝从远程地址重定向到本机或内网地址");
        }
        attempt.follow()
    });

    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(25_000).clamp(1_000, 180_000));
    let client = reqwest::Client::builder()
        .timeout(timeout)
        .redirect(redirect_policy)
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

    let mut resp = builder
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

    const SAFE_RESPONSE_HEADERS: &[&str] = &[
        "content-type",
        "etag",
        "last-modified",
        "content-length",
        "content-disposition",
        "retry-after",
        "cache-control",
        "accept-ranges",
        "content-range",
    ];
    let mut headers: HashMap<String, String> = HashMap::new();
    for (k, v) in resp.headers() {
        let lower = k.as_str().to_ascii_lowercase();
        if SAFE_RESPONSE_HEADERS.contains(&lower.as_str()) {
            if let Ok(val) = v.to_str() {
                headers.insert(lower, val.to_string());
            }
        }
    }

    if let Some(declared_len) = resp.content_length() {
        if declared_len > MAX_NATIVE_HTTP_RESPONSE_BYTES as u64 {
            return Err(format!(
                "响应体过大（{declared_len} 字节），超过上限 {MAX_NATIVE_HTTP_RESPONSE_BYTES} 字节"
            ));
        }
    }

    let mut bytes: Vec<u8> = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Failed reading response body: {e}"))?
    {
        if bytes.len().saturating_add(chunk.len()) > MAX_NATIVE_HTTP_RESPONSE_BYTES {
            return Err(format!(
                "响应体超过上限 {MAX_NATIVE_HTTP_RESPONSE_BYTES} 字节，已中止读取"
            ));
        }
        bytes.extend_from_slice(&chunk);
    }

    let body_base64 = base64::engine::general_purpose::STANDARD.encode(&bytes);

    Ok(NativeHttpResponse {
        status,
        ok,
        content_type,
        body_base64,
        headers,
    })
}

fn canonical_dir(path: &Path) -> Result<PathBuf, String> {
    let canonical = path
        .canonicalize()
        .map_err(|e| format!("所选路径不存在或无法访问: {e}"))?;
    if !canonical.is_dir() {
        return Err("所选路径不是文件夹".to_string());
    }
    Ok(canonical)
}

fn ensure_within_authorized_dirs(state: &AuthorizedDirs, target: &Path) -> Result<(), String> {
    let dirs = state
        .0
        .lock()
        .map_err(|_| "授权目录状态不可用".to_string())?;
    if dirs.iter().any(|root| target.starts_with(root)) {
        Ok(())
    } else {
        Err("该路径不在已授权的本地文件夹范围内，已拒绝访问。请通过应用内的文件夹选择器重新选择。".to_string())
    }
}

/// Open the native folder picker and remember the chosen folder as an authorized root
/// for `scan_local_folder` / `read_local_file_bytes`.
#[tauri::command]
async fn pick_and_authorize_folder(
    app: tauri::AppHandle,
    state: State<'_, AuthorizedDirs>,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;

    let picked = app
        .dialog()
        .file()
        .set_title("选择本地有声书 / 电子书文件夹（零拷贝扫描）")
        .blocking_pick_folder();

    let Some(file_path) = picked else {
        return Ok(None);
    };

    let raw = file_path
        .into_path()
        .map_err(|e| format!("无效的文件夹路径: {e}"))?;
    let canonical = canonical_dir(&raw)?;

    let mut dirs = state
        .0
        .lock()
        .map_err(|_| "授权目录状态不可用".to_string())?;
    if !dirs.iter().any(|existing| existing == &canonical) {
        dirs.push(canonical.clone());
    }
    save_authorized_dirs_to_disk(&app, &dirs);
    drop(dirs);

    Ok(Some(canonical.to_string_lossy().to_string()))
}

#[tauri::command]
fn list_authorized_folders(state: State<'_, AuthorizedDirs>) -> Result<Vec<String>, String> {
    let dirs = state
        .0
        .lock()
        .map_err(|_| "授权目录状态不可用".to_string())?;
    Ok(dirs
        .iter()
        .filter(|p| p.is_dir())
        .map(|p| p.to_string_lossy().to_string())
        .collect())
}

#[tauri::command]
fn revoke_authorized_folder(
    app: tauri::AppHandle,
    dir_path: String,
    state: State<'_, AuthorizedDirs>,
) -> Result<Vec<String>, String> {
    let target = Path::new(&dir_path);
    let canon_target = target.canonicalize().ok();
    let mut dirs = state
        .0
        .lock()
        .map_err(|_| "授权目录状态不可用".to_string())?;
    dirs.retain(|existing| {
        if let Some(ref c) = canon_target {
            if existing == c {
                return false;
            }
        }
        existing.to_string_lossy() != dir_path
    });
    save_authorized_dirs_to_disk(&app, &dirs);
    Ok(dirs
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect())
}

#[cfg(desktop)]
async fn handle_audio_proxy_conn(
    mut socket: tokio::net::TcpStream,
    expected_token: String,
    sessions: Arc<Mutex<HashMap<String, AudioProxySession>>>,
) {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    let mut req_buf = vec![0u8; 8192];
    let n = match socket.read(&mut req_buf).await {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let req_str = String::from_utf8_lossy(&req_buf[..n]);
    let mut lines = req_str.lines();
    let Some(first_line) = lines.next() else {
        return;
    };
    let parts: Vec<&str> = first_line.split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let method = parts[0];
    let target = parts[1];

    if method == "OPTIONS" {
        let _ = socket
            .write_all(
                b"HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Headers: Range\r\nConnection: close\r\n\r\n",
            )
            .await;
        return;
    }
    if method != "GET" && method != "HEAD" {
        let _ = socket
            .write_all(b"HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n")
            .await;
        return;
    }

    let (path_part, query_part) = target.split_once('?').unwrap_or((target, ""));
    let session_id = path_part.strip_prefix("/stream/").unwrap_or("");
    let token_ok = query_part
        .split('&')
        .any(|kv| kv.strip_prefix("token=").map(|t| t == expected_token).unwrap_or(false));
    if !token_ok || session_id.is_empty() {
        let _ = socket
            .write_all(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
            .await;
        return;
    }

    let session = {
        let Ok(map) = sessions.lock() else {
            return;
        };
        map.get(session_id).cloned()
    };
    let Some(session) = session else {
        let _ = socket
            .write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n")
            .await;
        return;
    };

    let Ok(parsed_url) = reqwest::Url::parse(&session.url) else {
        let _ = socket
            .write_all(b"HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n")
            .await;
        return;
    };
    if is_local_or_private_host(&parsed_url) {
        let _ = socket
            .write_all(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
            .await;
        return;
    }

    let mut range_header: Option<String> = None;
    for line in lines {
        if line.is_empty() {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("range") {
                range_header = Some(v.trim().to_string());
            }
        }
    }

    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many redirects");
        }
        if is_local_or_private_host(attempt.url()) {
            return attempt.error("Blocked redirect to private host");
        }
        attempt.follow()
    });

    let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .redirect(redirect_policy)
        .build()
    else {
        return;
    };

    let mut upstream_req = if method == "HEAD" {
        client.head(&session.url)
    } else {
        client.get(&session.url)
    };
    for (k, v) in &session.headers {
        let lower = k.to_ascii_lowercase();
        if lower != "host" && lower != "content-length" && lower != "connection" {
            upstream_req = upstream_req.header(k.as_str(), v.as_str());
        }
    }
    if let Some(ref rng) = range_header {
        upstream_req = upstream_req.header(reqwest::header::RANGE, rng.as_str());
    }

    let Ok(mut upstream_resp) = upstream_req.send().await else {
        let _ = socket
            .write_all(b"HTTP/1.1 502 Bad Gateway\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n")
            .await;
        return;
    };

    let status = upstream_resp.status();
    let status_code = status.as_u16();
    let reason = status.canonical_reason().unwrap_or("OK");
    let mut head = format!(
        "HTTP/1.1 {} {}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\r\nConnection: close\r\n",
        status_code, reason
    );
    for name in [
        "content-type",
        "content-length",
        "content-range",
        "accept-ranges",
    ] {
        if let Some(val) = upstream_resp.headers().get(name).and_then(|v| v.to_str().ok()) {
            head.push_str(&format!("{}: {}\r\n", name, val));
        }
    }
    head.push_str("\r\n");
    if socket.write_all(head.as_bytes()).await.is_err() {
        return;
    }

    if method == "HEAD" {
        return;
    }

    while let Ok(Some(chunk)) = upstream_resp.chunk().await {
        if socket.write_all(&chunk).await.is_err() {
            break;
        }
    }
}

#[tauri::command]
fn register_audio_proxy_stream(
    url: String,
    headers: Option<HashMap<String, String>>,
    state: State<'_, AudioProxyState>,
) -> Result<String, String> {
    let trimmed = url.trim().to_string();
    let parsed = reqwest::Url::parse(&trimmed).map_err(|_| "无效的音频流地址".to_string())?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err("仅支持 http/https 音频流".to_string());
    }
    if is_local_or_private_host(&parsed) {
        return Err("拒绝代理本地或内网音频流地址".to_string());
    }
    let port = *state
        .port
        .lock()
        .map_err(|_| "音频代理服务未就绪".to_string())?;
    if port == 0 {
        return Err("音频代理服务不可用".to_string());
    }
    let id = format!("s{}", state.seq.fetch_add(1, Ordering::Relaxed) + 1);
    let mut map = state
        .sessions
        .lock()
        .map_err(|_| "音频代理会话锁定失败".to_string())?;
    if map.len() >= 16 {
        if let Some(oldest_key) = map.keys().next().cloned() {
            map.remove(&oldest_key);
        }
    }
    map.insert(
        id.clone(),
        AudioProxySession {
            url: trimmed,
            headers: headers.unwrap_or_default(),
        },
    );
    Ok(format!(
        "http://127.0.0.1:{}/stream/{}?token={}",
        port, id, state.token
    ))
}

#[tauri::command]
fn clear_audio_proxy_streams(state: State<'_, AudioProxyState>) -> Result<(), String> {
    let mut map = state
        .sessions
        .lock()
        .map_err(|_| "音频代理会话锁定失败".to_string())?;
    map.clear();
    Ok(())
}

/// Zero-copy local folder scanner for Desktop audiobook & ebook libraries.
#[tauri::command]
fn scan_local_folder(
    dir_path: String,
    state: State<'_, AuthorizedDirs>,
) -> Result<Vec<ScannedLocalFile>, String> {
    let root = canonical_dir(Path::new(&dir_path))
        .map_err(|_| "所选路径不存在或不是文件夹".to_string())?;
    ensure_within_authorized_dirs(&state, &root)?;

    let supported = [
        "mp3", "m4b", "m4a", "wav", "ogg", "flac", "aac", "opus", "txt", "epub", "pdf", "docx",
        "mobi", "prc",
    ];

    let mut results = Vec::new();
    for entry in walkdir::WalkDir::new(&root)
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
/// Only files inside the user-authorized folders can be read; the size is hard-capped.
#[tauri::command]
fn read_local_file_bytes(
    file_path: String,
    max_bytes: Option<usize>,
    state: State<'_, AuthorizedDirs>,
) -> Result<String, String> {
    use std::fs::File;
    use std::io::Read;

    let canonical = Path::new(&file_path)
        .canonicalize()
        .map_err(|e| format!("无法读取本地文件: {e}"))?;
    if !canonical.is_file() {
        return Err("目标路径不是可读取的文件".to_string());
    }
    ensure_within_authorized_dirs(&state, &canonical)?;

    let mut file = File::open(&canonical).map_err(|e| format!("无法读取本地文件: {e}"))?;
    let cap = max_bytes
        .unwrap_or(MAX_LOCAL_FILE_READ_BYTES)
        .min(MAX_LOCAL_FILE_READ_BYTES);
    let mut buf = Vec::new();
    file.by_ref()
        .take(cap as u64)
        .read_to_end(&mut buf)
        .map_err(|e| format!("读取文件失败: {e}"))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(&buf))
}

/// Read a bounded byte range from a local file (used to locate head/tail `moov` atoms
/// in large M4B files without loading the entire file into WebView memory).
#[tauri::command]
fn read_local_file_range(
    file_path: String,
    offset: u64,
    length: usize,
    state: State<'_, AuthorizedDirs>,
) -> Result<String, String> {
    use std::fs::File;
    use std::io::{Read, Seek, SeekFrom};

    // Same authorization boundary as `read_local_file_bytes`: only files inside
    // folders the user picked through the native dialog can be read.
    let canonical = Path::new(&file_path)
        .canonicalize()
        .map_err(|e| format!("无法读取本地文件: {e}"))?;
    if !canonical.is_file() {
        return Err("目标路径不是可读取的文件".to_string());
    }
    ensure_within_authorized_dirs(&state, &canonical)?;

    let cap = length.min(24 * 1024 * 1024);
    if cap == 0 {
        return Err("请求读取长度无效".to_string());
    }
    let mut file = File::open(&canonical).map_err(|e| format!("无法读取本地文件: {e}"))?;
    let file_len = file.metadata().map_err(|e| format!("无法获取文件大小: {e}"))?.len();
    if offset > file_len {
        return Err("请求偏移超出文件大小".to_string());
    }
    let to_read = cap.min((file_len - offset) as usize);
    file.seek(SeekFrom::Start(offset))
        .map_err(|e| format!("定位文件失败: {e}"))?;
    let mut buf = Vec::with_capacity(to_read);
    file.by_ref()
        .take(to_read as u64)
        .read_to_end(&mut buf)
        .map_err(|e| format!("读取文件失败: {e}"))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(&buf))
}

/// Open the native save dialog and remember the chosen destination path as the only
/// place `write_text_file` is allowed to write to (one-time authorization).
#[tauri::command]
async fn pick_save_file_path(
    app: tauri::AppHandle,
    default_name: String,
    state: State<'_, AuthorizedWritePaths>,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;

    let picked = app
        .dialog()
        .file()
        .set_title("导出文件")
        .set_file_name(&default_name)
        .blocking_save_file();
    let Some(file_path) = picked else {
        return Ok(None);
    };
    let raw = file_path
        .into_path()
        .map_err(|e| format!("无效的保存路径: {e}"))?;
    let parent = raw
        .parent()
        .ok_or_else(|| "无效的保存路径".to_string())?
        .canonicalize()
        .map_err(|e| format!("保存目录不存在或无法访问: {e}"))?;
    let file_name = raw
        .file_name()
        .ok_or_else(|| "无效的文件名".to_string())?;
    let canonical = parent.join(file_name);

    let mut paths = state
        .0
        .lock()
        .map_err(|_| "授权写入路径状态不可用".to_string())?;
    if !paths.iter().any(|p| p == &canonical) {
        paths.push(canonical.clone());
    }
    Ok(Some(canonical.to_string_lossy().to_string()))
}

/// Write exported text content (Markdown/JSON/notes) to a path previously returned by
/// `pick_save_file_path`. The authorization is consumed after a single write.
#[tauri::command]
fn write_text_file(
    file_path: String,
    content: String,
    state: State<'_, AuthorizedWritePaths>,
) -> Result<(), String> {
    let requested = Path::new(&file_path);
    let normalized = if requested.exists() {
        requested
            .canonicalize()
            .map_err(|e| format!("无效的导出路径: {e}"))?
    } else {
        let parent = requested
            .parent()
            .ok_or_else(|| "无效的导出路径".to_string())?
            .canonicalize()
            .map_err(|e| format!("导出目录不存在或无法访问: {e}"))?;
        let name = requested
            .file_name()
            .ok_or_else(|| "无效的导出文件名".to_string())?;
        parent.join(name)
    };

    let mut paths = state
        .0
        .lock()
        .map_err(|_| "授权写入路径状态不可用".to_string())?;
    let Some(idx) = paths.iter().position(|p| p == &normalized) else {
        return Err("该路径未经保存对话框授权，已拒绝写入。".to_string());
    };
    paths.remove(idx);
    drop(paths);

    std::fs::write(&normalized, content.as_bytes())
        .map_err(|e| format!("写入导出文件失败: {e}"))
}

/// Service name under which EchoShelf stores credentials in the OS keychain.
const KEYCHAIN_SERVICE: &str = "io.github.ahzhangjing.echoshelf";

/// Only these credential slots may be read/written through the keychain bridge.
const KEYCHAIN_ALLOWED_KEYS: [&str; 4] = [
    "tts.compatApiKey",
    "ai.apiKey",
    "webdav.password",
    "abs.apiToken",
];

fn ensure_keychain_key_allowed(key: &str) -> Result<(), String> {
    if KEYCHAIN_ALLOWED_KEYS.contains(&key) {
        Ok(())
    } else {
        Err("不允许的凭据键名".to_string())
    }
}

/// Read a credential from the OS keychain (macOS Keychain / Windows Credential Manager /
/// Linux Secret Service). Returns `Ok(None)` when no entry exists yet.
#[tauri::command]
fn keychain_get_secret(key: String) -> Result<Option<String>, String> {
    ensure_keychain_key_allowed(&key)?;
    #[cfg(desktop)]
    {
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key)
            .map_err(|e| format!("系统凭据库不可用: {e}"))?;
        match entry.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(format!("读取系统凭据失败: {e}")),
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = key;
        Err("系统凭据库仅在桌面客户端可用".to_string())
    }
}

/// Store (or delete, when `value` is empty) a credential in the OS keychain.
#[tauri::command]
fn keychain_set_secret(key: String, value: String) -> Result<(), String> {
    ensure_keychain_key_allowed(&key)?;
    #[cfg(desktop)]
    {
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key)
            .map_err(|e| format!("系统凭据库不可用: {e}"))?;
        if value.is_empty() {
            match entry.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
                Err(e) => Err(format!("删除系统凭据失败: {e}")),
            }
        } else {
            entry
                .set_password(&value)
                .map_err(|e| format!("写入系统凭据失败: {e}"))
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = (key, value);
        Err("系统凭据库仅在桌面客户端可用".to_string())
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopOpenFilePayload {
    name: String,
    mime_type: String,
    base64: String,
}

struct PendingDesktopOpenFiles {
    inner: Mutex<(bool, Vec<DesktopOpenFilePayload>)>,
}

#[cfg(desktop)]
fn desktop_mime_for_ext(ext: &str) -> Option<&'static str> {
    match ext {
        "epub" => Some("application/epub+zip"),
        "pdf" => Some("application/pdf"),
        "txt" => Some("text/plain"),
        "md" | "markdown" => Some("text/markdown"),
        "docx" => Some("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        "mobi" | "prc" => Some("application/x-mobipocket-ebook"),
        "opml" => Some("application/xml"),
        "mp3" => Some("audio/mpeg"),
        "m4a" | "m4b" => Some("audio/mp4"),
        "wav" => Some("audio/wav"),
        "flac" => Some("audio/flac"),
        "ogg" => Some("audio/ogg"),
        _ => None,
    }
}

#[cfg(desktop)]
fn read_desktop_open_file_payload(raw_arg: &str) -> Option<DesktopOpenFilePayload> {
    if raw_arg.starts_with('-') {
        return None;
    }
    let path = Path::new(raw_arg);
    if !path.is_file() {
        return None;
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())?;
    let mime_type = desktop_mime_for_ext(&ext)?;
    let meta = std::fs::metadata(path).ok()?;
    if meta.len() == 0 || meta.len() > MAX_LOCAL_FILE_READ_BYTES as u64 {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("imported-file")
        .to_string();
    Some(DesktopOpenFilePayload {
        name,
        mime_type: mime_type.to_string(),
        base64: base64::engine::general_purpose::STANDARD.encode(&bytes),
    })
}

#[cfg(desktop)]
fn enqueue_desktop_open_files(app: &tauri::AppHandle, args: Vec<String>) {
    let app_handle = app.clone();
    std::thread::spawn(move || {
        for arg in args {
            let Some(payload) = read_desktop_open_file_payload(&arg) else {
                continue;
            };
            let state = app_handle.state::<PendingDesktopOpenFiles>();
            let should_emit = if let Ok(mut guard) = state.inner.lock() {
                if guard.0 {
                    true
                } else {
                    guard.1.push(payload.clone());
                    false
                }
            } else {
                false
            };
            if should_emit {
                let _ = app_handle.emit("echoshelf://open-file", payload);
            }
        }
    });
}

#[tauri::command]
fn consume_pending_desktop_open_files(
    state: State<'_, PendingDesktopOpenFiles>,
) -> Vec<DesktopOpenFilePayload> {
    match state.inner.lock() {
        Ok(mut guard) => {
            guard.0 = true;
            std::mem::take(&mut guard.1)
        }
        Err(_) => Vec::new(),
    }
}

#[cfg(desktop)]
fn is_zh_system_locale() -> bool {
    for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(val) = std::env::var(key) {
            let lower = val.to_ascii_lowercase();
            if !lower.is_empty() {
                return lower.starts_with("zh");
            }
        }
    }
    true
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
        // 1. Single-instance lock MUST be registered first
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            focus_main_window(app);
            if args.len() > 1 {
                enqueue_desktop_open_files(app, args.into_iter().skip(1).collect());
            }
        }));

        // 2. Remember window size & position across sessions
        builder = builder.plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["mini-bar", "desktop-lyrics"])
                .build(),
        );
    }

    builder = builder
        .manage(CloseToTrayState(AtomicBool::new(true)))
        .manage(AuthorizedDirs(Mutex::new(Vec::new())))
        .manage(AuthorizedWritePaths(Mutex::new(Vec::new())))
        .manage(MediaHotkeysEnabledState(AtomicBool::new(false)))
        .manage(PendingDesktopOpenFiles {
            inner: Mutex::new((false, Vec::new())),
        })
        .manage(AudioProxyState {
            port: Mutex::new(0),
            token: generate_proxy_token(),
            sessions: Arc::new(Mutex::new(HashMap::new())),
            seq: AtomicU64::new(0),
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init());

    builder
        .invoke_handler(tauri::generate_handler![
            set_close_to_tray,
            quit_app,
            show_main_window,
            toggle_mini_bar,
            toggle_desktop_lyrics,
            set_desktop_lyrics_click_through,
            set_media_hotkeys_enabled,
            native_neural_tts_voices,
            native_neural_tts_synthesize,
            native_http_request,
            pick_and_authorize_folder,
            list_authorized_folders,
            revoke_authorized_folder,
            scan_local_folder,
            read_local_file_bytes,
            read_local_file_range,
            pick_save_file_path,
            write_text_file,
            keychain_get_secret,
            keychain_set_secret,
            register_audio_proxy_stream,
            clear_audio_proxy_streams,
            consume_pending_desktop_open_files,
        ])
        .setup(|app| {
            // Load persisted authorized local folders on startup (filtering deleted dirs)
            let restored_dirs = load_authorized_dirs_from_disk(app.handle());
            if !restored_dirs.is_empty() {
                if let Ok(mut guard) = app.state::<AuthorizedDirs>().0.lock() {
                    *guard = restored_dirs;
                }
            }

            // Pick up any file paths passed on cold start via OS file association
            #[cfg(desktop)]
            {
                let startup_args: Vec<String> = std::env::args().skip(1).collect();
                if !startup_args.is_empty() {
                    enqueue_desktop_open_files(app.handle(), startup_args);
                }
            }

            // Start controlled loopback-only audio stream proxy for anti-hotlink headers & EQ
            #[cfg(desktop)]
            {
                let proxy_state = app.state::<AudioProxyState>();
                let sessions = proxy_state.sessions.clone();
                let token = proxy_state.token.clone();
                if let Ok(std_listener) = std::net::TcpListener::bind("127.0.0.1:0") {
                    if let Ok(addr) = std_listener.local_addr() {
                        let _ = std_listener.set_nonblocking(true);
                        if let Ok(mut p) = proxy_state.port.lock() {
                            *p = addr.port();
                        }
                        tauri::async_runtime::spawn(async move {
                            if let Ok(listener) = tokio::net::TcpListener::from_std(std_listener) {
                                loop {
                                    if let Ok((stream, _)) = listener.accept().await {
                                        let tok = token.clone();
                                        let sess = sessions.clone();
                                        tauri::async_runtime::spawn(async move {
                                            handle_audio_proxy_conn(stream, tok, sess).await;
                                        });
                                    }
                                }
                            }
                        });
                    }
                }
            }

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

                // Native System Tray Icon + Playback & Mini-Bar Menu (locale-aware)
                let handle = app.handle();
                let zh = is_zh_system_locale();
                let show_item = MenuItem::with_id(
                    handle,
                    "show",
                    if zh { "显示 / 隐藏 EchoShelf" } else { "Show / Hide EchoShelf" },
                    true,
                    None::<&str>,
                )?;
                let mini_item = MenuItem::with_id(
                    handle,
                    "mini-bar",
                    if zh { "悬浮字幕小窗 (置顶)" } else { "Floating Mini Bar (Pin)" },
                    true,
                    None::<&str>,
                )?;
                let lyrics_item = MenuItem::with_id(
                    handle,
                    "desktop-lyrics",
                    if zh { "桌面歌词 (置顶)" } else { "Desktop Lyrics (Pin)" },
                    true,
                    None::<&str>,
                )?;
                let unlock_lyrics_item = MenuItem::with_id(
                    handle,
                    "unlock-desktop-lyrics",
                    if zh { "解锁桌面歌词 (鼠标穿透)" } else { "Unlock Desktop Lyrics" },
                    true,
                    None::<&str>,
                )?;
                let play_item = MenuItem::with_id(
                    handle,
                    "toggle-play",
                    if zh { "播放 / 暂停" } else { "Play / Pause" },
                    true,
                    None::<&str>,
                )?;
                let prev_item = MenuItem::with_id(
                    handle,
                    "prev-chapter",
                    if zh { "上一曲 / 上一章" } else { "Previous Track / Chapter" },
                    true,
                    None::<&str>,
                )?;
                let next_item = MenuItem::with_id(
                    handle,
                    "next-chapter",
                    if zh { "下一曲 / 下一章" } else { "Next Track / Chapter" },
                    true,
                    None::<&str>,
                )?;
                let sep = PredefinedMenuItem::separator(handle)?;
                let quit_item = MenuItem::with_id(
                    handle,
                    "quit",
                    if zh { "完全退出 EchoShelf" } else { "Quit EchoShelf" },
                    true,
                    None::<&str>,
                )?;

                let menu = Menu::with_items(
                    handle,
                    &[
                        &show_item,
                        &mini_item,
                        &lyrics_item,
                        &unlock_lyrics_item,
                        &play_item,
                        &prev_item,
                        &next_item,
                        &sep,
                        &quit_item,
                    ],
                )?;

                let mut tray_builder = TrayIconBuilder::with_id("echoshelf-tray")
                    .tooltip("EchoShelf · 回声")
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
                        "mini-bar" => {
                            let is_open = app
                                .get_webview_window("mini-bar")
                                .and_then(|w| w.is_visible().ok())
                                .unwrap_or(false);
                            let _ = toggle_mini_bar(!is_open, app.clone());
                        }
                        "desktop-lyrics" => {
                            let is_open = app
                                .get_webview_window("desktop-lyrics")
                                .and_then(|w| w.is_visible().ok())
                                .unwrap_or(false);
                            let _ = toggle_desktop_lyrics(!is_open, app.clone());
                        }
                        "unlock-desktop-lyrics" => {
                            let _ = set_desktop_lyrics_click_through(false, app.clone());
                            let _ = app.emit("echoshelf://music-action", "unlock-lyrics");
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

                // Only the non-conflicting Ctrl+Alt+Space shortcut is always active.
                // Media keys are registered dynamically by set_media_hotkeys_enabled while playing.
                let _ = app.global_shortcut().register(sc_ctrl_alt_space);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(desktop)]
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "mini-bar" || window.label() == "desktop-lyrics" {
                    api.prevent_close();
                    let _ = window.hide();
                    return;
                }
                let close_to_tray = window
                    .state::<CloseToTrayState>()
                    .0
                    .load(Ordering::Relaxed);
                if close_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    // Destroy the hidden mini-bar window too instead of leaving an orphan process
                    window.app_handle().exit(0);
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building EchoShelf desktop application")
        .run(|app_handle, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                let paths: Vec<String> = urls
                    .into_iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .map(|p| p.to_string_lossy().to_string())
                    .collect();
                if !paths.is_empty() {
                    focus_main_window(app_handle);
                    enqueue_desktop_open_files(app_handle, paths);
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app_handle, event);
        });
}
