// The same source as the server. No store or socket is linked into this module.
#[path = "../src/app.rs"]
#[allow(dead_code)]
mod app;

#[link(wasm_import_module = "env")]
unsafe extern "C" {
    fn paint(data: *const u8, len: usize);
}

#[unsafe(no_mangle)]
pub extern "C" fn preview(count: i32, delta: i32) {
    let effects = app::app(app::Message::Add(delta), count);
    // Only numeric inputs and fixed effect names appear in this template.
    let html = include_str!("../dist/preview.html")
        .replace("__CALL__", &format!("app(Add({delta}), {count})"))
        .replace("__EFFECTS__", &format!("{effects:?}"));
    // SAFETY: paint reads this UTF-8 slice synchronously, before html is dropped.
    unsafe { paint(html.as_ptr(), html.len()) }
}
