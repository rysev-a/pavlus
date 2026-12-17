//! Shared by native SSR and the per-template WebAssembly modules.
pub use serde_json::{Value as V, json};
use std::collections::{BTreeMap, BTreeSet};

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
        let at = tails.partition_point(|&j| indices[j] < item);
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

fn reconcile(old: &[Node], new: &[Node], path: &mut Vec<usize>, out: &mut Vec<V>) {
    let aligned = old.len() == new.len() && old.iter().zip(new).all(|(a, b)| a.key == b.key);
    let mut indices = Vec::new();
    if !aligned {
        let map: BTreeMap<_, _> = old.iter().enumerate().map(|(i, n)| (&n.key, i)).collect();
        let wanted: BTreeSet<_> = new.iter().map(|n| &n.key).collect();
        if map.len() != old.len() || wanted.len() != new.len() {
            // Duplicated keys are ambiguous. Replace only this sibling group.
            out.push(json!(["html", path, html(new)]));
            return;
        }
        indices = new.iter().map(|n| map.get(&n.key).copied()).collect();
        let keep = stable(&indices);
        let remove: Vec<_> = old
            .iter()
            .enumerate()
            .filter(|(_, n)| !wanted.contains(&n.key))
            .map(|(i, _)| i)
            .collect();
        let mut edits = Vec::new();
        let mut anchor = None;
        for i in (0..new.len()).rev() {
            if keep[i] {
                anchor = indices[i];
            } else {
                let item = indices[i].map_or_else(|| V::String(new[i].html()), V::from);
                edits.push(json!([item, anchor]));
            }
        }
        edits.reverse();
        out.push(json!(["list", path, remove, edits]));
    }
    for (i, b) in new.iter().enumerate() {
        let a = if aligned {
            &old[i]
        } else if let Some(j) = indices[i] {
            &old[j]
        } else {
            continue;
        };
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
            reconcile(&a.children, &b.children, path, out);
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
// The previous rendered tree stays inside Wasm across diff calls.
#[macro_export]
macro_rules! export_view {
    ($module:ident) => {
        use pavlus_runtime::{Node, V};
        use std::cell::RefCell;
        thread_local! {
            static BUFFER:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
            static LAST:RefCell<Vec<Node>>=const{RefCell::new(Vec::new())};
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
                let model: V = pavlus_runtime::decode(bytes);
                LAST.with_borrow_mut(|prev| {
                    let next = $module::render(&model);
                    let response = if initial {
                        pavlus_runtime::html(&next)
                    } else {
                        $module::diff(prev, &next).to_string()
                    };
                    *prev = next;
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
