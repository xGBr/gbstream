//! Salvamento de capturas (fotos, gravações e clipes) na pasta Vídeos\CapiView do usuário.
//! O navegador embutido só sabe baixar para a pasta Downloads, então a gravação em disco é feita aqui.

use serde::Serialize;
use std::collections::HashMap;
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tauri::Manager;

const MEDIA_FOLDER_NAME: &str = "CapiView";

struct OpenWriter {
    file: File,
    path: PathBuf,
}

/// Cada arquivo aberto tem a própria trava: gravar um arquivo grande não segura os outros.
type SharedWriter = Arc<Mutex<OpenWriter>>;

fn writers() -> &'static Mutex<HashMap<u64, SharedWriter>> {
    static WRITERS: OnceLock<Mutex<HashMap<u64, SharedWriter>>> = OnceLock::new();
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
    } else if is_windows_reserved_name(&trimmed) {
        format!("_{trimmed}")
    } else {
        trimmed
    }
}

/// Nomes que o Windows reserva (CON, NUL, COM1…), com ou sem extensão: criar um arquivo assim falha ou cai no dispositivo.
fn is_windows_reserved_name(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").trim_end();
    let upper = stem.to_ascii_uppercase();
    matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ["COM", "LPT"].iter().any(|prefix| {
            upper
                .strip_prefix(prefix)
                .is_some_and(|n| matches!(n, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"))
        })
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
#[tauri::command(async)]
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
#[tauri::command(async)]
pub fn save_media_begin(
    app: tauri::AppHandle,
    file_name: String,
    dir: Option<String>,
) -> Result<MediaFileHandle, String> {
    let folder = resolve_media_dir(&app, dir.as_deref())?;
    std::fs::create_dir_all(&folder).map_err(|e| format!("Não foi possível criar a pasta: {e}"))?;
    // O arquivo novo vai aparecer na Galeria pelo protocolo asset: a pasta já precisa estar liberada
    app.asset_protocol_scope()
        .allow_directory(&folder, false)
        .map_err(|e| format!("Não foi possível liberar a pasta para exibição: {e}"))?;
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
        .insert(token, Arc::new(Mutex::new(OpenWriter { file, path })));
    Ok(out)
}

/// Acrescenta uma parte (corpo binário) ao arquivo aberto. Cabeçalho: `x-token`.
#[tauri::command]
pub async fn save_media_chunk(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Os dados do arquivo devem ser enviados como bytes.".to_string());
    };
    let token: u64 = request
        .headers()
        .get("x-token")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or("Cabeçalho x-token ausente ou inválido.")?;
    // Solta a trava geral antes de gravar: só este arquivo fica travado durante a escrita.
    let writer = writers()
        .lock()
        .map_err(|_| "Falha ao acessar o arquivo.".to_string())?
        .get(&token)
        .cloned()
        .ok_or("Arquivo não está aberto.")?;
    // A escrita em disco (até alguns MB) roda na fila de trabalho bloqueante, não no executor async
    let data = bytes.to_vec();
    tauri::async_runtime::spawn_blocking(move || {
        let mut writer = writer
            .lock()
            .map_err(|_| "Falha ao acessar o arquivo.".to_string())?;
        writer
            .file
            .write_all(&data)
            .map_err(|e| format!("Erro ao gravar no disco: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Conclui o arquivo. Com `discard`, apaga o que foi gravado (usado quando o envio falha no meio).
#[tauri::command(async)]
pub fn save_media_finish(token: u64, discard: bool) -> Result<(), String> {
    let shared = writers()
        .lock()
        .map_err(|_| "Falha ao acessar o arquivo.".to_string())?
        .remove(&token);
    let Some(shared) = shared else {
        return Ok(());
    };
    // Uma gravação de pedaço ainda pode estar terminando: espera um instante para ficar com o arquivo sozinho
    let mut current = shared;
    for _ in 0..50 {
        match Arc::try_unwrap(current) {
            Ok(mutex) => return close_writer(mutex, discard),
            Err(back) => {
                current = back;
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
        }
    }
    if discard {
        // Uma escrita lenta (disco externo, por exemplo) ainda segura o arquivo. Esvazia agora, para não
        // sobrar conteúdo, e apaga de verdade assim que a escrita soltar o arquivo (no Windows não dá
        // para apagar um arquivo aberto). Quem chamou não precisa esperar por isso.
        // try_lock: se a escrita lenta ainda segura a trava, não espera por ela (a thread abaixo apaga depois)
        if let Ok(writer) = current.try_lock() {
            let _ = writer.file.set_len(0);
        }
        std::thread::spawn(move || {
            let mut pending = current;
            for _ in 0..3000 {
                match Arc::try_unwrap(pending) {
                    Ok(mutex) => {
                        let _ = close_writer(mutex, true);
                        return;
                    }
                    Err(back) => {
                        pending = back;
                        std::thread::sleep(std::time::Duration::from_millis(20));
                    }
                }
            }
        });
        return Ok(());
    }
    // Ainda em uso depois de ~1 s: conclui pela trava
    let mut writer = current
        .lock()
        .map_err(|_| "Falha ao acessar o arquivo.".to_string())?;
    finish_file(&mut writer.file)
}

fn close_writer(mutex: Mutex<OpenWriter>, discard: bool) -> Result<(), String> {
    let mut writer = mutex
        .into_inner()
        .map_err(|_| "Falha ao acessar o arquivo.".to_string())?;
    if discard {
        // fecha o arquivo antes de apagar (no Windows não dá para apagar um arquivo aberto)
        drop(writer.file);
        let _ = std::fs::remove_file(&writer.path);
        return Ok(());
    }
    finish_file(&mut writer.file)
}

/// Fecha arquivos que ficaram abertos sem `save_media_finish` (ex.: a janela recarregou no meio de
/// uma gravação). O que já foi gravado é mantido. Devolve quantos arquivos foram fechados.
#[tauri::command(async)]
pub fn close_orphan_media() -> usize {
    let orphans: Vec<SharedWriter> = writers()
        .lock()
        .map(|mut map| map.drain().map(|(_, w)| w).collect())
        .unwrap_or_default();
    let count = orphans.len();
    for shared in orphans {
        if let Ok(mut writer) = shared.lock() {
            let _ = finish_file(&mut writer.file);
        }
    }
    count
}

/// Espaço livre do disco onde fica `path`: usa o disco cujo ponto de montagem é o prefixo mais
/// longo do caminho (assim `D:\Capturas` pega o D:, e uma pasta montada em outro disco pega o dela).
/// `path` está dentro de `mount`? No Windows maiúsculas e minúsculas não contam (`c:\jogos` = `C:\Jogos`).
fn path_starts_with(path: &Path, mount: &Path) -> bool {
    if cfg!(windows) {
        let path = path.to_string_lossy().to_lowercase();
        let mount = mount.to_string_lossy().to_lowercase();
        Path::new(&path).starts_with(Path::new(&mount))
    } else {
        path.starts_with(mount)
    }
}

fn pick_free_space(path: &Path, mounts: &[(PathBuf, u64)]) -> Option<u64> {
    mounts
        .iter()
        .filter(|(mount, _)| path_starts_with(path, mount))
        .max_by_key(|(mount, _)| mount.as_os_str().len())
        .map(|(_, free)| *free)
}

/// Caminho sem o prefixo `\\?\` que o Windows coloca em caminhos canônicos.
fn plain_path(path: PathBuf) -> PathBuf {
    let text = path.to_string_lossy().into_owned();
    match text.strip_prefix(r"\\?\") {
        Some(rest) => PathBuf::from(rest),
        None => path,
    }
}

/// Espaço livre, em bytes, do disco da pasta de capturas (para o rodapé). `None` se não der para saber.
#[tauri::command(async)]
pub fn get_free_space(app: tauri::AppHandle, dir: Option<String>) -> Option<u64> {
    let folder = resolve_media_dir(&app, dir.as_deref()).ok()?;
    // A pasta pode ainda não existir (nunca gravou nada): sobe até a primeira que existe.
    let mut probe = folder.as_path();
    while !probe.exists() {
        probe = probe.parent()?;
    }
    let canon = plain_path(probe.canonicalize().unwrap_or_else(|_| probe.to_path_buf()));
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let mounts: Vec<(PathBuf, u64)> = disks
        .list()
        .iter()
        .map(|d| (d.mount_point().to_path_buf(), d.available_space()))
        .collect();
    pick_free_space(&canon, &mounts)
}

fn finish_file(file: &mut File) -> Result<(), String> {
    file.flush()
        .and_then(|_| file.sync_all())
        .map_err(|e| format!("Erro ao finalizar o arquivo: {e}"))
}

const MEDIA_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "webp", "mp4", "mkv", "webm", "mov",
];
const MAX_LISTED_FILES: usize = 5000;

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaFileInfo {
    pub path: String,
    pub dir: String,
    pub file_name: String,
    pub size_bytes: u64,
    /// Quando o arquivo foi criado (ou modificado, se o sistema não informar), em ms desde 1970.
    pub created_ms: u64,
    /// Marcadores (em segundos) gravados durante a gravação; só vídeos têm.
    pub bookmarks: Vec<f64>,
}

const VIDEO_EXTENSIONS: &[&str] = &["mp4", "mkv", "webm", "mov"];
const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp"];
/// Fotos maiores que isso não são lidas para conversão (um print de 4K PNG tem poucos MB).
const MAX_CONVERT_BYTES: u64 = 64 * 1024 * 1024;
const MAX_BOOKMARKS: usize = 500;

fn is_video_file_name(name: &str) -> bool {
    Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| VIDEO_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn is_image_file_name(name: &str) -> bool {
    Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| IMAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn read_image_in_dir(dir: &Path, file_name: &str) -> Result<Vec<u8>, String> {
    let name = sanitize_file_name(file_name);
    if !is_image_file_name(&name) {
        return Err("Só fotos podem ser convertidas.".to_string());
    }
    let path = dir.join(&name);
    let meta = std::fs::metadata(&path).map_err(|_| "O arquivo não está mais na pasta.".to_string())?;
    if !meta.is_file() {
        return Err("O arquivo não está mais na pasta.".to_string());
    }
    if meta.len() > MAX_CONVERT_BYTES {
        return Err("A foto é grande demais para converter.".to_string());
    }
    std::fs::read(&path).map_err(|e| format!("Não foi possível ler a foto: {e}"))
}

/// Entrega os bytes de uma foto da pasta de capturas para o app convertê-la (JPG/WebP) sem depender do navegador ler o arquivo.
#[tauri::command(async)]
pub fn read_media_image(
    app: tauri::AppHandle,
    dir: Option<String>,
    file_name: String,
) -> Result<tauri::ipc::Response, String> {
    let resolved = resolve_media_dir(&app, dir.as_deref())?;
    read_image_in_dir(&resolved, &file_name).map(tauri::ipc::Response::new)
}

/// Arquivo ao lado do vídeo com os marcadores: `jogo.mkv` -> `jogo.mkv.marks.json`.
fn bookmarks_path(media: &Path) -> PathBuf {
    let mut name = media.file_name().map(|n| n.to_os_string()).unwrap_or_default();
    name.push(".marks.json");
    media.with_file_name(name)
}

fn read_bookmarks(media: &Path) -> Vec<f64> {
    std::fs::read_to_string(bookmarks_path(media))
        .ok()
        .and_then(|text| serde_json::from_str::<Vec<f64>>(&text).ok())
        .map(clean_bookmarks)
        .unwrap_or_default()
}

/// Só segundos válidos, em ordem, sem repetição (com 0,1 s de tolerância) e com limite.
fn clean_bookmarks(marks: Vec<f64>) -> Vec<f64> {
    let mut marks: Vec<f64> = marks
        .into_iter()
        .filter(|m| m.is_finite() && *m >= 0.0)
        .map(|m| (m * 10.0).round() / 10.0)
        .collect();
    marks.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    marks.dedup();
    marks.truncate(MAX_BOOKMARKS);
    marks
}

fn write_bookmarks_in_dir(dir: &Path, file_name: &str, marks: Vec<f64>) -> Result<(), String> {
    let file_name = sanitize_file_name(file_name);
    if !is_video_file_name(&file_name) {
        return Err("Marcadores só existem em vídeos.".to_string());
    }
    let media = dir.join(&file_name);
    if !media.is_file() {
        return Err("O vídeo não está mais na pasta.".to_string());
    }
    let marks = clean_bookmarks(marks);
    let sidecar = bookmarks_path(&media);
    if marks.is_empty() {
        let _ = std::fs::remove_file(&sidecar);
        return Ok(());
    }
    let json = serde_json::to_string(&marks).map_err(|e| e.to_string())?;
    std::fs::write(&sidecar, json).map_err(|e| format!("Não foi possível salvar os marcadores: {e}"))
}

/// Guarda os marcadores de um vídeo da pasta de capturas (lista vazia apaga o arquivo de marcadores).
#[tauri::command(async)]
pub fn save_media_bookmarks(
    app: tauri::AppHandle,
    dir: Option<String>,
    file_name: String,
    marks: Vec<f64>,
) -> Result<(), String> {
    let resolved = resolve_media_dir(&app, dir.as_deref())?;
    write_bookmarks_in_dir(&resolved, &file_name, marks)
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeleteFailure {
    pub file_name: String,
    pub error: String,
}

#[derive(Serialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeleteReport {
    pub deleted: Vec<String>,
    pub failed: Vec<DeleteFailure>,
}

/// Apaga de verdade (não vai para a lixeira) fotos e vídeos da pasta de capturas, junto com os marcadores.
fn delete_in_dir(dir: &Path, file_names: &[String]) -> DeleteReport {
    let mut report = DeleteReport::default();
    for raw in file_names {
        let name = sanitize_file_name(raw);
        let path = dir.join(&name);
        if !is_media_file_name(&name) {
            report.failed.push(DeleteFailure {
                file_name: raw.clone(),
                error: "Só é possível apagar fotos e vídeos.".to_string(),
            });
            continue;
        }
        if !path.is_file() {
            // Já não está lá: para a Galeria o resultado é o mesmo de apagado.
            report.deleted.push(name);
            continue;
        }
        match std::fs::remove_file(&path) {
            Ok(()) => {
                let _ = std::fs::remove_file(bookmarks_path(&path));
                report.deleted.push(name);
            }
            Err(e) => report.failed.push(DeleteFailure {
                file_name: name,
                error: format!("Não foi possível apagar: {e}"),
            }),
        }
    }
    report
}

/// Apaga arquivos da pasta de capturas. Devolve o que foi apagado e o que falhou (arquivo aberto em outro programa, por exemplo).
#[tauri::command(async)]
pub fn delete_media(
    app: tauri::AppHandle,
    dir: Option<String>,
    file_names: Vec<String>,
) -> Result<DeleteReport, String> {
    let resolved = resolve_media_dir(&app, dir.as_deref())?;
    Ok(delete_in_dir(&resolved, &file_names))
}

fn is_media_file_name(name: &str) -> bool {
    Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| MEDIA_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn system_time_ms(time: std::time::SystemTime) -> u64 {
    time.duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Lista fotos e vídeos de uma pasta (sem entrar em subpastas), do mais novo para o mais antigo.
fn scan_media_dir(dir: &Path) -> Vec<MediaFileInfo> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut files: Vec<MediaFileInfo> = entries
        .flatten()
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            if !meta.is_file() {
                return None;
            }
            let file_name = entry.file_name().to_string_lossy().to_string();
            if !is_media_file_name(&file_name) {
                return None;
            }
            let created = meta.created().or_else(|_| meta.modified()).ok()?;
            let bookmarks = if is_video_file_name(&file_name) {
                read_bookmarks(&entry.path())
            } else {
                Vec::new()
            };
            Some(MediaFileInfo {
                path: entry.path().to_string_lossy().to_string(),
                dir: dir.to_string_lossy().to_string(),
                bookmarks,
                file_name,
                size_bytes: meta.len(),
                created_ms: system_time_ms(created),
            })
        })
        .collect();
    files.sort_by_key(|f| std::cmp::Reverse(f.created_ms));
    files.truncate(MAX_LISTED_FILES);
    files
}

/// Lista o que já foi salvo na pasta de capturas e libera a pasta para o app exibir os arquivos.
#[tauri::command(async)]
pub fn list_media(app: tauri::AppHandle, dir: Option<String>) -> Result<Vec<MediaFileInfo>, String> {
    let resolved = resolve_media_dir(&app, dir.as_deref())?;
    // Só a pasta padrão é criada ao abrir o app. Uma pasta personalizada que ainda não existe fica como está:
    // quem digita o caminho letra por letra não pode deixar pastas parciais (D:\C, D:\Ca...) para trás.
    // A pasta é criada de verdade na primeira gravação (save_media_begin).
    if !resolved.is_dir() {
        if resolved != default_media_dir(&app)? {
            return Ok(Vec::new());
        }
        std::fs::create_dir_all(&resolved).map_err(|e| format!("Não foi possível criar a pasta: {e}"))?;
    }
    app.asset_protocol_scope()
        .allow_directory(&resolved, false)
        .map_err(|e| format!("Não foi possível liberar a pasta para exibição: {e}"))?;
    Ok(scan_media_dir(&resolved))
}

/// Renomeia um arquivo da pasta de capturas, sem sobrescrever outro. Devolve o nome final.
#[tauri::command(async)]
pub fn rename_media(
    app: tauri::AppHandle,
    dir: Option<String>,
    old_name: String,
    new_name: String,
) -> Result<String, String> {
    let resolved = resolve_media_dir(&app, dir.as_deref())?;
    rename_in_dir(&resolved, &old_name, &new_name)
}

fn rename_in_dir(dir: &Path, old_name: &str, new_name: &str) -> Result<String, String> {
    let old_name = sanitize_file_name(old_name);
    let new_name = sanitize_file_name(new_name);
    if !is_media_file_name(&old_name) || !is_media_file_name(&new_name) {
        return Err("Só é possível renomear fotos e vídeos.".to_string());
    }
    let from = dir.join(&old_name);
    let to = dir.join(&new_name);
    if !from.is_file() {
        return Err("O arquivo não está mais na pasta.".to_string());
    }
    if from == to {
        return Ok(new_name);
    }
    if to.exists() {
        return Err(format!("Já existe um arquivo chamado {new_name}."));
    }
    std::fs::rename(&from, &to).map_err(|e| format!("Não foi possível renomear: {e}"))?;
    // Os marcadores acompanham o vídeo; se não der para mover, o vídeo já foi renomeado e isso não o impede.
    let old_marks = bookmarks_path(&from);
    if old_marks.is_file() {
        let _ = std::fs::rename(&old_marks, bookmarks_path(&to));
    }
    Ok(new_name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    /// Os testes que mexem na lista global de arquivos abertos não podem rodar ao mesmo tempo.
    static WRITERS_TEST_LOCK: Mutex<()> = Mutex::new(());

    #[test]
    fn lista_so_fotos_e_videos_do_mais_novo_ao_mais_antigo() {
        let tmp = std::env::temp_dir().join(format!("capiview-list-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("sub")).unwrap();
        std::fs::write(tmp.join("a.png"), b"1").unwrap();
        std::fs::write(tmp.join("b.MKV"), b"22").unwrap();
        std::fs::write(tmp.join("nota.txt"), b"x").unwrap();
        std::fs::write(tmp.join("sub").join("c.png"), b"x").unwrap();
        let listed = scan_media_dir(&tmp);
        let mut names: Vec<&str> = listed.iter().map(|f| f.file_name.as_str()).collect();
        names.sort();
        assert_eq!(names, vec!["a.png", "b.MKV"]);
        assert!(listed.windows(2).all(|w| w[0].created_ms >= w[1].created_ms));
        assert_eq!(listed.iter().find(|f| f.file_name == "b.MKV").unwrap().size_bytes, 2);
        assert!(scan_media_dir(&tmp.join("nao-existe")).is_empty());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn renomeia_sem_sobrescrever_e_sem_sair_da_pasta() {
        let tmp = std::env::temp_dir().join(format!("capiview-rename-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        std::fs::write(tmp.join("a.png"), b"a").unwrap();
        std::fs::write(tmp.join("b.png"), b"b").unwrap();
        assert!(rename_in_dir(&tmp, "a.png", "b.png").unwrap_err().contains("Já existe"));
        assert_eq!(rename_in_dir(&tmp, "a.png", "../../fora.png").unwrap(), "fora.png");
        assert!(tmp.join("fora.png").is_file() && !tmp.join("a.png").exists());
        assert!(rename_in_dir(&tmp, "fora.png", "virou.exe").is_err());
        assert!(rename_in_dir(&tmp, "sumiu.png", "x.png").is_err());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn marcadores_ficam_ao_lado_do_video_e_acompanham_renomear_e_apagar() {
        let tmp = std::env::temp_dir().join(format!("capiview-marks-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        std::fs::write(tmp.join("jogo.mkv"), b"v").unwrap();
        std::fs::write(tmp.join("foto.png"), b"p").unwrap();

        write_bookmarks_in_dir(&tmp, "jogo.mkv", vec![12.34, 3.0, 3.04, -1.0, f64::NAN, 40.0]).unwrap();
        let listed = scan_media_dir(&tmp);
        let video = listed.iter().find(|f| f.file_name == "jogo.mkv").unwrap();
        assert_eq!(video.bookmarks, vec![3.0, 12.3, 40.0]);
        assert!(listed.iter().find(|f| f.file_name == "foto.png").unwrap().bookmarks.is_empty());
        // O arquivo de marcadores não aparece como mídia.
        assert_eq!(listed.len(), 2);

        assert!(write_bookmarks_in_dir(&tmp, "foto.png", vec![1.0]).is_err());
        assert!(write_bookmarks_in_dir(&tmp, "sumiu.mkv", vec![1.0]).is_err());

        rename_in_dir(&tmp, "jogo.mkv", "boss.mkv").unwrap();
        assert!(tmp.join("boss.mkv.marks.json").is_file() && !tmp.join("jogo.mkv.marks.json").exists());

        write_bookmarks_in_dir(&tmp, "boss.mkv", vec![]).unwrap();
        assert!(!tmp.join("boss.mkv.marks.json").exists());

        write_bookmarks_in_dir(&tmp, "boss.mkv", vec![5.0]).unwrap();
        let report = delete_in_dir(&tmp, &["boss.mkv".to_string()]);
        assert_eq!(report.deleted, vec!["boss.mkv".to_string()]);
        assert!(!tmp.join("boss.mkv").exists() && !tmp.join("boss.mkv.marks.json").exists());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn le_so_fotos_da_pasta_e_com_limite() {
        let tmp = std::env::temp_dir().join(format!("capiview-read-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        std::fs::write(tmp.join("a.PNG"), b"abc").unwrap();
        std::fs::write(tmp.join("v.mkv"), b"v").unwrap();
        assert_eq!(read_image_in_dir(&tmp, "a.PNG").unwrap(), b"abc".to_vec());
        assert_eq!(read_image_in_dir(&tmp, "../../a.PNG").unwrap(), b"abc".to_vec());
        assert!(read_image_in_dir(&tmp, "v.mkv").is_err());
        assert!(read_image_in_dir(&tmp, "sumiu.png").is_err());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn apagar_so_mexe_em_midia_da_pasta() {
        let tmp = std::env::temp_dir().join(format!("capiview-delete-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("sub")).unwrap();
        std::fs::write(tmp.join("a.png"), b"a").unwrap();
        std::fs::write(tmp.join("nota.txt"), b"n").unwrap();
        std::fs::write(tmp.join("fora.png"), b"f").unwrap();
        let names = vec![
            "a.png".to_string(),
            "nota.txt".to_string(),
            "sumiu.png".to_string(),
            "sub/../fora.png".to_string(),
        ];
        let report = delete_in_dir(&tmp.join("sub"), &names);
        // Nada da pasta de cima pode ser apagado pela subpasta: o nome é reduzido ao último trecho.
        assert!(tmp.join("fora.png").is_file() && tmp.join("a.png").is_file());
        assert_eq!(report.failed.len(), 1);
        assert_eq!(report.failed[0].file_name, "nota.txt");

        let report = delete_in_dir(&tmp, &names);
        assert!(!tmp.join("a.png").exists() && !tmp.join("fora.png").exists());
        assert!(tmp.join("nota.txt").is_file());
        assert!(report.deleted.contains(&"a.png".to_string()));
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn espaco_livre_usa_o_disco_do_prefixo_mais_longo() {
        let mounts = vec![
            (PathBuf::from("/"), 10),
            (PathBuf::from("/mnt/jogos"), 99),
        ];
        assert_eq!(pick_free_space(Path::new("/mnt/jogos/capturas"), &mounts), Some(99));
        assert_eq!(pick_free_space(Path::new("/home/user/Videos"), &mounts), Some(10));
        assert_eq!(pick_free_space(Path::new("relativo"), &[]), None);
    }

    #[cfg(windows)]
    #[test]
    fn free_space_ignores_case_on_windows() {
        let mounts = vec![(PathBuf::from(r"C:\"), 5), (PathBuf::from(r"D:\Jogos"), 7)];
        assert_eq!(pick_free_space(Path::new(r"c:\users\x"), &mounts), Some(5));
        assert_eq!(pick_free_space(Path::new(r"d:\jogos\capturas"), &mounts), Some(7));
    }

    #[test]
    fn caminho_do_windows_perde_o_prefixo_canonico() {
        assert_eq!(plain_path(PathBuf::from(r"\\?\C:\Users\a")), PathBuf::from(r"C:\Users\a"));
        assert_eq!(plain_path(PathBuf::from("/tmp/x")), PathBuf::from("/tmp/x"));
    }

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
    fn sanitize_evita_nomes_reservados_do_windows() {
        assert_eq!(sanitize_file_name("CON"), "_CON");
        assert_eq!(sanitize_file_name("nul.png"), "_nul.png");
        assert_eq!(sanitize_file_name("Com1.mp4"), "_Com1.mp4");
        assert_eq!(sanitize_file_name("LPT9"), "_LPT9");
        assert_eq!(sanitize_file_name("aux.tar.gz"), "_aux.tar.gz");
        // parecidos que NÃO são reservados ficam como estão
        assert_eq!(sanitize_file_name("COM0.png"), "COM0.png");
        assert_eq!(sanitize_file_name("COM10.png"), "COM10.png");
        assert_eq!(sanitize_file_name("console.png"), "console.png");
        assert_eq!(sanitize_file_name("CapiView_Screenshot.png"), "CapiView_Screenshot.png");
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
    fn fecha_arquivos_orfaos_mantendo_o_que_foi_gravado() {
        let _guard = WRITERS_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let tmp = std::env::temp_dir().join(format!("capiview-orphan-test-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let path = tmp.join("o.bin");
        let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(&path).unwrap();
        file.write_all(b"parcial").unwrap();
        writers()
            .lock()
            .unwrap()
            .insert(9_000_050, Arc::new(Mutex::new(OpenWriter { file, path: path.clone() })));
        assert!(close_orphan_media() >= 1);
        assert!(writers().lock().unwrap().get(&9_000_050).is_none());
        assert_eq!(std::fs::read(&path).unwrap(), b"parcial");
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn descarta_apagando_o_arquivo_mesmo_com_outra_referencia_passageira() {
        let _guard = WRITERS_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let tmp = std::env::temp_dir().join(format!("capiview-discard-test-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let path = tmp.join("d.bin");
        let file = std::fs::OpenOptions::new().write(true).create_new(true).open(&path).unwrap();
        let shared: SharedWriter = Arc::new(Mutex::new(OpenWriter { file, path: path.clone() }));
        writers().lock().unwrap().insert(9_000_060, shared.clone());
        // outra "gravação" segura a referência por um instante e depois solta
        let passing = shared.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(100));
            drop(passing);
        });
        drop(shared);
        save_media_finish(9_000_060, true).unwrap();
        assert!(!path.exists());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn grava_em_partes_e_descarta() {
        let _guard = WRITERS_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let tmp = std::env::temp_dir().join(format!("capiview-media-test-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let path = tmp.join("x.bin");
        let file = std::fs::OpenOptions::new().write(true).create_new(true).open(&path).unwrap();
        let token = 9_000_001;
        writers()
            .lock()
            .unwrap()
            .insert(token, Arc::new(Mutex::new(OpenWriter { file, path: path.clone() })));
        {
            let shared = writers().lock().unwrap().get(&token).cloned().unwrap();
            let mut w = shared.lock().unwrap();
            w.file.write_all(b"abc").unwrap();
            w.file.write_all(b"def").unwrap();
        }
        save_media_finish(token, false).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"abcdef");

        let path2 = tmp.join("y.bin");
        let file2 = std::fs::OpenOptions::new().write(true).create_new(true).open(&path2).unwrap();
        writers()
            .lock()
            .unwrap()
            .insert(9_000_002, Arc::new(Mutex::new(OpenWriter { file: file2, path: path2.clone() })));
        save_media_finish(9_000_002, true).unwrap();
        assert!(!path2.exists());
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
