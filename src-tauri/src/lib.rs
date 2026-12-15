pub mod db;
pub mod importer;
pub mod models;
pub mod network;
pub mod server;

use crate::db::{create_sqlite_backup, db_path, init_and_load_state};
use crate::network::fetch_public_wan_ip;
use crate::server::{build_router, SharedServerState};
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use tokio::sync::broadcast;

pub fn resolve_dist_dir() -> Option<PathBuf> {
    let candidates = [
        PathBuf::from("../dist"),
        PathBuf::from("dist"),
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.join("dist")))
            .unwrap_or_default(),
    ];
    candidates.into_iter().find(|p| p.exists() && p.join("index.html").exists())
}

pub fn create_shared_state() -> Arc<SharedServerState> {
    let path = db_path();
    let initial_state = init_and_load_state(&path);
    let (tx, _) = broadcast::channel::<String>(64);
    Arc::new(SharedServerState {
        app: RwLock::new(initial_state),
        db_path: path,
        tx,
        tunnel_child: RwLock::new(None),
        sessions: RwLock::new(std::collections::HashMap::new()),
        failed_logins: RwLock::new(std::collections::HashMap::new()),
    })
}

pub async fn start_embedded_server(shared: Arc<SharedServerState>) {
    // Background WAN IP detection
    let shared_wan = shared.clone();
    tokio::spawn(async move {
        let wan = fetch_public_wan_ip().await;
        {
            if let Ok(mut guard) = shared_wan.app.write() {
                guard.network.public_wan_ip = wan;
            }
        }
        shared_wan.persist_and_broadcast();
    });

    // Background 5-minute SQLite auto-backup
    let shared_bkp = shared.clone();
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(300));
        interval.tick().await;
        loop {
            interval.tick().await;
            if let Some(stamp) = create_sqlite_backup(&shared_bkp.db_path) {
                if let Ok(mut guard) = shared_bkp.app.write() {
                    guard.last_backup_at = Some(stamp);
                }
                shared_bkp.persist_and_broadcast();
            }
        }
    });

    let dist = resolve_dist_dir();
    let app = build_router(shared, dist);
    let addr = SocketAddr::from(([0, 0, 0, 0], 8080));
    println!(">> [PEC Rust Server] Listening on http://0.0.0.0:8080");

    if let Ok(listener) = tokio::net::TcpListener::bind(addr).await {
        let _ = axum::serve(
            listener,
            app.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await;
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared = create_shared_state();
    let server_shared = shared.clone();

    std::thread::spawn(move || {
        let rt = tokio::runtime::Runtime::new().expect("Failed to create Tokio runtime");
        rt.block_on(start_embedded_server(server_shared));
    });

    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running PHENIKAA ESPORTS CLUB (PEC) Desktop");
}
