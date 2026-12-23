//! Rust store plugin for the keyed <li> example.
use crate::{BUFFER, view};
use pavlus_runtime::keyed::{Change, Patch, Row};
use std::cell::RefCell;

#[link(wasm_import_module = "dom")]
unsafe extern "C" {
    fn insert_row(before: i32, ptr: *const u8, len: usize);
    fn remove_row(index: usize);
    fn move_row(from: usize, before: i32);
    fn set_name(index: usize, ptr: *const u8, len: usize);
}

thread_local! {
    static STORE: RefCell<Option<view::Snapshot>> = const { RefCell::new(None) };
}

// Reuse the view ABI's input buffer for the seed and subsequent UTF-8 edits.
#[unsafe(no_mangle)]
pub extern "C" fn seed() -> usize {
    BUFFER.with_borrow_mut(|bytes| {
        let store = view::prepare(view::decode_model(bytes));
        *bytes = view::snapshot_html(&store).into_bytes();
        STORE.set(Some(store));
        bytes.len()
    })
}

// 'to' and 'edit' are positions after the move.
#[unsafe(no_mangle)]
pub extern "C" fn update_rows(from: usize, to: usize, edit: usize) {
    let name = BUFFER.with_borrow(|bytes| std::str::from_utf8(bytes).unwrap().to_owned());
    let patches = STORE.with_borrow_mut(|slot| {
        let rows = slot.as_mut().expect("seed first");
        assert!(from < rows.len() && to < rows.len() && edit < rows.len());
        [
            view::apply(rows, Change::Move { from, to }).unwrap(),
            view::apply(rows, Change::Edit(edit, name)).unwrap(),
        ]
    });
    for patch in patches.into_iter().flatten() {
        send(patch);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn insert(index: usize, id: u32) {
    let label = BUFFER.with_borrow(|bytes| std::str::from_utf8(bytes).unwrap().to_owned());
    single(Change::Insert(
        index,
        Row {
            key: id.into(),
            label,
        },
    ));
}

#[unsafe(no_mangle)]
pub extern "C" fn remove(index: usize) {
    single(Change::Remove(index));
}

fn single(change: Change) {
    let patch = STORE
        .with_borrow_mut(|slot| view::apply(slot.as_mut().expect("seed first"), change).unwrap());
    if let Some(patch) = patch {
        send(patch)
    }
}

fn send(patch: Patch) {
    let anchor = |b: Option<usize>| b.map_or(-1, |i| i as i32);
    // SAFETY: the host synchronously copies the text before this call
    // returns. No reference into the model crosses the boundary.
    unsafe {
        match patch {
            Patch::Move(from, before) => move_row(from, anchor(before)),
            Patch::Text(i, value) => set_name(i, value.as_ptr(), value.len()),
            Patch::Insert(html, before) => insert_row(anchor(before), html.as_ptr(), html.len()),
            Patch::Remove(i) => remove_row(i),
        }
    }
}

// Replace only the children of the mounted list. Bulk insert includes
// decoding the incoming JavaScript rows and producing their escaped HTML.
#[unsafe(no_mangle)]
pub extern "C" fn replace_rows() -> usize {
    BUFFER.with_borrow_mut(|bytes| {
        let rows = view::prepare(view::decode_model(bytes));
        *bytes = pavlus_runtime::keyed::children_html(&rows).into_bytes();
        STORE.set(Some(rows));
        bytes.len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn clear_rows() {
    STORE.set(Some(Vec::new()));
}

#[unsafe(no_mangle)]
pub extern "C" fn edit_row(index: usize) {
    let label = BUFFER.with_borrow(|bytes| std::str::from_utf8(bytes).unwrap().to_owned());
    single(Change::Edit(index, label));
}

#[unsafe(no_mangle)]
pub extern "C" fn move_item(from: usize, to: usize) {
    single(Change::Move { from, to });
}
