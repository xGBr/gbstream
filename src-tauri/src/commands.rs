//! Comandos IPC expostos à interface.

use std::path::{Path, PathBuf};

use crate::capture;

#[tauri::command]
pub async fn list_capture_devices() -> Result<capture::CaptureInventory, String> {
    // A enumeração de hardware é bloqueante e pode demorar com drivers USB
    tauri::async_runtime::spawn_blocking(capture::enumerate_devices)
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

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

// ---- Janela principal: nasce escondida e só aparece com a interface pronta ----

/// Mostra a janela principal (a interface chama isso depois do primeiro desenho).
#[tauri::command]
pub fn show_main_window(app: tauri::AppHandle) {
    use tauri::Manager;
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Plano B: se a interface não avisar em alguns segundos (erro ao carregar), mostra a janela
/// mesmo assim para o app nunca ficar invisível.
pub fn show_main_window_after(app: tauri::AppHandle, seconds: u64) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(seconds));
        use tauri::Manager;
        if let Some(window) = app.get_webview_window("main") {
            if !window.is_visible().unwrap_or(true) {
                let _ = window.show();
            }
        }
    });
}

// ---- Glossário padrão de tradução (arquivo que acompanha a instalação) ----

const BUILTIN_GLOSSARY_RESOURCE: &str = "resources/glossario-padrao.csv";
const BUILTIN_GLOSSARY_MAX_BYTES: u64 = 2 * 1024 * 1024;

#[derive(serde::Serialize)]
pub struct BuiltinGlossary {
    /// Conteúdo do arquivo (UTF-8, sem BOM).
    pub text: String,
    /// Caminho completo do arquivo, para o usuário encontrar e editar.
    pub path: String,
    /// Pasta que contém o arquivo.
    pub folder: String,
}

/// Remove o prefixo `\\?\` que o Windows coloca em caminhos absolutos e que o usuário não reconhece.
fn display_path(path: &Path) -> String {
    let text = path.to_string_lossy().to_string();
    text.strip_prefix(r"\\?\")
        .map(str::to_string)
        .unwrap_or(text)
}

fn read_glossary_file(path: &Path) -> Result<String, String> {
    let meta =
        std::fs::metadata(path).map_err(|e| format!("Glossário padrão não encontrado: {e}"))?;
    if meta.len() > BUILTIN_GLOSSARY_MAX_BYTES {
        return Err("O arquivo do glossário padrão é grande demais (máximo 2 MB).".to_string());
    }
    let bytes =
        std::fs::read(path).map_err(|e| format!("Não foi possível ler o glossário padrão: {e}"))?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(text.trim_start_matches('\u{feff}').to_string())
}

/// Lê o glossário padrão instalado junto com o app e diz onde ele está.
#[tauri::command(async)]
pub fn get_builtin_glossary(app: tauri::AppHandle) -> Result<BuiltinGlossary, String> {
    use tauri::Manager;
    let path: PathBuf = app
        .path()
        .resolve(
            BUILTIN_GLOSSARY_RESOURCE,
            tauri::path::BaseDirectory::Resource,
        )
        .map_err(|e| e.to_string())?;
    let text = read_glossary_file(&path)?;
    let folder = path.parent().map(display_path).unwrap_or_default();
    Ok(BuiltinGlossary {
        text,
        path: display_path(&path),
        folder,
    })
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
        assert!(is_release_url(
            "https://github.com/xGBr/gbstream/releases/latest"
        ));
        assert!(is_release_url(
            "https://github.com/xGBr/gbstream/releases/tag/v0.1.0-build.5"
        ));
        assert!(!is_release_url("https://evil.example/releases"));
        assert!(!is_release_url("https://github.com/other/repo/releases"));
        assert!(!is_release_url(
            "https://github.com/xGBr/gbstream/releases x"
        ));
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

fn pending_update() -> &'static std::sync::Mutex<Option<tauri_plugin_updater::Update>> {
    static PENDING: std::sync::OnceLock<std::sync::Mutex<Option<tauri_plugin_updater::Update>>> =
        std::sync::OnceLock::new();
    PENDING.get_or_init(|| std::sync::Mutex::new(None))
}

/// Procura uma versão nova assinada no GitHub Releases (latest.json).
/// Devolve `None` quando já está na versão mais recente.
#[tauri::command]
pub async fn check_app_update(app: tauri::AppHandle) -> Result<Option<AppUpdateInfo>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;
    // Guarda a atualização encontrada: a instalação usa exatamente esta, sem consultar de novo.
    if let Ok(mut pending) = pending_update().lock() {
        *pending = update.clone();
    }
    Ok(update.map(|u| AppUpdateInfo {
        version: u.version.clone(),
        current_version: u.current_version.clone(),
        notes: u.body.clone(),
    }))
}

