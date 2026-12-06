#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod capture;
mod chat;
mod overlays;
mod stream;

use std::sync::Arc;
use tokio::sync::Mutex;
use tauri::{AppHandle, State};

pub struct StudioState {
    pub stream_manager: Arc<Mutex<stream::StreamManager>>,
    pub overlay_store: Arc<Mutex<Vec<overlays::TextOverlay>>>,
}

#[tauri::command]
async fn list_capture_devices() -> Result<capture::CaptureInventory, String> {
    capture::enumerate_devices().map_err(|e| e.to_string())
}

#[tauri::command]
async fn start_multistream(
    state: State<'_, StudioState>,
    config: stream::BroadcastConfig,
) -> Result<stream::StreamStatus, String> {
    let overlays = state.overlay_store.lock().await.clone();
    let mut manager = state.stream_manager.lock().await;
    manager
        .start(config, overlays)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn stop_multistream(state: State<'_, StudioState>) -> Result<stream::StreamStatus, String> {
    let mut manager = state.stream_manager.lock().await;
    manager.stop().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn sync_overlays(
    state: State<'_, StudioState>,
    items: Vec<overlays::TextOverlay>,
) -> Result<(), String> {
    let mut store = state.overlay_store.lock().await;
    *store = items.clone();
    overlays::write_filter_script(&items).map_err(|e| e.to_string())
}

#[tauri::command]
async fn verify_stream_targets(
    targets: Vec<stream::VerifyTargetInput>,
) -> Result<Vec<stream::TargetDiagnostic>, String> {
    Ok(stream::verify_targets(targets).await)
}

#[tauri::command]
async fn get_stream_diagnostics_log(state: State<'_, StudioState>) -> Result<String, String> {
    let manager = state.stream_manager.lock().await;
    Ok(manager.get_diagnostics_log().await)
}

#[tauri::command]
async fn connect_twitch_chat(app: AppHandle, channel: String) -> Result<(), String> {
    tokio::spawn(async move {
        if let Err(err) = chat::listen_twitch_irc(app, channel).await {
            tracing::error!("Erro na conexão Twitch IRC: {:?}", err);
        }
    });
    Ok(())
}

fn main() {
    // Impede que o WebView2 (Windows) reduza timers/rAF para 1 fps quando o CapiView
    // fica em segundo plano atrás de um jogo em tela cheia durante a transmissão ao vivo.
    #[cfg(target_os = "windows")]
    {
        let extra_flags = "--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-features=CalculateNativeWinOcclusion";
        let merged = match std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
            Ok(existing) if !existing.trim().is_empty() => format!("{} {}", existing, extra_flags),
            _ => extra_flags.to_string(),
        };
        // Seguro: executado em thread única no início do main() antes de criar threads/WebView2.
        std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", merged);
    }

    tracing_subscriber::fmt::init();

    let state = StudioState {
        stream_manager: Arc::new(Mutex::new(stream::StreamManager::new())),
        overlay_store: Arc::new(Mutex::new(Vec::new())),
    };

    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            list_capture_devices,
            start_multistream,
            stop_multistream,
            sync_overlays,
            verify_stream_targets,
            get_stream_diagnostics_log,
            connect_twitch_chat
        ])
        .run(tauri::generate_context!())
        .expect("Falha ao iniciar o CapiView");
}
