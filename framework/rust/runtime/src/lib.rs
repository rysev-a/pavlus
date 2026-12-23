//! Shared by native SSR and the per-template WebAssembly modules.
pub mod keyed;
pub mod store;
pub use serde_json::{Value as V, json};
use std::collections::{BTreeMap, HashMap};
pub use {serde, serde_json};

pub fn text(v: &V) -> String {
    match v {
        V::Null => String::new(),
        V::String(s) => s.clone(),
        _ => v.to_string(),
    }
}
pub fn truth(v: &V) -> bool {
    match v {
        V::Null => false,
        V::Bool(b) => *b,
        V::Number(n) => n.as_f64() != Some(0.),
        V::String(s) => !s.is_empty(),
        _ => true,
    }
}
pub fn list(v: &V) -> &[V] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
pub fn escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

#[derive(Default, Debug)]
pub struct Node {
    pub key: String,
    pub tag: &'static str,
    pub attrs: BTreeMap<&'static str, String>,
    pub body: String,
    pub children: Vec<Node>,
}

impl Node {
    pub fn new(tag: &'static str, key: String) -> Self {
        Self {
            key,
            tag,
            ..Self::default()
        }
    }
    pub fn attr(&mut self, k: &'static str, v: String) {
        if matches!(k, "href" | "src" | "action" | "formaction") {
            let normalized = v
                .chars()
                .filter(|c| !c.is_ascii_whitespace() && !c.is_control())
                .collect::<String>()
                .to_ascii_lowercase();
            if normalized.contains(':')
                && !normalized.starts_with("https://")
                && !normalized.starts_with("http://")
                && !normalized.starts_with("mailto:")
                && !normalized.starts_with("tel:")
                && !normalized.starts_with('/')
                && !normalized.starts_with('?')
                && !normalized.starts_with('#')
            {
                return;
            }
        }
        if k == "class" {
            if v.is_empty() {
                return;
            }
            let classes = self.attrs.entry("class").or_default();
            if !classes.is_empty() {
                classes.push(' ')
            }
            classes.push_str(&v);
        } else {
            self.attrs.insert(k, v);
        }
    }
    pub fn bind(&mut self, k: &'static str, v: &V) {
        if !v.is_null() && v != false {
            self.attr(k, text(v));
        }
    }
    // HTML parsers group direct table rows under an implicit tbody. Mirror
    // that structure so a row path always addresses the same DOM element.
    pub fn group_table_rows(&mut self) {
        let mut group = None;
        for row in std::mem::take(&mut self.children) {
            if row.tag == "tr" {
                let target = group.get_or_insert_with(|| {
                    Node::new("tbody", format!("body{}", self.children.len()))
                });
                target.children.push(row);
            } else {
                if let Some(node) = group.take() {
                    self.children.push(node)
                }
                self.children.push(row);
            }
        }
        if let Some(node) = group {
            self.children.push(node)
        }
    }
    fn write_html(&self, s: &mut String) {
        s.push('<');
        s.push_str(self.tag);
        for (k, v) in &self.attrs {
            s.push(' ');
            s.push_str(k);
            s.push_str("=\"");
            s.push_str(&escape(v));
            s.push('"');
        }
        s.push('>');
        if matches!(
            self.tag,
            "img"
                | "input"
                | "br"
                | "hr"
                | "meta"
                | "link"
                | "source"
                | "area"
                | "base"
                | "col"
                | "embed"
                | "track"
                | "wbr"
        ) {
            return;
        }
        s.push_str(&escape(&self.body));
        for n in &self.children {
            n.write_html(s);
        }
        s.push_str("</");
        s.push_str(self.tag);
        s.push('>');
    }
    pub fn html(&self) -> String {
        let mut s = String::new();
        self.write_html(&mut s);
        s
    }
}
pub fn html(nodes: &[Node]) -> String {
    let mut s = String::new();
    for n in nodes {
        n.write_html(&mut s)
    }
    s
}

// Keep a longest increasing subsequence of old positions. The rest move
// before the next stationary sibling. All indices refer to the old list.
fn stable(indices: &[Option<usize>]) -> Vec<bool> {
    let mut tails = Vec::<usize>::new();
    let mut prev = vec![None; indices.len()];
    for (i, &item) in indices.iter().enumerate() {
        if item.is_none() {
            continue;
        }
        // Appending to the increasing run is common even after a reorder.
        let at = if tails.last().is_none_or(|&j| indices[j] < item) {
            tails.len()
        } else {
            tails.partition_point(|&j| indices[j] < item)
        };
        if at > 0 {
            prev[i] = Some(tails[at - 1]);
        }
        if at == tails.len() {
            tails.push(i)
        } else {
            tails[at] = i
        }
    }
    let mut keep = vec![false; indices.len()];
    let mut cursor = tails.last().copied();
    while let Some(i) = cursor {
        keep[i] = true;
        cursor = prev[i];
    }
    keep
}

