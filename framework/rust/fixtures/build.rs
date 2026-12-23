// Compile the shared TypeScript compiler examples as real Rust modules.
use std::{collections::BTreeMap, env, fs, path::Path};
fn main() {
    let dir = "../../client/src/compiler/__fixtures__";
    println!("cargo:rerun-if-changed={dir}");
    let mut generated = String::new();
    for file in [
        "dashboard",
        "element",
        "embed-dynamic",
        "embed-static",
        "for",
        "if",
        "match",
        "names",
        "outlet",
        "shell",
        "static",
        "text",
        "keyed",
    ] {
        let template = if file == "keyed" {
            "import Row from \"./row.pavlus\"\nul\n  for x in rows key x.id\n    +Row#card(key=x.id ...x)".into()
        } else {
            fs::read_to_string(format!("{dir}/{file}.pavlus")).unwrap()
        };
        // Imported views referenced by the examples are mocks in the JS tests.
        let sources = BTreeMap::from([
            (file, template.as_str()),
            ("row", "li(class:selected=selected @click=open(id)) {label}"),
            ("badge", "small {count}"),
            ("page", "button(@click=go) {title}"),
        ]);
        let code = pavlus_compiler::compile_bundle(file, &sources).unwrap();
        generated += &format!("pub mod example_{} {{{code}}}\n", file.replace('-', "_"));
    }
    let direct = pavlus_compiler::compile(
        "ol\n  for product in products key product.sku\n    li {product.title}",
    )
    .unwrap();
    generated += &format!("pub mod direct {{{direct}}}\n");
    fs::write(
        Path::new(&env::var("OUT_DIR").unwrap()).join("examples.rs"),
        generated,
    )
    .unwrap();
}
