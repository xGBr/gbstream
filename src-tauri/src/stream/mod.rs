//! Motor de transmissão nativo: recebe a cena composta pela interface e entrega ao FFmpeg,
//! que publica em um ou vários destinos RTMP/RTMPS (e opcionalmente grava uma cópia local).

mod args;
mod bridge;
mod config;
mod diagnostics;
mod encoder;
mod ffmpeg;
mod targets;

pub use config::{BroadcastConfig, StreamStatus};
pub use encoder::{detect_av1_encoders, HardwareEncoder};

/// Caminho do FFmpeg que o app usaria agora (componente baixado, embutido ou do sistema).
pub fn resolve_ffmpeg_binary() -> std::path::PathBuf {
    ffmpeg::resolve_binary()
}

pub async fn ffmpeg_version(bin: &std::path::Path) -> String {
    ffmpeg::version(bin).await
}
pub use targets::{verify_targets, TargetDiagnostic, VerifyTargetInput};

use anyhow::{bail, Result};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;
use tokio::net::TcpListener;
use tokio::sync::Notify;
use tokio::task::JoinHandle;
use tokio::time::timeout;

use args::VideoPipeline;
use bridge::{Bridge, Counters, SharedChild};
use config::PlatformTarget;
use diagnostics::DiagLog;

/// Tempo para o FFmpeg finalizar a transmissão e a gravação antes de ser forçado a sair.
const GRACEFUL_STOP: Duration = Duration::from_secs(4);

#[derive(Default)]
pub struct StreamManager {
    child: SharedChild,
    bridge_task: Option<JoinHandle<()>>,
    shutdown: Arc<Notify>,
    encoder: String,
    log: DiagLog,
    counters: Counters,
}

impl StreamManager {
    pub async fn diagnostics_log(&self) -> String {
        self.log.dump().await
    }

    pub async fn start(&mut self, config: BroadcastConfig) -> Result<StreamStatus> {
        self.ensure_idle().await?;

        let targets: Vec<&PlatformTarget> = config
            .targets
            .iter()
            .filter(|t| t.enabled && !t.stream_key.trim().is_empty())
            .collect();
        if targets.is_empty() {
            bail!("Ative pelo menos uma plataforma com chave de transmissão válida.");
        }
        let secrets: Vec<String> = targets
            .iter()
            .map(|t| t.stream_key.trim().to_string())
            .collect();
        let rtmp_urls: Vec<String> = targets
            .iter()
            .map(|t| targets::format_rtmp_target_url(&t.rtmp_url, &t.stream_key))
            .collect();

        self.log.clear().await;
        let ffmpeg_bin = ffmpeg::resolve_binary();
        self.log
            .push(format!("[init] FFmpeg binário: {}", ffmpeg_bin.display()))
            .await;
        self.log
            .push(format!(
                "[init] Versão: {}",
                ffmpeg::version(&ffmpeg_bin).await
            ))
            .await;

        let (pipeline, encoder_name) = if config.is_passthrough() {
            self.log
                .push("[init] Repasse direto: H.264/AAC codificados no WebView2, FFmpeg sem recodificar.")
                .await;
            (VideoPipeline::Passthrough, "webcodecs-gpu")
        } else {
            let profile = encoder::select(&ffmpeg_bin, &config.encoder, &self.log).await?;
            (VideoPipeline::Transcode(profile), profile.codec)
        };

        let destinations: Vec<String> = targets
            .iter()
            .zip(&rtmp_urls)
            .map(|(t, url)| format!("{} ({})", t.name, targets::sanitize_rtmp_url(url)))
            .collect();
        self.log
            .push(format!(
                "[init] Destinos ({}): {}",
                targets.len(),
                destinations.join(", ")
            ))
            .await;

        // Portas efêmeras apenas em loopback
        let ws_listener = TcpListener::bind("127.0.0.1:0").await?;
        let ingest_ws_url = format!("ws://127.0.0.1:{}", ws_listener.local_addr()?.port());
        let ingest_listener = TcpListener::bind("127.0.0.1:0").await?;
        let ingest_port = ingest_listener.local_addr()?.port();

        let ffmpeg_args = args::build(
            &config,
            &pipeline,
            &format!("tcp://127.0.0.1:{ingest_port}"),
            &rtmp_urls,
        );
        self.log
            .push(format!(
                "[init] Parâmetros: {}x{} @ {}fps | {}kbps | encoder={encoder_name}",
                config.width, config.height, config.fps, config.bitrate_kbps
            ))
            .await;
        self.log
            .push(format!(
                "[cmd] ffmpeg {}",
                targets::sanitize_for_log(&ffmpeg_args.join(" "), &secrets)
            ))
            .await;

        let (child, stderr_tail) =
            match ffmpeg::spawn(&ffmpeg_bin, &ffmpeg_args, &self.log, secrets) {
                Ok(spawned) => spawned,
                Err(err) => {
                    self.log.push(format!("[erro] {err}")).await;
                    return Err(err);
                }
            };
        *self.child.lock().await = Some(child);

        self.shutdown = Arc::new(Notify::new());
        self.counters = Counters::default();
        self.encoder = encoder_name.to_string();
        self.bridge_task = Some(tokio::spawn(bridge::run(Bridge {
            ws_listener,
            ingest_listener,
            ingest_port,
            child: Arc::clone(&self.child),
            stderr_tail,
            log: self.log.clone(),
            counters: self.counters.clone(),
            shutdown: Arc::clone(&self.shutdown),
        })));

        Ok(StreamStatus {
            active: true,
            active_targets: targets.len(),
            encoder: self.encoder.clone(),
            ingest_ws_url: Some(ingest_ws_url),
        })
    }

    /// Encerra a entrada de vídeo e dá ao FFmpeg a chance de finalizar as saídas.
    pub async fn stop(&mut self) -> Result<StreamStatus> {
        let megabytes = self.counters.bytes.load(Ordering::Relaxed) as f64 / (1024.0 * 1024.0);
        self.log
            .push(format!(
                "[stop] Transmissão encerrada pelo usuário (encaminhados {} blocos · {megabytes:.2} MB).",
                self.counters.chunks.load(Ordering::Relaxed)
            ))
            .await;

        self.shutdown.notify_one();
        if let Some(mut task) = self.bridge_task.take() {
            if timeout(GRACEFUL_STOP, &mut task).await.is_err() {
                task.abort();
            }
        }
        if let Some(mut child) = self.child.lock().await.take() {
            let _ = child.kill().await;
        }

        Ok(StreamStatus {
            active: false,
            active_targets: 0,
            encoder: self.encoder.clone(),
            ingest_ws_url: None,
        })
    }

    /// Garante que não há transmissão ativa e limpa restos de uma sessão encerrada.
    async fn ensure_idle(&mut self) -> Result<()> {
        let mut child = self.child.lock().await;
        if let Some(existing) = child.as_mut() {
            if matches!(existing.try_wait(), Ok(None)) {
                bail!("Já existe uma transmissão ativa em andamento.");
            }
            *child = None;
        }
        drop(child);
        if let Some(task) = self.bridge_task.take() {
            task.abort();
        }
        Ok(())
    }
}
