//! Ponte local WebView (WebSocket) → FFmpeg (TCP). Usar TCP em vez de stdin evita falhas de
//! pipe em aplicativos GUI no Windows.

use futures_util::{SinkExt, StreamExt};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::AsyncWriteExt;
use tokio::net::{TcpListener, TcpStream};
use tokio::process::Child;
use tokio::sync::{Mutex, Notify};
use tokio::time::timeout;
use tokio_tungstenite::{accept_async, tungstenite::Message};

use super::diagnostics::DiagLog;
use super::ffmpeg::StderrTail;

pub type SharedChild = Arc<Mutex<Option<Child>>>;

#[derive(Clone, Default)]
pub struct Counters {
    pub chunks: Arc<AtomicU64>,
    pub bytes: Arc<AtomicU64>,
}

pub struct Bridge {
    pub ws_listener: TcpListener,
    pub ingest_listener: TcpListener,
    pub ingest_port: u16,
    pub child: SharedChild,
    pub stderr_tail: StderrTail,
    pub log: DiagLog,
    pub counters: Counters,
    pub shutdown: Arc<Notify>,
}

/// Encaminha os blocos da interface ao FFmpeg até a parada ou a falha de um dos lados.
pub async fn run(bridge: Bridge) {
    let Bridge {
        ws_listener,
        ingest_listener,
        ingest_port,
        child,
        stderr_tail,
        log,
        counters,
        shutdown,
    } = bridge;
    let stop_flag = AtomicBool::new(false);

    let ws_accepted = match timeout(Duration::from_secs(15), ws_listener.accept()).await {
        Ok(Ok((tcp_stream, _addr))) => tcp_stream,
        _ => {
            log.push("[ws] Timeout aguardando conexão do WebView2.".to_string())
                .await;
            let mut guard = child.lock().await;
            if let Some(mut c) = guard.take() {
                let _ = c.kill().await;
            }
            return;
        }
    };

    let ws_stream = match accept_async(ws_accepted).await {
        Ok(ws) => ws,
        Err(err) => {
            log.push(format!("[ws] Falha no handshake WebSocket: {}", err))
                .await;
            let mut guard = child.lock().await;
            if let Some(mut c) = guard.take() {
                let _ = c.kill().await;
            }
            return;
        }
    };

    log.push("[ws] WebView2 conectado ao canal local.".to_string())
        .await;
    let (mut ws_tx, mut ws_rx) = ws_stream.split();

    // Aguarda o FFmpeg conectar na porta TCP local, verificando rapidamente se o processo já encerrou
    let accept_deadline = Instant::now() + Duration::from_secs(8);
    let mut accepted_ffmpeg: Option<TcpStream> = None;
    let mut early_exit_status = None;

    while Instant::now() < accept_deadline {
        if let Ok(Ok((stream, _addr))) =
            timeout(Duration::from_millis(150), ingest_listener.accept()).await
        {
            accepted_ffmpeg = Some(stream);
            break;
        }
        let mut guard = child.lock().await;
        if let Some(c) = guard.as_mut() {
            if let Ok(Some(status)) = c.try_wait() {
                early_exit_status = Some(status);
                *guard = None;
                break;
            }
        } else {
            break;
        }
    }

    let Some(mut ffmpeg_tcp) = accepted_ffmpeg else {
        let exit_status = if early_exit_status.is_some() {
            early_exit_status
        } else {
            let mut guard = child.lock().await;
            if let Some(mut c) = guard.take() {
                match timeout(Duration::from_secs(1), c.wait()).await {
                    Ok(Ok(status)) => Some(status),
                    _ => {
                        let _ = c.kill().await;
                        None
                    }
                }
            } else {
                None
            }
        };
        tokio::time::sleep(Duration::from_millis(150)).await;
        let detail = {
            let guard = stderr_tail.lock().await;
            let start = guard.len().saturating_sub(5);
            guard[start..].join(" | ")
        };
        let code_str = exit_status
            .map(|s| s.to_string())
            .unwrap_or_else(|| "sem conexão TCP local".to_string());
        let msg = if detail.is_empty() {
            format!(
                "FFmpeg encerrou antes de abrir o canal de vídeo ({}).",
                code_str
            )
        } else {
            format!("FFmpeg encerrou ({}): {}", code_str, detail)
        };
        log.push(format!("[erro] {}", msg)).await;
        let _ = ws_tx
            .send(Message::Text(
                serde_json::json!({ "type": "error", "message": msg })
                    .to_string()
                    .into(),
            ))
            .await;
        let _ = ws_tx.close().await;
        return;
    };
    let _ = ffmpeg_tcp.set_nodelay(true);
    log.push(format!(
        "[tcp] FFmpeg conectado na porta local {}",
        ingest_port
    ))
    .await;

    let _ = ws_tx
        .send(Message::Text(
            serde_json::json!({ "type": "ready" }).to_string().into(),
        ))
        .await;

    let mut write_failed = false;
    let mut total_chunks: u64 = 0;
    let mut total_bytes: u64 = 0;
    loop {
        let next = tokio::select! {
            _ = shutdown.notified() => {
                stop_flag.store(true, Ordering::Relaxed);
                break;
            }
            next = ws_rx.next() => next,
        };
        let Some(msg_result) = next else {
            break;
        };
        if stop_flag.load(Ordering::Relaxed) {
            break;
        }
        match msg_result {
            Ok(Message::Binary(data)) => {
                if !data.is_empty() {
                    let written = tokio::select! {
                        result = ffmpeg_tcp.write_all(data.as_ref()) => result.is_ok(),
                        _ = shutdown.notified() => {
                            stop_flag.store(true, Ordering::Relaxed);
                            break;
                        }
                    };
                    if !written {
                        write_failed = true;
                        break;
                    }
                    total_chunks += 1;
                    total_bytes += data.len() as u64;
                    counters.chunks.store(total_chunks, Ordering::Relaxed);
                    counters.bytes.store(total_bytes, Ordering::Relaxed);
                    if total_chunks == 1 {
                        log.push(format!(
                            "[stream] Primeiro bloco encaminhado ao FFmpeg ({} bytes).",
                            data.len()
                        ))
                        .await;
                    }
                }
            }
            Ok(Message::Text(text)) => {
                if text.contains("\"stop\"") {
                    stop_flag.store(true, Ordering::Relaxed);
                    break;
                }
            }
            Ok(Message::Close(_)) => {
                break;
            }
            Ok(_) => {}
            Err(_) => {
                break;
            }
        }
    }

    log.push(format!(
        "[stream] Encerrando envio TCP (blocos={}, bytes={}, erro_escrita={}).",
        total_chunks, total_bytes, write_failed
    ))
    .await;
    let _ = ffmpeg_tcp.shutdown().await;
    drop(ffmpeg_tcp);

    let intentional_stop = stop_flag.load(Ordering::Relaxed);
    let exit_status = {
        let mut guard = child.lock().await;
        if let Some(mut c) = guard.take() {
            if intentional_stop {
                let _ = timeout(Duration::from_secs(2), c.wait()).await;
                let _ = c.kill().await;
                None
            } else {
                match timeout(Duration::from_secs(3), c.wait()).await {
                    Ok(Ok(status)) => Some(status),
                    _ => {
                        let _ = c.kill().await;
                        None
                    }
                }
            }
        } else {
            None
        }
    };

    if !intentional_stop {
        tokio::time::sleep(Duration::from_millis(150)).await;
        let detail = {
            let guard = stderr_tail.lock().await;
            let start = guard.len().saturating_sub(5);
            guard[start..].join(" | ")
        };
        if write_failed || exit_status.map(|s| !s.success()).unwrap_or(false) {
            let code_str = exit_status
                .map(|s| s.to_string())
                .unwrap_or_else(|| "encerrado inesperadamente".to_string());
            let msg = if detail.is_empty() {
                format!(
                    "FFmpeg encerrou durante a transmissão ({}). Verifique a chave de transmissão (Stream Key) e a conexão com o servidor RTMP.",
                    code_str
                )
            } else {
                format!("FFmpeg encerrou ({}): {}", code_str, detail)
            };
            log.push(format!("[erro] {}", msg)).await;
            let _ = ws_tx
                .send(Message::Text(
                    serde_json::json!({ "type": "error", "message": msg })
                        .to_string()
                        .into(),
                ))
                .await;
        } else {
            log.push("[stream] FFmpeg finalizado normalmente.".to_string())
                .await;
            let _ = ws_tx
                .send(Message::Text(
                    serde_json::json!({ "type": "ended" }).to_string().into(),
                ))
                .await;
        }
    }

    let _ = ws_tx.close().await;
}
