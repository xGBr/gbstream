//! FFmpeg como componente opcional: o instalador não o leva dentro. O usuário baixa uma vez,
//! pelo próprio app, para uma pasta fora da instalação (assim as atualizações não a apagam).

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

#[cfg(windows)]
const BIN_NAME: &str = "ffmpeg.exe";
#[cfg(not(windows))]
const BIN_NAME: &str = "ffmpeg";

const APP_FOLDER: &str = "CapiView";

/// Pasta do componente: `%LOCALAPPDATA%\CapiView\ffmpeg` no Windows. Fica fora da pasta de
/// instalação, então reinstalar ou atualizar o app não mexe nela.
pub fn component_dir() -> Option<PathBuf> {
    let base = if cfg!(windows) {
        std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
    } else {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
    }?;
    Some(base.join(APP_FOLDER).join("ffmpeg"))
}

pub fn component_binary() -> Option<PathBuf> {
    component_dir().map(|dir| dir.join(BIN_NAME))
}

/// Builds baixados pelo app, em ordem. Cada um tem o arquivo de checksum publicado ao lado.
struct Source {
    name: &'static str,
    zip_url: &'static str,
    sha_url: &'static str,
}

const SOURCES: &[Source] = &[
    Source {
        name: "gyan.dev",
        zip_url: "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip",
        sha_url: "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip.sha256",
    },
    Source {
        name: "BtbN (GitHub)",
        zip_url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip",
        sha_url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/checksums.sha256",
    },
];

#[derive(Clone, Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstallProgress {
    /// "idle" | "downloading" | "verifying" | "extracting" | "done" | "error"
    pub phase: String,
    pub downloaded: u64,
    pub total: u64,
    pub message: String,
}

fn progress_cell() -> &'static Mutex<InstallProgress> {
    static CELL: OnceLock<Mutex<InstallProgress>> = OnceLock::new();
    CELL.get_or_init(|| {
        Mutex::new(InstallProgress {
            phase: "idle".into(),
            ..Default::default()
        })
    })
}

fn set_progress(phase: &str, downloaded: u64, total: u64, message: impl Into<String>) {
    if let Ok(mut cell) = progress_cell().lock() {
        *cell = InstallProgress {
            phase: phase.to_string(),
            downloaded,
            total,
            message: message.into(),
        };
    }
}

fn is_running() -> bool {
    progress_cell()
        .lock()
        .map(|p| matches!(p.phase.as_str(), "downloading" | "verifying" | "extracting"))
        .unwrap_or(false)
}

/// Lê o SHA-256 esperado de um arquivo de checksum: ou só o hash, ou linhas `hash  nome`.
pub fn parse_expected_sha256(text: &str, file_name: &str) -> Option<String> {
    let is_hash = |s: &str| s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit());
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let Some(first) = parts.next() else { continue };
        if !is_hash(first) {
            continue;
        }
        match parts.next() {
            None => return Some(first.to_ascii_lowercase()),
            Some(name) if name.trim_start_matches('*').ends_with(file_name) => {
                return Some(first.to_ascii_lowercase())
            }
            Some(_) => {}
        }
    }
    None
}

type Reporter<'a> = &'a (dyn Fn(&str, u64, u64, &str) + Send + Sync);
type Verifier<'a> = &'a (dyn Fn(&Path) -> Result<String, String> + Send + Sync);

