// The compiler emits a view registry even for a single template.
#[allow(clippy::single_match)]
pub mod view {
    include!(concat!(env!("OUT_DIR"), "/cache.rs"));
}

#[cfg(target_arch = "wasm32")]
pavlus_runtime::export_view!(view);
