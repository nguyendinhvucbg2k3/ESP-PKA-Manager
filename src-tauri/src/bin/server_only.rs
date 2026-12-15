use pec_esports_desktop_lib::{create_shared_state, start_embedded_server};

#[tokio::main]
async fn main() {
    let shared = create_shared_state();
    start_embedded_server(shared).await;
}
