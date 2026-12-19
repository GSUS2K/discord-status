use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

static INSTALLING: AtomicBool = AtomicBool::new(false);

struct UpdateGuard;
impl Drop for UpdateGuard {
    fn drop(&mut self) {
        INSTALLING.store(false, Ordering::Release);
    }
}

#[tauri::command]
pub async fn apply_update(app: AppHandle, version: String) -> Result<(), String> {
    if INSTALLING.swap(true, Ordering::AcqRel) {
        return Err("An update is already running.".into());
    }
    let _guard = UpdateGuard;
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(600))
        .build()
        .map_err(|e| e.to_string())?;
    let update = tokio::time::timeout(Duration::from_secs(25), updater.check())
        .await
        .map_err(|_| "Update check timed out. Try again.")?
        .map_err(|e| format!("Cannot check the update package: {e}"))?
        .ok_or("No newer release is available. Check again later.")?;
    let prefix = format!(
        "https://github.com/GSUS2K/discord-status/releases/download/v{}/",
        update.version
    );
    if update.version != version || !update.download_url.as_str().starts_with(&prefix) {
        return Err("The release changed. Check for updates again.".into());
    }
    let mut received = 0u64;
    let mut last = 0;
    let bytes = update
        .download(
            |size, total| {
                received += size as u64;
                if last == 0 || received - last >= 256 * 1024 {
                    last = received;
                    let _ = app.emit("update-progress", (received, total));
                }
            },
            || {
                let _ = app.emit("update-stage", "Verifying signature...");
            },
        )
        .await
        .map_err(|e| format!("Download or signature verification failed: {e}"))?;
    let _ = app.emit("update-stage", "Installing and restarting...");
    update
        .install(bytes)
        .map_err(|e| format!("Installation failed: {e}"))?;
    app.restart()
}
