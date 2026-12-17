use std::{env, fs, path::PathBuf};

fn main() {
    println!("cargo:rerun-if-changed=src/cache.pavlus");
    let source = fs::read_to_string("src/cache.pavlus").unwrap();
    let code = pavlus_compiler::compile(&source).unwrap();
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("cache.rs"),
        code,
    )
    .unwrap();
}
