//! Salvamento de capturas (fotos, gravações e clipes) na pasta Vídeos\CapiView do usuário.
//! O navegador embutido só sabe baixar para a pasta Downloads, então a gravação em disco é feita aqui.

use serde::Serialize;
use std::collections::HashMap;
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::Manager;

const MEDIA_FOLDER_NAME: &str = "CapiView";

struct OpenWriter {
    file: File,
    path: PathBuf,
}

fn writers() -> &'static Mutex<HashMap<u64, OpenWriter>> {
    static WRITERS: OnceLock<Mutex<HashMap<u64, OpenWriter>>> = OnceLock::new();
    WRITERS.get_or_init(|| Mutex::new(HashMap::new()))
}

static NEXT_TOKEN: AtomicU64 = AtomicU64::new(1);

/// Deixa só o nome do arquivo (sem pastas) e troca caracteres inválidos no Windows.
pub fn sanitize_file_name(raw: &str) -> String {
    let last = raw.rsplit(['/', '\\']).next().unwrap_or("");
    let cleaned: String = last
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').trim().to_string();
    if trimmed.is_empty() {
        "CapiView_captura".to_string()
    } else {
        trimmed
    }
}

/// Escolhe um nome que ainda não exista na pasta: "nome.ext", "nome (1).ext", "nome (2).ext"…
pub fn unique_path(dir: &Path, file_name: &str, exists: impl Fn(&Path) -> bool) -> PathBuf {
    let candidate = dir.join(file_name);
    if !exists(&candidate) {
        return candidate;
    }
    let (stem, ext) = match file_name.rfind('.') {
        Some(i) if i > 0 => (&file_name[..i], &file_name[i..]),
        _ => (file_name, ""),
    };
    for n in 1..10_000 {
        let next = dir.join(format!("{stem} ({n}){ext}"));
        if !exists(&next) {
            return next;
        }
    }
    dir.join(format!("{stem} (novo){ext}"))
}

/// Pasta padrão: Vídeos do usuário + CapiView (no Windows, respeita Vídeos redirecionado/OneDrive).
fn default_media_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .video_dir()
        .ok()
        .or_else(|| app.path().home_dir().ok().map(|h| h.join("Videos")))
        .ok_or_else(|| "Não foi possível localizar a pasta Vídeos do usuário.".to_string())?;
    Ok(base.join(MEDIA_FOLDER_NAME))
}