/// Baixa o zip, confere o checksum, extrai só o `ffmpeg` e o coloca no lugar. Nada fica pela metade:
/// em qualquer erro os arquivos temporários são apagados e o FFmpeg anterior (se houver) continua.
async fn install_from(
    client: &reqwest::Client,
    zip_url: &str,
    expected_sha: &str,
    dir: &Path,
    entry_suffix: &str,
    report: Reporter<'_>,
    verify: Verifier<'_>,
) -> Result<String, String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("Não foi possível criar a pasta: {e}"))?;
    let part = dir.join("download.zip.part");
    let new_bin = dir.join(format!("{BIN_NAME}.new"));
    let cleanup = || {
        let _ = std::fs::remove_file(&part);
        let _ = std::fs::remove_file(&new_bin);
    };

    let result = async {
        let mut response = client
            .get(zip_url)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|e| format!("Falha no download: {e}"))?;
        let total = response.content_length().unwrap_or(0);
        let mut file = std::fs::File::create(&part)
            .map_err(|e| format!("Não foi possível gravar o download: {e}"))?;
        let mut hasher = Sha256::new();
        let mut downloaded = 0u64;
        report("downloading", 0, total, "Baixando o FFmpeg…");
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|e| format!("Download interrompido: {e}"))?
        {
            hasher.update(&chunk);
            file.write_all(&chunk)
                .map_err(|e| format!("Erro ao gravar o download: {e}"))?;
            downloaded += chunk.len() as u64;
            report("downloading", downloaded, total, "Baixando o FFmpeg…");
        }
        file.flush().map_err(|e| format!("Erro ao gravar o download: {e}"))?;
        drop(file);

        report("verifying", downloaded, total, "Conferindo a integridade do arquivo…");
        let actual = format!("{:x}", hasher.finalize());
        if !actual.eq_ignore_ascii_case(expected_sha) {
            return Err("O arquivo baixado não confere com o checksum publicado (download corrompido ou alterado).".to_string());
        }

        report("extracting", downloaded, total, "Extraindo o FFmpeg…");
        extract_entry(&part, entry_suffix, &new_bin)?;
        let version = verify(&new_bin)?;

        let final_bin = dir.join(BIN_NAME);
        if final_bin.exists() {
            std::fs::remove_file(&final_bin).map_err(|e| {
                format!("Não foi possível substituir o FFmpeg atual (ele pode estar em uso por uma live ou gravação): {e}")
            })?;
        }
        std::fs::rename(&new_bin, &final_bin)
            .map_err(|e| format!("Não foi possível concluir a instalação: {e}"))?;
        Ok(version)
    }
    .await;
    cleanup();
    result
}

fn extract_entry(zip_path: &Path, entry_suffix: &str, dest: &Path) -> Result<(), String> {
    let file = std::fs::File::open(zip_path).map_err(|e| format!("Não foi possível abrir o download: {e}"))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("Arquivo zip inválido: {e}"))?;
    let wanted = entry_suffix.to_ascii_lowercase();
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|e| format!("Zip inválido: {e}"))?;
        let name = entry.name().replace('\\', "/").to_ascii_lowercase();
        if entry.is_file() && (name == wanted.trim_start_matches('/') || name.ends_with(&wanted)) {
            let mut out = std::fs::File::create(dest).map_err(|e| format!("Não foi possível extrair: {e}"))?;
            std::io::copy(&mut entry, &mut out).map_err(|e| format!("Erro ao extrair: {e}"))?;
            out.flush().map_err(|e| format!("Erro ao extrair: {e}"))?;
            return Ok(());
        }
    }
    Err(format!("O pacote baixado não contém {entry_suffix}."))
}

/// Executa `ffmpeg -version` no arquivo recém-extraído; só então ele é aceito.
fn verify_binary(path: &Path) -> Result<String, String> {
    let mut cmd = std::process::Command::new(path);
    cmd.arg("-version");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("O FFmpeg baixado não executa neste computador: {e}"))?;
    let text = String::from_utf8_lossy(&output.stdout);
    let first = text.lines().next().unwrap_or("").trim().to_string();
    if output.status.success() && first.to_ascii_lowercase().starts_with("ffmpeg version") {
        Ok(first)
    } else {
        Err("O FFmpeg baixado não respondeu como esperado.".to_string())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegStatus {
    pub found: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    /// "componente" (baixado pelo app) | "embutido" | "sistema" | "nenhum"
    pub source: String,
    /// O app sabe baixar o FFmpeg neste sistema (hoje, Windows).
    pub can_install: bool,
    pub install_dir: Option<String>,
}

fn classify_source(path: &Path, component: Option<&Path>) -> &'static str {
    if component.is_some_and(|c| c == path) {
        "componente"
    } else if path
        .parent()
        .and_then(Path::file_name)
        .is_some_and(|n| n.eq_ignore_ascii_case("resources"))
    {
        "embutido"
    } else {
        "sistema"
    }
}

#[tauri::command]
pub async fn ffmpeg_status() -> FfmpegStatus {
    let bin = crate::stream::resolve_ffmpeg_binary();
    let version = crate::stream::ffmpeg_version(&bin).await;
    let found = version.to_ascii_lowercase().starts_with("ffmpeg version");
    let component = component_binary();
    FfmpegStatus {
        found,
        path: found.then(|| bin.to_string_lossy().to_string()),
        version: found.then_some(version),
        source: if found {
            classify_source(&bin, component.as_deref()).to_string()
        } else {
            "nenhum".to_string()
        },
        can_install: cfg!(windows),
        install_dir: component_dir().map(|d| d.to_string_lossy().to_string()),
    }
}

