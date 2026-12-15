#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod capture;
mod commands;
mod ffmpeg_component;
mod media;
mod metrics;
mod ocr;
mod stream;

/// Impede que o WebView2 reduza timers e quadros quando o CapiView fica em segundo plano
/// atrás de um jogo em tela cheia durante a transmissão.
#[cfg(target_os = "windows")]
fn disable_webview_background_throttling() {
    const FLAGS: &str = "--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-features=CalculateNativeWinOcclusion";
    const VARIABLE: &str = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
    let merged = match std::env::var(VARIABLE) {
        Ok(existing) if !existing.trim().is_empty() => format!("{existing} {FLAGS}"),
        _ => FLAGS.to_string(),
    };
    // Seguro: executado no início do main(), antes de criar threads ou o WebView2.
    std::env::set_var(VARIABLE, merged);
}

fn main() {
    #[cfg(target_os = "windows")]
    disable_webview_background_throttling();

    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|_app| {
            metrics::prime();
            Ok(())
        })
        .manage(commands::StudioState::default())
        .invoke_handler(tauri::generate_handler![
            commands::list_capture_devices,
            commands::start_multistream,
            commands::stop_multistream,
            commands::verify_stream_targets,
            commands::get_stream_diagnostics_log,
            commands::open_output_folder,
            commands::open_release_page,
            metrics::get_system_metrics,
            ffmpeg_component::ffmpeg_status,
            ffmpeg_component::install_ffmpeg,
            ffmpeg_component::ffmpeg_install_progress,
            ffmpeg_component::remove_ffmpeg_component,
            commands::detect_av1_encoders,
            media::get_media_dir,
            media::list_media,
            media::rename_media,
            media::save_media_begin,
            media::save_media_chunk,
            media::save_media_finish,
            ocr::ocr_status,
            ocr::ocr_recognize,
            commands::get_app_version,
            commands::check_app_update,
            commands::install_app_update,
        ])
        .run(tauri::generate_context!())
        .expect("Falha ao iniciar o CapiView");
}
