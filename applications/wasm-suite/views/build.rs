use std::{collections::BTreeMap, env, fs, path::Path};

fn main() {
    println!("cargo:rerun-if-changed=templates");
    let mut code = String::new();
    for (view, children) in [
        ("feed", &["header", "rail", "community"][..]),
        ("ask", &["header", "rail", "community"]),
        ("thread", &["header", "rail", "quote"]),
        ("preview", &[]),
        ("orbit", &["header"]),
        ("forge", &["header"]),
        ("crm", &["header"]),
    ] {
        if env::var_os(format!("CARGO_FEATURE_{}", view.to_uppercase())).is_none() {
            continue;
        }
        let files = std::iter::once(view)
            .chain(children.iter().copied())
            .map(|name| {
                (
                    name,
                    fs::read_to_string(format!("templates/{name}.pavlus")).unwrap(),
                )
            })
            .collect::<BTreeMap<_, _>>();
        let sources = files
            .iter()
            .map(|(&name, text)| (name, text.as_str()))
            .collect();
        let generated = pavlus_compiler::compile_bundle(view, &sources).unwrap();
        code += &format!(
            "pub mod {view} {{ {generated} }}\n#[cfg(target_arch=\"wasm32\")] pavlus_runtime::export_view!({view});\n"
        );
    }
    fs::write(
        Path::new(&env::var("OUT_DIR").unwrap()).join("views.rs"),
        code,
    )
    .unwrap();
}
