mod api;
mod chat;
mod documents;
mod knowledge;
mod model;
mod production;
mod sidebar;

use std::{io, net::Ipv4Addr, path::PathBuf, sync::Arc};
use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder};
use uuid::Uuid;

pub fn run() {
    crate::diagnostics::logging::install();
    crate::diagnostics::observability::install_panic_hook();
    super::install_async_runtime();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            let root = match std::env::var_os("STEEL_DESKTOP_DATA_DIR") {
                Some(path) => PathBuf::from(path),
                None => app.path().app_data_dir()?,
            };
            if !root.is_absolute() {
                return Err(io::Error::other("STEEL_DESKTOP_DATA_DIR must be absolute").into());
            }
            std::fs::create_dir_all(&root)?;
            let chat = Arc::new(chat::ChatState::open(&root.join("steel-agent.sqlite3"))?);
            let listener = bind_local(&chat)?;
            listener.set_nonblocking(true)?;
            let authority = listener.local_addr()?.to_string();
            let origin = format!("http://{authority}");
            let token = Uuid::new_v4().simple().to_string();
            let web = api::router(app.handle().clone(), chat, authority, token.clone());
            tauri::async_runtime::spawn(async move {
                match tokio::net::TcpListener::from_std(listener) {
                    Ok(listener) => {
                        if let Err(error) = axum::serve(listener, web).await {
                            log::error!("desktop HTTP server stopped: {error}");
                        }
                    }
                    Err(error) => log::error!("desktop listener failed: {error}"),
                }
            });
            let start_url: tauri::Url = origin.parse()?;
            let allowed_origin = start_url.origin();
            let script = format!(
                "if (window === window.top && window.location.origin === {}) {{ Object.defineProperty(window, '__STEEL_DESKTOP_TOKEN__', {{ value: {} }}); }}",
                serde_json::to_string(&origin)?,
                serde_json::to_string(&token)?
            );
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(start_url))
                .title("钢铁智能体")
                .inner_size(1280.0, 820.0)
                .min_inner_size(800.0, 600.0)
                .data_directory(root.join("webview"))
                .initialization_script(script)
                .on_navigation(move |url| url.origin() == allowed_origin)
                .on_new_window(|_, _| NewWindowResponse::Deny)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to start Steel Agent desktop");
}

fn bind_local(chat: &chat::ChatState) -> Result<std::net::TcpListener, api::ApiError> {
    use crate::storage::repositories::settings;
    let conn = &mut chat.lock()?.conn;
    const SETTING: &str = "steel_desktop.loopback_port";
    let saved = settings::get(conn, chat::WORKSPACE, SETTING)
        .map_err(api::ApiError::storage)?
        .and_then(|value| value.parse::<u16>().ok())
        .filter(|port| *port >= 1024);
    let listener = saved
        .and_then(|port| std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, port)).ok())
        .map(Ok)
        .unwrap_or_else(|| std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0)))
        .map_err(api::ApiError::storage)?;
    let port = listener
        .local_addr()
        .map_err(api::ApiError::storage)?
        .port();
    if Some(port) != saved {
        settings::set(conn, chat::WORKSPACE, SETTING, &port.to_string())
            .map_err(api::ApiError::storage)?;
    }
    Ok(listener)
}
