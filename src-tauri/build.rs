fn main() {
    // Cargo doesn't watch the icons by default, so a swapped icon would stay stale in the exe.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build();
}
