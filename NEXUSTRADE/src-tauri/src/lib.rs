fn navigation_guard<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("navigation-guard")
        .on_navigation(|_webview, url| {
            let app_origin = matches!(
                (url.scheme(), url.host_str()),
                ("tauri", Some("localhost"))
                    | ("http", Some("tauri.localhost"))
                    | ("https", Some("tauri.localhost"))
            );
            let dev_origin = cfg!(debug_assertions)
                && url.scheme() == "http"
                && url.host_str() == Some("127.0.0.1")
                && url.port() == Some(1420);
            app_origin || dev_origin
        })
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(navigation_guard())
        .run(tauri::generate_context!())
        .expect("error while running NexusTrade");
}
