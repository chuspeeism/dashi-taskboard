use tauri::{AppHandle, Manager};

pub fn open(app: &AppHandle, url: tauri::Url) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("taskboard") {
        if window.url().map_err(|error| error.to_string())?.origin() != url.origin()
            || window.url().map_err(|error| error.to_string())?.path() != url.path() {
            window.navigate(url).map_err(|error| error.to_string())?;
        }
        window.show().map_err(|error| error.to_string())?;
        window.set_focus().map_err(|error| error.to_string())?;
        return Ok(());
    }
    let taskboard_origin = url.origin();
    let window = tauri::WebviewWindowBuilder::new(app, "taskboard", tauri::WebviewUrl::External(url))
        .on_navigation(move |destination| {
            if destination.origin() == taskboard_origin { return true; }
            if matches!(destination.scheme(), "http" | "https" | "codex") {
                let _ = std::process::Command::new("/usr/bin/open").arg(destination.as_str()).spawn();
            }
            false
        })
        .on_new_window(|destination, _| {
            if matches!(destination.scheme(), "http" | "https" | "codex") {
                let _ = std::process::Command::new("/usr/bin/open").arg(destination.as_str()).spawn();
            }
            tauri::webview::NewWindowResponse::Deny
        })
        .title("Codex Taskboard")
        .inner_size(1180.0, 780.0)
        .min_inner_size(720.0, 480.0)
        .resizable(true)
        .center()
        .build()
        .map_err(|error| error.to_string())?;
    let handle = window.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = handle.hide();
        }
    });
    Ok(())
}
