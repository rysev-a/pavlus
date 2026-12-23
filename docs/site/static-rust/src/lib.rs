// The compiler emits a view registry even for a single template.
#[allow(clippy::single_match)]
pub mod view {
    include!(concat!(env!("OUT_DIR"), "/view.rs"));
}

#[cfg(all(target_arch = "wasm32", not(feature = "profile")))]
pavlus_runtime::export_view!(view);

// Only the profiling binary imports a clock callback from the benchmark.
#[cfg(all(target_arch = "wasm32", feature = "profile"))]
fn mark() {
    #[link(wasm_import_module = "env")]
    unsafe extern "C" {
        fn checkpoint();
    }
    // SAFETY: the benchmark supplies a synchronous, zero-argument timestamp hook.
    unsafe { checkpoint() }
}
#[cfg(all(target_arch = "wasm32", feature = "profile"))]
pavlus_runtime::export_view!(view, mark);

#[cfg(all(feature = "plugin", target_arch = "wasm32"))]
mod rows;