static UPDATE_DOWNLOADED: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static UPDATE_TOTAL: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Quanto da atualização já foi baixado. `total` é 0 quando o servidor não informou o tamanho.
#[derive(serde::Serialize)]
pub struct UpdateProgress {
    pub downloaded: u64,
    pub total: u64,
    /// 0 a 100; ausente enquanto o tamanho total é desconhecido.
    pub percent: Option<u8>,
}

/// Porcentagem (0 a 100) do download, ou `None` enquanto o tamanho total é desconhecido.
fn update_percent(downloaded: u64, total: u64) -> Option<u8> {
    if total == 0 {
        return None;
    }
    Some((downloaded.min(total) * 100 / total) as u8)
}

/// Andamento do download da atualização, lido pela barra de progresso a cada fração de segundo.
#[tauri::command]
pub fn get_update_progress() -> UpdateProgress {
    use std::sync::atomic::Ordering;
    let downloaded = UPDATE_DOWNLOADED.load(Ordering::Relaxed);
    let total = UPDATE_TOTAL.load(Ordering::Relaxed);
    UpdateProgress {
        downloaded,
        total,
        percent: update_percent(downloaded, total),
    }
}

/// Baixa a atualização, confere a assinatura, instala e reinicia o app.
/// O front-end só deve chamar isto sem live nem gravação em andamento.
#[tauri::command]
pub async fn install_app_update(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let cached = pending_update().lock().ok().and_then(|mut p| p.take());
    let update = match cached {
        Some(update) => update,
        None => {
            let updater = app.updater().map_err(|e| e.to_string())?;
            let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
                return Err("Nenhuma atualização disponível.".to_string());
            };
            update
        }
    };
    use std::sync::atomic::Ordering;
    UPDATE_DOWNLOADED.store(0, Ordering::Relaxed);
    UPDATE_TOTAL.store(0, Ordering::Relaxed);
    update
        .download_and_install(
            |chunk, total| {
                UPDATE_DOWNLOADED.fetch_add(chunk as u64, Ordering::Relaxed);
                if let Some(total) = total {
                    UPDATE_TOTAL.store(total, Ordering::Relaxed);
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    app.restart()
}

/// Versão em execução (a do tauri.conf.json, já com o número do build no release).
#[tauri::command]
pub fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Uma tecla de atalho global: o `id` volta ao app pelo evento `capiview-hotkey`.
#[derive(serde::Deserialize)]
pub struct GlobalHotkeyEntry {
    pub id: String,
    pub accelerator: String,
}

/// Troca os atalhos que funcionam com qualquer programa em foco. Lista vazia = desliga todos.
/// Devolve as teclas que não puderam ser reservadas (outro programa já usa, ou texto inválido).
#[tauri::command]
pub fn set_global_hotkeys(
    app: tauri::AppHandle,
    entries: Vec<GlobalHotkeyEntry>,
) -> Result<Vec<String>, String> {
    use tauri::Emitter;
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

    let manager = app.global_shortcut();
    manager.unregister_all().map_err(|e| e.to_string())?;

    let mut failed = Vec::new();
    for entry in entries {
        let Ok(shortcut) = entry.accelerator.parse::<Shortcut>() else {
            failed.push(entry.accelerator);
            continue;
        };
        let id = entry.id;
        let registered = manager.on_shortcut(shortcut, move |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                let _ = app.emit("capiview-hotkey", id.clone());
            }
        });
        if registered.is_err() {
            failed.push(entry.accelerator);
        }
    }
    Ok(failed)
}

