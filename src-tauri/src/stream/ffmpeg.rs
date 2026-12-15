//! Localização e execução do processo FFmpeg.

use anyhow::{bail, Result};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;
use tokio::time::timeout;

use super::diagnostics::DiagLog;
use super::targets::sanitize_for_log;

pub const NOT_FOUND_MESSAGE: &str = "O FFmpeg não está instalado. Em Transmissão, clique em 'Instalar FFmpeg' (download único, cerca de 100 MB) para poder transmitir. Se preferir, instale você mesmo com 'winget install Gyan.FFmpeg'.";

const PROGRESS_LOG_INTERVAL: Duration = Duration::from_secs(5);
const STDERR_TAIL_LINES: usize = 24;

/// Últimas linhas do stderr, usadas para explicar falhas ao usuário.
pub type StderrTail = Arc<Mutex<Vec<String>>>;

/// Comando FFmpeg sem janela de console no Windows e encerrado junto com o app.
pub fn command(ffmpeg_bin: &Path) -> Command {
    let mut cmd = Command::new(ffmpeg_bin);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    cmd.stdin(Stdio::null()).kill_on_drop(true);
    cmd
}

pub async fn version(ffmpeg_bin: &Path) -> String {
    let mut cmd = command(ffmpeg_bin);
    cmd.arg("-version");
    match timeout(Duration::from_secs(2), cmd.output()).await {
        Ok(Ok(out)) => String::from_utf8_lossy(&out.stdout)
            .lines()
            .next()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .unwrap_or("desconhecida")
            .to_string(),
        Ok(Err(err)) => format!("erro ao consultar versão: {err}"),
        Err(_) => "desconhecida (timeout)".to_string(),
    }
}

/// Localiza automaticamente o binário do FFmpeg:
/// 1) Embutido ao lado do executável (`resources/ffmpeg.exe` ou `ffmpeg.exe`)
/// 2) Instalações comuns no Windows (WinGet, Chocolatey, Scoop, C:\ffmpeg)
/// 3) Fallback para `ffmpeg` no PATH do sistema
pub fn resolve_binary() -> PathBuf {
    let mut candidates: Vec<PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    let bin_name = "ffmpeg.exe";
    #[cfg(not(target_os = "windows"))]
    let bin_name = "ffmpeg";

    // O FFmpeg baixado pelo app vem primeiro: fica fora da pasta de instalação e sobrevive a atualizações.
    if let Some(component) = crate::ffmpeg_component::component_binary() {
        candidates.push(component);
    }

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("resources").join(bin_name));
            candidates.push(exe_dir.join(bin_name));
            candidates.push(exe_dir.join("bin").join(bin_name));
            #[cfg(target_os = "macos")]
            {
                candidates.push(exe_dir.join("../Resources/resources").join(bin_name));
                candidates.push(exe_dir.join("../Resources").join(bin_name));
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let local_base = PathBuf::from(&local_app_data);
            candidates.push(local_base.join("Microsoft\\WinGet\\Links\\ffmpeg.exe"));

            let winget_pkgs = local_base.join("Microsoft\\WinGet\\Packages");
            if let Ok(pkg_entries) = std::fs::read_dir(&winget_pkgs) {
                for pkg in pkg_entries.flatten() {
                    let pkg_name = pkg.file_name().to_string_lossy().to_ascii_lowercase();
                    if pkg_name.contains("ffmpeg") {
                        let p = pkg.path();
                        candidates.push(p.join("bin\\ffmpeg.exe"));
                        if let Ok(sub_entries) = std::fs::read_dir(&p) {
                            for sub in sub_entries.flatten() {
                                candidates.push(sub.path().join("bin\\ffmpeg.exe"));
                            }
                        }
                    }
                }
            }
        }
        if let Ok(user_profile) = std::env::var("USERPROFILE") {
            candidates.push(PathBuf::from(&user_profile).join("scoop\\shims\\ffmpeg.exe"));
        }
        candidates.push(PathBuf::from("C:\\ffmpeg\\bin\\ffmpeg.exe"));
        candidates.push(PathBuf::from("C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe"));
        candidates.push(PathBuf::from(
            "C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe",
        ));
    }

    #[cfg(not(target_os = "windows"))]
    {
        candidates.push(PathBuf::from("/opt/homebrew/bin/ffmpeg"));
        candidates.push(PathBuf::from("/usr/local/bin/ffmpeg"));
        candidates.push(PathBuf::from("/usr/bin/ffmpeg"));
    }

    for path in candidates {
        if path.is_file() {
            return path;
        }
    }

    PathBuf::from(bin_name)
}

/// Inicia o FFmpeg e passa a registrar progresso e erros no log de diagnóstico.
pub fn spawn(
    ffmpeg_bin: &Path,
    args: &[String],
    log: &DiagLog,
    secrets: Vec<String>,
) -> Result<(Child, StderrTail)> {
    let mut cmd = command(ffmpeg_bin);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped()).args(args);

    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => bail!(NOT_FOUND_MESSAGE),
        Err(err) => bail!("Não foi possível iniciar o processo FFmpeg: {err}"),
    };

    if let Some(stdout) = child.stdout.take() {
        tokio::spawn(log_progress(stdout, log.clone()));
    }

    let tail = StderrTail::default();
    if let Some(stderr) = child.stderr.take() {
        let tail = Arc::clone(&tail);
        let log = log.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let line = sanitize_for_log(line.trim(), &secrets);
                if line.is_empty() {
                    continue;
                }
                log.push(format!("[ffmpeg] {line}")).await;
                let mut tail = tail.lock().await;
                tail.push(line);
                if tail.len() > STDERR_TAIL_LINES {
                    tail.remove(0);
                }
            }
        });
    }

    Ok((child, tail))
}

/// Lê as métricas de `-progress pipe:1` e registra um resumo periódico.
async fn log_progress(stdout: tokio::process::ChildStdout, log: DiagLog) {
    let mut lines = BufReader::new(stdout).lines();
    let [mut frame, mut fps, mut dup, mut dropped] = ["0"; 4].map(String::from);
    let [mut bitrate, mut speed] = ["N/A"; 2].map(String::from);
    let mut last_logged: Option<Instant> = None;

    while let Ok(Some(line)) = lines.next_line().await {
        let Some((key, value)) = line.trim().split_once('=') else {
            continue;
        };
        let value = value.trim();
        match key {
            "frame" => frame = value.to_string(),
            "fps" => fps = value.to_string(),
            "bitrate" => bitrate = value.to_string(),
            "speed" => speed = value.to_string(),
            "dup_frames" => dup = value.to_string(),
            "drop_frames" => dropped = value.to_string(),
            "progress"
                if value == "end"
                    || last_logged.is_none_or(|t| t.elapsed() >= PROGRESS_LOG_INTERVAL) =>
            {
                last_logged = Some(Instant::now());
                log.push(format!(
                    "[stats] frame={frame} fps={fps} speed={speed} bitrate={bitrate} dup={dup} drop={dropped}"
                ))
                .await;
            }
            _ => {}
        }
    }
}
