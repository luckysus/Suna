mod service;

pub use service::{sweep_temp_installers, UpdateCheckResult};
use tauri::AppHandle;

#[tauri::command]
pub async fn check_for_updates() -> Result<UpdateCheckResult, String> {
    service::check_for_updates().await
}

#[tauri::command]
pub async fn download_update_installer(
    app: AppHandle,
    download_url: String,
    version: String,
) -> Result<String, String> {
    service::download_update_installer(app, download_url, version).await
}

#[tauri::command]
pub async fn install_downloaded_update(installer_path: String) -> Result<(), String> {
    service::install_downloaded_update(installer_path).await
}