/// Deixa a janela do app sempre por cima das outras (ou volta ao normal).
#[tauri::command]
pub fn set_always_on_top(window: tauri::WebviewWindow, value: bool) -> Result<(), String> {
    window.set_always_on_top(value).map_err(|e| e.to_string())
}

/// Tamanho, posição e estado da janela antes de virar mini-player.
struct SavedWindow {
    size: tauri::PhysicalSize<u32>,
    position: tauri::PhysicalPosition<i32>,
    maximized: bool,
}

fn saved_window() -> &'static std::sync::Mutex<Option<SavedWindow>> {
    static SAVED: std::sync::OnceLock<std::sync::Mutex<Option<SavedWindow>>> = std::sync::OnceLock::new();
    SAVED.get_or_init(|| std::sync::Mutex::new(None))
}

const COMPACT_WIDTH: f64 = 480.0;
const COMPACT_HEIGHT: f64 = 270.0;
const NORMAL_MIN_WIDTH: f64 = 1024.0;
const NORMAL_MIN_HEIGHT: f64 = 680.0;

/// Mini-player: encolhe a janela, tira a borda e guarda o tamanho de antes. `enabled = false` restaura.
#[tauri::command]
pub fn set_compact_window(window: tauri::WebviewWindow, enabled: bool) -> Result<(), String> {
    use tauri::{LogicalSize, Size};

    let mut saved = saved_window().lock().map_err(|_| "Falha ao acessar o estado da janela.".to_string())?;
    if enabled {
        if saved.is_none() {
            let maximized = window.is_maximized().unwrap_or(false);
            if maximized {
                window.unmaximize().map_err(|e| e.to_string())?;
            }
            let size = window.outer_size().map_err(|e| e.to_string())?;
            let position = window.outer_position().map_err(|e| e.to_string())?;
            *saved = Some(SavedWindow { size, position, maximized });
        }
        window.set_min_size(None::<Size>).map_err(|e| e.to_string())?;
        window.set_decorations(false).map_err(|e| e.to_string())?;
        window
            .set_size(LogicalSize::new(COMPACT_WIDTH, COMPACT_HEIGHT))
            .map_err(|e| e.to_string())?;
    } else {
        window.set_decorations(true).map_err(|e| e.to_string())?;
        window
            .set_min_size(Some(LogicalSize::new(NORMAL_MIN_WIDTH, NORMAL_MIN_HEIGHT)))
            .map_err(|e| e.to_string())?;
        if let Some(previous) = saved.take() {
            window.set_size(previous.size).map_err(|e| e.to_string())?;
            window.set_position(previous.position).map_err(|e| e.to_string())?;
            if previous.maximized {
                window.maximize().map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod update_progress_tests {
    use super::update_percent;

    #[test]
    fn porcentagem_do_download() {
        assert_eq!(update_percent(0, 0), None);
        assert_eq!(update_percent(50, 200), Some(25));
        assert_eq!(update_percent(200, 200), Some(100));
        assert_eq!(update_percent(300, 200), Some(100));
    }
}

#[cfg(test)]
mod glossary_tests {
    use super::{display_path, read_glossary_file};
    use std::path::Path;

    #[test]
    fn glossario_remove_bom_e_prefixo_do_windows() {
        let dir = std::env::temp_dir().join(format!("capiview-glossario-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("g.csv");
        std::fs::write(&file, "\u{feff}Super Mushroom;Supercogumelo\n").unwrap();
        assert_eq!(
            read_glossary_file(&file).unwrap(),
            "Super Mushroom;Supercogumelo\n"
        );
        assert!(read_glossary_file(&dir.join("nao-existe.csv")).is_err());
        assert_eq!(
            display_path(Path::new(r"\\?\C:\App\g.csv")),
            r"C:\App\g.csv"
        );
        assert_eq!(
            display_path(Path::new("/usr/lib/capiview/g.csv")),
            "/usr/lib/capiview/g.csv"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
