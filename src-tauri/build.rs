fn main() {
    // Only bundled artwork names can be interpolated into the public URL.
    println!("cargo:rerun-if-changed=../extension/site-icons");
    println!("cargo:rerun-if-changed=../tauri-ui");
    let mut keys = Vec::new();
    for file in std::fs::read_dir("../extension/site-icons").unwrap() {
        let path = file.unwrap().path();
        if path.extension().and_then(|ext| ext.to_str()) == Some("png") {
            let name = path.file_stem().unwrap().to_str().unwrap();
            assert!(name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'));
            keys.push(name.to_string());
        }
    }
    keys.sort();
    let output = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    std::fs::write(output.join("icon_keys.rs"), format!("&{keys:?}")).unwrap();
    tauri_build::build();
}
