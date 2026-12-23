//! Direct state updates for a list of keyed text elements.
use crate::{V, escape, json, pairs, plan};

#[derive(Debug, PartialEq)]
pub struct Row {
    pub key: V,
    pub label: String,
}

impl Row {
    fn html(&self) -> String {
        format!("<li>{}</li>", escape(&self.label))
    }
}

pub fn html(tag: &str, rows: &[Row]) -> String {
    format!("<{tag}>{}</{tag}>", children_html(rows))
}

pub fn children_html(rows: &[Row]) -> String {
    let mut result = String::new();
    for row in rows {
        result.push_str(&row.html());
    }
    result
}

pub fn diff(old: &[Row], new: &[Row]) -> V {
    let mut out = vec![];
    if let Some(indices) = plan(old, new, &[0], &mut out, |r| &r.key, Row::html) {
        for (i, a, b) in pairs(old, new, &indices) {
            if a.label != b.label {
                out.push(json!(["text", [0, i], b.label]));
            }
        }
    }
    V::Array(out)
}

pub enum Change {
    Edit(usize, String),
    Move { from: usize, to: usize },
    Insert(usize, Row),
    Remove(usize),
}

#[derive(Debug, PartialEq)]
pub enum Patch {
    Text(usize, String),
    Move(usize, Option<usize>),
    Insert(String, Option<usize>),
    Remove(usize),
}

// Positions are relative to the result of the preceding command. A list
// anchor, in contrast, refers to the DOM before the current command.
pub fn apply(rows: &mut Vec<Row>, change: Change) -> Result<Option<Patch>, &'static str> {
    let len = rows.len();
    let patch = match change {
        Change::Edit(i, label) if i < len => {
            if rows[i].label == label {
                return Ok(None);
            }
            rows[i].label = label;
            Patch::Text(i, rows[i].label.clone())
        }
        Change::Move { from, to } if from < len && to < len => {
            if from == to {
                return Ok(None);
            }
            let anchor = to + usize::from(from < to);
            if from < to {
                rows[from..=to].rotate_left(1);
            } else {
                rows[to..=from].rotate_right(1);
            }
            Patch::Move(from, (anchor < len).then_some(anchor))
        }
        Change::Insert(i, row) if i <= len => {
            if rows.iter().any(|r| r.key == row.key) {
                return Err("duplicate key");
            }
            let html = row.html();
            rows.insert(i, row);
            Patch::Insert(html, (i < len).then_some(i))
        }
        Change::Remove(i) if i < len => {
            rows.remove(i);
            Patch::Remove(i)
        }
        _ => return Err("invalid row position"),
    };
    Ok(Some(patch))
}
