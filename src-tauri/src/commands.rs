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
