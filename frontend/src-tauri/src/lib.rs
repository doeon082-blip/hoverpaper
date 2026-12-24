//! 데스크톱 껍데기. 화면은 웹 그대로이고, 여기서는 "PDF 열기"로 들어온 파일만 넘긴다.

use std::collections::HashSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::webview::DownloadEvent;
use tauri::{Emitter, Manager, State};

/// 서버 업로드 상한과 같다.
const MAX_PDF_BYTES: u64 = 30 * 1024 * 1024;
/// 리포트 메일 주소의 상한(화면 쪽에서 3만 자 안으로 줄여 보낸다).
const MAX_MAIL_URL: usize = 40_000;

/// 운영체제가 열라고 준 파일만 읽게 한다(화면 쪽에서 아무 경로나 읽지 못하게).
#[derive(Default)]
struct Opened {
    waiting: Mutex<Vec<PathBuf>>,
    allowed: Mutex<HashSet<PathBuf>>,
}

fn is_pdf_path(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("pdf"))
        && path.is_file()
}

fn remember(app: &tauri::AppHandle, paths: impl IntoIterator<Item = PathBuf>) {
    let opened = app.state::<Opened>();
    let found: Vec<PathBuf> = paths.into_iter().filter(|p| is_pdf_path(p)).collect();
    if found.is_empty() {
        return;
    }
    if let Ok(mut allowed) = opened.allowed.lock() {
        allowed.extend(found.iter().cloned());
    }
    if let Ok(mut waiting) = opened.waiting.lock() {
        waiting.extend(found);
    }
    // 화면이 아직 안 떴으면 이 알림은 사라지지만, 뜨면서 take_opened_files를 부른다.
    let _ = app.emit("opened-files", ());
}

/// 윈도우·리눅스는 실행 인자로 파일 경로가 온다.
fn from_args(args: &[String], cwd: &Path) -> Vec<PathBuf> {
    args.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .map(|arg| cwd.join(arg))
        .collect()
}

#[tauri::command]
fn take_opened_files(opened: State<'_, Opened>) -> Vec<String> {
    opened
        .waiting
        .lock()
        .map(|mut waiting| {
            waiting
                .drain(..)
                .map(|p| p.to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default()
}

#[tauri::command]
fn read_pdf(path: String, opened: State<'_, Opened>) -> Result<tauri::ipc::Response, String> {
    let path = PathBuf::from(path);
    let allowed = opened
        .allowed
        .lock()
        .map(|set| set.contains(&path))
        .unwrap_or(false);
    if !allowed {
        return Err("열기로 받은 파일이 아니에요.".into());
    }
    // 상한보다 1바이트 더 읽어 보면 큰 파일을 통째로 올리지 않고 알 수 있다.
    let mut data = Vec::new();
    std::fs::File::open(&path)
        .and_then(|file| file.take(MAX_PDF_BYTES + 1).read_to_end(&mut data))
        .map_err(|_| "파일을 읽지 못했어요.".to_string())?;
    if data.len() as u64 > MAX_PDF_BYTES {
        return Err("PDF는 30MB까지 열 수 있어요.".into());
    }
    Ok(tauri::ipc::Response::new(data))
}

fn is_mail_url(url: &str) -> bool {
    url.starts_with("mailto:") && url.len() <= MAX_MAIL_URL
}

/// 리포트를 메일 앱으로 넘긴다. mailto 주소만 받고, 셸을 거치지 않아 본문 글이 명령이 되지 않는다.
#[tauri::command]
fn open_mail(url: String) -> Result<(), String> {
    if !is_mail_url(&url) {
        return Err("메일 주소 형식이 아니에요.".into());
    }
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("open");
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut command = std::process::Command::new("rundll32");
        command.arg("url.dll,FileProtocolHandler");
        command
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut command = std::process::Command::new("xdg-open");
    command
        .arg(&url)
        .spawn()
        .map(|_| ())
        .map_err(|_| "메일 앱을 열지 못했어요.".to_string())
}

pub fn run() {
    let app = tauri::Builder::default()
        // 가장 먼저 등록해야 두 번째 실행을 확실히 잡는다.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            remember(app, from_args(&args, Path::new(&cwd)));
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Opened::default())
        .invoke_handler(tauri::generate_handler![take_opened_files, read_pdf, open_mail])
        .setup(|app| {
            // 창은 여기서 만든다: 다운로드 처리기가 없으면 맥 웹뷰가 내보내기 저장을 취소한다.
            let window = app
                .config()
                .app
                .windows
                .first()
                .cloned()
                .ok_or("창 설정이 없어요")?;
            tauri::WebviewWindowBuilder::from_config(app.handle(), &window)?
                // 저장 위치는 다운로드 폴더(같은 이름이면 번호를 붙임). 끝나면 화면에 성공 여부를
                // 알린다: 맥에서 폴더 접근을 거절하면 저장이 안 되는데 화면은 그걸 알 길이 없다.
                .on_download(|webview, event| {
                    if let DownloadEvent::Finished { success, .. } = event {
                        let _ = webview.emit("download-finished", success);
                    }
                    true
                })
                .build()?;
            let args: Vec<String> = std::env::args().collect();
            let cwd = std::env::current_dir().unwrap_or_default();
            remember(app.handle(), from_args(&args, &cwd));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("HoverPaper를 시작하지 못했어요");

    app.run(|_app, _event| {
        // 맥은 실행 인자가 아니라 이 이벤트로 온다. 빠뜨리면 앱만 켜지고 파일이 안 열린다.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            remember(_app, urls.into_iter().filter_map(|u| u.to_file_path().ok()));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{is_mail_url, MAX_MAIL_URL};

    #[test]
    fn only_mail_links_are_opened() {
        assert!(is_mail_url("mailto:me@example.com?subject=a"));
        assert!(!is_mail_url("file:///etc/passwd"));
        assert!(!is_mail_url("https://example.com"));
        assert!(!is_mail_url(&format!("mailto:{}", "a".repeat(MAX_MAIL_URL))));
    }
}
