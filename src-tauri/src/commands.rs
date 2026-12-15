//! Comandos IPC expostos à interface.

use std::path::Path;
use tauri::State;
use tokio::sync::Mutex;

use crate::capture;
use crate::stream;

#[derive(Default)]
pub struct StudioState {
    stream: Mutex<stream::StreamManager>,
}

#[tauri::command]
pub async fn list_capture_devices() -> Result<capture::CaptureInventory, String> {
    // A enumeração de hardware é bloqueante e pode demorar com drivers USB
    tauri::async_runtime::spawn_blocking(capture::enumerate_devices)
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn start_multistream(
    state: State<'_, StudioState>,
    config: stream::BroadcastConfig,
) -> Result<stream::StreamStatus, String> {
    state
        .stream
        .lock()
        .await
        .start(config)
        .await
        .map_err(|e| e.to_string())
}

/// Quais encoders AV1 de hardware este computador (e o FFmpeg instalado) realmente suportam.
#[tauri::command]
pub async fn detect_av1_encoders() -> Result<Vec<stream::HardwareEncoder>, String> {
    stream::detect_av1_encoders(&stream::resolve_ffmpeg_binary())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn stop_multistream(
    state: State<'_, StudioState>,
) -> Result<stream::StreamStatus, String> {
    state
        .stream
        .lock()
        .await
        .stop()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn verify_stream_targets(
    targets: Vec<stream::VerifyTargetInput>,
) -> Result<Vec<stream::TargetDiagnostic>, String> {
    Ok(stream::verify_targets(targets).await)
}

#[tauri::command]
pub async fn get_stream_diagnostics_log(state: State<'_, StudioState>) -> Result<String, String> {
    Ok(state.stream.lock().await.diagnostics_log().await)
}

/// Abre uma pasta existente no explorador de arquivos do sistema.
#[tauri::command]
pub fn open_output_folder(path: String) -> Result<(), String> {
    let folder = Path::new(path.trim());
    if !folder.is_absolute() || !folder.is_dir() {
        return Err("Pasta não encontrada.".to_string());
    }
    let opener = if cfg!(target_os = "windows") {
        "explorer"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    // `components` normaliza as barras, exigência do explorer.exe
    std::process::Command::new(opener)
        .arg(folder.components().collect::<std::path::PathBuf>())
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

const RELEASES_URL_PREFIX: &str = "https://github.com/xGBr/gbstream/releases";

fn is_release_url(url: &str) -> bool {
    url.starts_with(RELEASES_URL_PREFIX) && !url.contains(char::is_whitespace)
}

/// Abre a página de releases do CapiView no navegador padrão (somente URLs do próprio repositório).
#[tauri::command]
pub fn open_release_page(url: String) -> Result<(), String> {
    let url = url.trim();
    if !is_release_url(url) {
        return Err("URL de release inválida.".to_string());
    }
    let opener = if cfg!(target_os = "windows") {
        "explorer"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(opener)
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod release_url_tests {
    use super::is_release_url;

    #[test]
    fn accepts_only_own_repository_releases() {
        assert!(is_release_url("https://github.com/xGBr/gbstream/releases/latest"));
        assert!(is_release_url("https://github.com/xGBr/gbstream/releases/tag/v0.1.0-build.5"));
        assert!(!is_release_url("https://evil.example/releases"));
        assert!(!is_release_url("https://github.com/other/repo/releases"));
        assert!(!is_release_url("https://github.com/xGBr/gbstream/releases x"));
    }
}

/// Dados de uma atualização disponível para instalar dentro do próprio app.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub version: String,
    pub current_version: String,
    pub notes: Option<String>,
}

/// Procura uma versão nova assinada no GitHub Releases (latest.json).
/// Devolve `None` quando já está na versão mais recente.
#[tauri::command]
pub async fn check_app_update(app: tauri::AppHandle) -> Result<Option<AppUpdateInfo>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;
    Ok(update.map(|u| AppUpdateInfo {
        version: u.version.clone(),
        current_version: u.current_version.clone(),
        notes: u.body.clone(),
    }))
}

/// Baixa a atualização, confere a assinatura, instala e reinicia o app.
/// O front-end só deve chamar isto sem live nem gravação em andamento.
#[tauri::command]
pub async fn install_app_update(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
        return Err("Nenhuma atualização disponível.".to_string());
    };
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.restart()
}

/// Versão em execução (a do tauri.conf.json, já com o número do build no release).
#[tauri::command]
pub fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}