#[tauri::command]
pub fn ffmpeg_install_progress() -> InstallProgress {
    progress_cell().lock().map(|p| p.clone()).unwrap_or_default()
}

/// Começa o download em segundo plano; a interface acompanha por `ffmpeg_install_progress`.
#[tauri::command]
pub fn install_ffmpeg() -> Result<(), String> {
    if !cfg!(windows) {
        return Err("No Linux, instale o FFmpeg pelo gerenciador de pacotes (por exemplo: sudo apt install ffmpeg).".to_string());
    }
    if is_running() {
        return Err("O download do FFmpeg já está em andamento.".to_string());
    }
    let dir = component_dir().ok_or("Não foi possível localizar a pasta de dados do usuário.")?;
    set_progress("downloading", 0, 0, "Preparando o download…");
    tauri::async_runtime::spawn(async move {
        let client = match reqwest::Client::builder()
            .user_agent(concat!("CapiView/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(std::time::Duration::from_secs(15))
            .build()
        {
            Ok(client) => client,
            Err(e) => {
                set_progress("error", 0, 0, format!("Não foi possível iniciar o download: {e}"));
                return;
            }
        };
        let report = |phase: &str, done: u64, total: u64, msg: &str| set_progress(phase, done, total, msg);
        let mut errors: Vec<String> = Vec::new();
        for source in SOURCES {
            let file_name = source.zip_url.rsplit('/').next().unwrap_or_default();
            let expected = match client
                .get(source.sha_url)
                .send()
                .await
                .and_then(|r| r.error_for_status())
            {
                Ok(resp) => match resp.text().await {
                    Ok(text) => parse_expected_sha256(&text, file_name),
                    Err(_) => None,
                },
                Err(_) => None,
            };
            let Some(expected) = expected else {
                errors.push(format!("{}: checksum indisponível", source.name));
                continue;
            };
            match install_from(
                &client,
                source.zip_url,
                &expected,
                &dir,
                "/bin/ffmpeg.exe",
                &report,
                &verify_binary,
            )
            .await
            {
                Ok(version) => {
                    set_progress("done", 0, 0, format!("Instalado: {version}"));
                    return;
                }
                Err(e) => errors.push(format!("{}: {e}", source.name)),
            }
        }
        set_progress(
            "error",
            0,
            0,
            format!("Não foi possível instalar o FFmpeg. {}", errors.join(" | ")),
        );
    });
    Ok(())
}

/// Apaga o FFmpeg baixado pelo app (não mexe no embutido nem no do sistema).
#[tauri::command]
pub fn remove_ffmpeg_component() -> Result<(), String> {
    if is_running() {
        return Err("Aguarde o download terminar.".to_string());
    }
    let Some(dir) = component_dir() else {
        return Ok(());
    };
    if !dir.exists() {
        return Ok(());
    }
    std::fs::remove_dir_all(&dir)
        .map_err(|e| format!("Não foi possível remover (o FFmpeg pode estar em uso por uma live ou gravação): {e}"))?;
    set_progress("idle", 0, 0, "");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    fn make_zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut buf = Vec::new();
        {
            let mut writer = zip::ZipWriter::new(std::io::Cursor::new(&mut buf));
            let options = zip::write::SimpleFileOptions::default();
            for (name, data) in entries {
                writer.start_file(*name, options).unwrap();
                writer.write_all(data).unwrap();
            }
            writer.finish().unwrap();
        }
        buf
    }

    /// Servidor HTTP mínimo que responde uma vez a cada conexão com `body`.
    async fn serve(body: Vec<u8>) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            while let Ok((mut socket, _)) = listener.accept().await {
                let body = body.clone();
                tokio::spawn(async move {
                    let mut buf = [0u8; 2048];
                    let _ = socket.read(&mut buf).await;
                    let head = format!(
                        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                        body.len()
                    );
                    let _ = socket.write_all(head.as_bytes()).await;
                    let _ = socket.write_all(&body).await;
                    let _ = socket.shutdown().await;
                });
            }
        });
        format!("http://{addr}/pacote.zip")
    }

    fn sha_hex(data: &[u8]) -> String {
        format!("{:x}", Sha256::digest(data))
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("capiview-ffmpeg-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn ok_verify(_: &Path) -> Result<String, String> {
        Ok("ffmpeg version teste".to_string())
    }

    #[test]
    fn le_checksum_nos_dois_formatos() {
        let h = "a".repeat(64);
        assert_eq!(parse_expected_sha256(&h, "x.zip"), Some(h.clone()));
        assert_eq!(parse_expected_sha256(&format!("{h}\n"), "x.zip"), Some(h.clone()));
        let list = format!("{} *outro.zip\n{}  ffmpeg-master-latest-win64-gpl.zip\n", "b".repeat(64), h.to_uppercase());
        assert_eq!(
            parse_expected_sha256(&list, "ffmpeg-master-latest-win64-gpl.zip"),
            Some(h.clone())
        );
        assert_eq!(parse_expected_sha256(&list, "inexistente.zip"), None);
        assert_eq!(parse_expected_sha256("não é um hash", "x.zip"), None);
    }

    #[test]
    fn classifica_a_origem_do_ffmpeg() {
        let comp = PathBuf::from("/d/CapiView/ffmpeg/ffmpeg.exe");
        assert_eq!(classify_source(&comp, Some(&comp)), "componente");
        assert_eq!(classify_source(Path::new("/app/resources/ffmpeg.exe"), Some(&comp)), "embutido");
        assert_eq!(classify_source(Path::new("/usr/bin/ffmpeg"), Some(&comp)), "sistema");
    }

    #[tokio::test]
    async fn instala_confere_checksum_e_extrai() {
        let zip = make_zip(&[
            ("ffmpeg-7.1-essentials_build/bin/ffplay.exe", b"outro"),
            ("ffmpeg-7.1-essentials_build/bin/ffmpeg.exe", b"BINARIO"),
        ]);
        let url = serve(zip.clone()).await;
        let dir = temp_dir("ok");
        let calls = std::sync::Mutex::new(Vec::<String>::new());
        let report = |phase: &str, _: u64, _: u64, _: &str| {
            let mut calls = calls.lock().unwrap();
            if calls.last().map(String::as_str) != Some(phase) {
                calls.push(phase.to_string());
            }
        };
        let client = reqwest::Client::new();
        let version = install_from(&client, &url, &sha_hex(&zip), &dir, "/bin/ffmpeg.exe", &report, &ok_verify)
            .await
            .unwrap();
        assert_eq!(version, "ffmpeg version teste");
        assert_eq!(std::fs::read(dir.join(BIN_NAME)).unwrap(), b"BINARIO");
        assert!(!dir.join("download.zip.part").exists());
        assert!(!dir.join(format!("{BIN_NAME}.new")).exists());
        assert_eq!(*calls.lock().unwrap(), vec!["downloading", "verifying", "extracting"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn checksum_errado_nao_instala_e_mantem_o_anterior() {
        let zip = make_zip(&[("x/bin/ffmpeg.exe", b"NOVO")]);
        let url = serve(zip).await;
        let dir = temp_dir("sha");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(BIN_NAME), b"ANTIGO").unwrap();
        let report = |_: &str, _: u64, _: u64, _: &str| {};
        let err = install_from(&reqwest::Client::new(), &url, &"0".repeat(64), &dir, "/bin/ffmpeg.exe", &report, &ok_verify)
            .await
            .unwrap_err();
        assert!(err.contains("checksum"), "{err}");
        assert_eq!(std::fs::read(dir.join(BIN_NAME)).unwrap(), b"ANTIGO");
        assert!(!dir.join("download.zip.part").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn zip_sem_ffmpeg_e_binario_que_nao_executa_sao_rejeitados() {
        let report = |_: &str, _: u64, _: u64, _: &str| {};
        let zip = make_zip(&[("x/LICENSE.txt", b"texto")]);
        let url = serve(zip.clone()).await;
        let dir = temp_dir("semexe");
        let err = install_from(&reqwest::Client::new(), &url, &sha_hex(&zip), &dir, "/bin/ffmpeg.exe", &report, &ok_verify)
            .await
            .unwrap_err();
        assert!(err.contains("não contém"), "{err}");

        let zip = make_zip(&[("x/bin/ffmpeg.exe", b"quebrado")]);
        let url = serve(zip.clone()).await;
        let bad_verify = |_: &Path| Err("não executa".to_string());
        let err = install_from(&reqwest::Client::new(), &url, &sha_hex(&zip), &dir, "/bin/ffmpeg.exe", &report, &bad_verify)
            .await
            .unwrap_err();
        assert_eq!(err, "não executa");
        assert!(!dir.join(BIN_NAME).exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
