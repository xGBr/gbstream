#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod capture;
mod commands;
mod media;
mod metrics;
mod ocr;

use tauri::webview::{PermissionKind, PermissionResponse};

/// Impede que o WebView2 reduza timers e quadros quando o CapiView fica em segundo plano
/// atrás de um jogo em tela cheia durante a gravação.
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

/// O CapiView só carrega a própria interface local e precisa de microfone e câmera (entrada
/// da placa de captura). Aprova esses dois pedidos direto, sem depender do aviso do WebView2,
/// que com a janela ainda oculta ou com vários pedidos juntos quase nunca aparecia.
/// Qualquer outra permissão segue o comportamento padrão.
fn media_permission_response(kind: PermissionKind) -> PermissionResponse {
    match kind {
        PermissionKind::Microphone | PermissionKind::Camera => PermissionResponse::Allow,
        _ => PermissionResponse::Default,
    }
}

fn main() {
    #[cfg(target_os = "windows")]
    disable_webview_background_throttling();

    tauri::Builder::default()
        .on_permission_request(|_, kind| media_permission_response(kind))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            metrics::prime();
            commands::show_main_window_after(app.handle().clone(), 5);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_capture_devices,
            commands::open_output_folder,
            commands::open_release_page,
            metrics::get_system_metrics,
            media::get_media_dir,
            media::list_media,
            media::rename_media,
            media::delete_media,
            media::read_media_image,
            media::save_media_bookmarks,
            media::save_media_begin,
            media::save_media_chunk,
            media::save_media_finish,
            media::close_orphan_media,
            media::get_free_space,
            ocr::ocr_status,
            ocr::ocr_recognize,
            commands::get_app_version,
            commands::get_builtin_glossary,
            commands::show_main_window,
            commands::check_app_update,
            commands::install_app_update,
            commands::get_update_progress,
            commands::set_global_hotkeys,
            commands::set_always_on_top,
            commands::set_compact_window,
        ])
        .run(tauri::generate_context!())
        .expect("Falha ao iniciar o CapiView");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aprova_somente_microfone_e_camera() {
        assert!(matches!(
            media_permission_response(PermissionKind::Microphone),
            PermissionResponse::Allow
        ));
        assert!(matches!(
            media_permission_response(PermissionKind::Camera),
            PermissionResponse::Allow
        ));
        assert!(matches!(
            media_permission_response(PermissionKind::Geolocation),
            PermissionResponse::Default
        ));
    }
}