/// Pasta escolhida: a personalizada (se for um caminho absoluto) ou a padrão.
fn resolve_media_dir(app: &tauri::AppHandle, custom: Option<&str>) -> Result<PathBuf, String> {
    if let Some(custom) = custom.map(str::trim).filter(|c| !c.is_empty()) {
        let path = PathBuf::from(custom);
        if path.is_absolute() {
            return Ok(path.components().collect());
        }
    }
    default_media_dir(app)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaDirInfo {
    pub path: String,
    /// A pasta personalizada foi ignorada (não era um caminho absoluto) e a padrão foi usada.
    pub is_default: bool,
}

/// Devolve (e cria) a pasta onde as capturas são salvas.
#[tauri::command]
pub fn get_media_dir(app: tauri::AppHandle, dir: Option<String>) -> Result<MediaDirInfo, String> {
    let resolved = resolve_media_dir(&app, dir.as_deref())?;
    std::fs::create_dir_all(&resolved).map_err(|e| format!("Não foi possível criar a pasta: {e}"))?;
    let default = default_media_dir(&app)?;
    Ok(MediaDirInfo {
        is_default: resolved == default,
        path: resolved.to_string_lossy().to_string(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaFileHandle {
    pub token: u64,
    pub path: String,
    pub file_name: String,
}

/// Abre um arquivo novo na pasta de capturas (sem sobrescrever outro) e devolve um token para gravar em partes.
#[tauri::command]
pub fn save_media_begin(
    app: tauri::AppHandle,
    file_name: String,
    dir: Option<String>,
) -> Result<MediaFileHandle, String> {
    let folder = resolve_media_dir(&app, dir.as_deref())?;
    std::fs::create_dir_all(&folder).map_err(|e| format!("Não foi possível criar a pasta: {e}"))?;
    let safe_name = sanitize_file_name(&file_name);
    // create_new evita sobrescrever se outro arquivo surgir entre a checagem e a criação
    let mut path = unique_path(&folder, &safe_name, |p| p.exists());
    let mut attempts = 0;
    let file = loop {
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(f) => break f,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && attempts < 20 => {
                attempts += 1;
                path = unique_path(&folder, &safe_name, |p| p.exists());
            }
            Err(e) => return Err(format!("Não foi possível criar o arquivo: {e}")),
        }
    };
    let token = NEXT_TOKEN.fetch_add(1, Ordering::Relaxed);
    let final_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or(safe_name);
    let out = MediaFileHandle {
        token,
        path: path.to_string_lossy().to_string(),
        file_name: final_name,
    };
    writers()
        .lock()
        .map_err(|_| "Falha ao registrar o arquivo.".to_string())?
        .insert(token, OpenWriter { file, path });
    Ok(out)
}

/// Acrescenta uma parte (corpo binário) ao arquivo aberto. Cabeçalho: `x-token`.
#[tauri::command]
pub fn save_media_chunk(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Os dados do arquivo devem ser enviados como bytes.".to_string());
    };
    let token: u64 = request
        .headers()
        .get("x-token")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or("Cabeçalho x-token ausente ou inválido.")?;
    let mut map = writers()
        .lock()
        .map_err(|_| "Falha ao acessar o arquivo.".to_string())?;
    let writer = map.get_mut(&token).ok_or("Arquivo não está aberto.")?;
    writer
        .file
        .write_all(bytes)
        .map_err(|e| format!("Erro ao gravar no disco: {e}"))
}

/// Conclui o arquivo. Com `discard`, apaga o que foi gravado (usado quando o envio falha no meio).
#[tauri::command]
pub fn save_media_finish(token: u64, discard: bool) -> Result<(), String> {
    let writer = writers()
        .lock()
        .map_err(|_| "Falha ao acessar o arquivo.".to_string())?
        .remove(&token);
    let Some(mut writer) = writer else {
        return Ok(());
    };
    if discard {
        drop(writer.file);
        let _ = std::fs::remove_file(&writer.path);
        return Ok(());
    }
    writer
        .file
        .flush()
        .and_then(|_| writer.file.sync_all())
        .map_err(|e| format!("Erro ao finalizar o arquivo: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn sanitize_remove_pastas_e_caracteres_invalidos() {
        assert_eq!(sanitize_file_name("../../etc/passwd"), "passwd");
        assert_eq!(sanitize_file_name("C:\\Users\\x\\video.webm"), "video.webm");
        assert_eq!(sanitize_file_name("a<b>c:d|e?.png"), "a_b_c_d_e_.png");
        assert_eq!(sanitize_file_name("  ..  "), "CapiView_captura");
        assert_eq!(sanitize_file_name(""), "CapiView_captura");
        assert_eq!(sanitize_file_name("CapiView_Screenshot_20261212.png"), "CapiView_Screenshot_20261212.png");
    }

    #[test]
    fn unique_path_numera_sem_sobrescrever() {
        let dir = Path::new("/v/CapiView");
        let taken: HashSet<PathBuf> = [
            dir.join("foto.png"),
            dir.join("foto (1).png"),
        ]
        .into_iter()
        .collect();
        let exists = |p: &Path| taken.contains(p);
        assert_eq!(unique_path(dir, "novo.png", exists), dir.join("novo.png"));
        assert_eq!(unique_path(dir, "foto.png", exists), dir.join("foto (2).png"));
        assert_eq!(unique_path(dir, "semext", |_| false), dir.join("semext"));
    }

    #[test]
    fn grava_em_partes_e_descarta() {
        let tmp = std::env::temp_dir().join(format!("capiview-media-test-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let path = tmp.join("x.bin");
        let file = std::fs::OpenOptions::new().write(true).create_new(true).open(&path).unwrap();
        let token = 9_000_001;
        writers().lock().unwrap().insert(token, OpenWriter { file, path: path.clone() });
        {
            let mut map = writers().lock().unwrap();
            let w = map.get_mut(&token).unwrap();
            w.file.write_all(b"abc").unwrap();
            w.file.write_all(b"def").unwrap();
        }
        save_media_finish(token, false).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"abcdef");

        let path2 = tmp.join("y.bin");
        let file2 = std::fs::OpenOptions::new().write(true).create_new(true).open(&path2).unwrap();
        writers().lock().unwrap().insert(9_000_002, OpenWriter { file: file2, path: path2.clone() });
        save_media_finish(9_000_002, true).unwrap();
        assert!(!path2.exists());
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