// The same move plan serves both generated state diffs and generic trees.
// An aligned list needs no index allocation. A replacement has no surviving rows.
fn plan<T, K: Eq + std::hash::Hash>(
    old: &[T],
    new: &[T],
    path: &[usize],
    out: &mut Vec<V>,
    key: impl Fn(&T) -> &K,
    render: impl Fn(&T) -> String,
) -> Option<Vec<Option<usize>>> {
    let aligned = old.len() == new.len() && old.iter().zip(new).all(|(a, b)| key(a) == key(b));
    let mut indices = Vec::new();
    if !aligned {
        // A single index tracks old positions and duplicate keys on either side.
        let mut positions = HashMap::with_capacity(old.len().max(new.len()));
        for (i, node) in old.iter().enumerate() {
            if positions.insert(key(node), (Some(i), false)).is_some() {
                out.push(json!([
                    "html",
                    path,
                    new.iter().map(&render).collect::<String>()
                ]));
                return None;
            }
        }
        let mut removed = vec![true; old.len()];
        indices.reserve(new.len());
        for node in new {
            let (index, seen) = positions.entry(key(node)).or_insert((None, false));
            if *seen {
                out.push(json!([
                    "html",
                    path,
                    new.iter().map(&render).collect::<String>()
                ]));
                return None;
            }
            *seen = true;
            if let Some(i) = *index {
                removed[i] = false;
            }
            indices.push(*index);
        }
        let keep = stable(&indices);
        let remove: Vec<_> = removed
            .into_iter()
            .enumerate()
            .filter_map(|(i, gone)| gone.then_some(i))
            .collect();
        let mut edits = Vec::new();
        let mut anchor = None;
        for i in (0..new.len()).rev() {
            if keep[i] {
                anchor = indices[i];
            } else {
                let item = indices[i].map_or_else(|| V::String(render(&new[i])), V::from);
                edits.push(json!([item, anchor]));
            }
        }
        edits.reverse();
        out.push(json!(["list", path, remove, edits]));
    }
    Some(indices)
}

fn pairs<'a, T>(
    old: &'a [T],
    new: &'a [T],
    indices: &'a [Option<usize>],
) -> impl Iterator<Item = (usize, &'a T, &'a T)> {
    new.iter().enumerate().filter_map(move |(i, b)| {
        let j = if indices.is_empty() { i } else { indices[i]? };
        Some((i, &old[j], b))
    })
}

fn reconcile(old: &[Node], new: &[Node], path: &mut Vec<usize>, out: &mut Vec<V>) {
    let Some(indices) = plan(old, new, path, out, |n| &n.key, Node::html) else {
        return;
    };
    for (i, a, b) in pairs(old, new, &indices) {
        path.push(i);
        if a.tag != b.tag {
            out.push(json!(["replace", path, b.html()]));
        } else {
            for &k in a.attrs.keys() {
                if !b.attrs.contains_key(k) {
                    out.push(json!(["attr", path, k, null]));
                }
            }
            for (k, v) in &b.attrs {
                if a.attrs.get(k) != Some(v) {
                    out.push(json!(["attr", path, k, v]));
                }
            }
            if a.body != b.body {
                out.push(json!(["text", path, b.body]));
            }
            if !a.children.is_empty() || !b.children.is_empty() {
                reconcile(&a.children, &b.children, path, out);
            }
        }
        path.pop();
    }
}

pub fn diff(old: &[Node], new: &[Node]) -> Vec<V> {
    let mut out = vec![];
    reconcile(old, new, &mut vec![], &mut out);
    out
}

// One instance per document. JS writes UTF-8 JSON to the reserved buffer.
// The compiled snapshot stays inside Wasm across diff calls.
#[macro_export]
macro_rules! export_view {
    ($module:ident $(, $mark:ident)?) => {

        use std::cell::RefCell;
        thread_local! {
            static BUFFER:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
            static LAST:RefCell<Option<$module::Snapshot>>=const{RefCell::new(None)};
        }
        #[unsafe(no_mangle)]
        pub extern "C" fn reserve(n: usize) -> *mut u8 {
            BUFFER.with_borrow_mut(|b| {
                b.resize(n, 0);
                b.as_mut_ptr()
            })
        }
        #[unsafe(no_mangle)]
        pub extern "C" fn result() -> *const u8 {
            BUFFER.with_borrow(|b| b.as_ptr())
        }
        fn run(initial: bool) -> usize {
            BUFFER.with_borrow_mut(|bytes| {
                let model = $module::decode_model(bytes);
                $( $mark(); )?
                LAST.with_borrow_mut(|prev| {
                    let next = $module::prepare(model);
                    $( $mark(); )?
                    let response = if initial {
                        $module::snapshot_html(&next)
                    } else {
                        let patches = $module::snapshot_diff(prev.as_ref().expect("render first"), &next);
                        $( $mark(); )?
                        patches.to_string()
                    };
                    $( $mark(); )?
                    *prev = Some(next);
                    *bytes = response.into_bytes();
                    bytes.len()
                })
            })
        }
        #[unsafe(no_mangle)]
        pub extern "C" fn render() -> usize {
            run(true)
        }
        #[unsafe(no_mangle)]
        pub extern "C" fn diff() -> usize {
            run(false)
        }
    };
}
pub fn decode(bytes: &[u8]) -> V {
    serde_json::from_slice(bytes).expect("view model")
}

#[cfg(test)]
mod test;
