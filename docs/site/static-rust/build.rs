use std::{env, fs, path::PathBuf};

fn main() {
    let template = if cfg!(feature = "snapshot") {
        "src/snapshot.pavlus"
    } else {
        "src/cache.pavlus"
    };
    println!("cargo:rerun-if-changed={template}");
    let source = fs::read_to_string(template).unwrap();
    let code = pavlus_compiler::compile(&source).unwrap();
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("view.rs"),
        code,
    )
    .unwrap();
}
