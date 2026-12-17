use pavlus_live::{Catalog, Child, Mode, Screen};
use serde_json::json;
use std::{fs, path::Path};

fn main() -> std::io::Result<()> {
    let wasm = fs::read("target/wasm32-unknown-unknown/release/cache_guide.wasm")?;
    let screen = Screen {
        app: "guide.js",
        view: "cache.wasm",
        plugins: &["timings.js"],
    };
    let catalog = Catalog::for_mode(
        Mode::Static,
        &[
            ("guide.js", include_bytes!("guide.js")),
            ("timings.js", include_bytes!("timings.js")),
            ("files.js", include_bytes!("files.js")),
            ("cache.wasm", &wasm),
        ],
        &[Child {
            parent: "guide.js",
            name: "files",
            app: "files.js",
            view: None,
            plugins: &[],
        }],
    );
    let dir = Path::new("../pavlus-assets");
    fs::create_dir_all(dir)?;
    for (name, asset) in catalog.http_assets() {
        fs::write(dir.join(name), &asset.body)?;
    }

    fs::write(
        dir.join("assets.json"),
        serde_json::to_vec(&catalog.http_assets().keys().collect::<Vec<_>>())?,
    )?;
    let state = json!({"js":"…","wasm":"…","cached":"…","open":false,"files":[], "status":"Measuring this page"});
    let html = pavlus_runtime::html(&cache_guide::view::render(&state));
    println!(
        "{}",
        json!({
            "html":html,
            "scripts":catalog.static_scripts(screen,&state),
        })
    );
    Ok(())
}
