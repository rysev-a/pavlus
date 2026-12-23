//! A plugin and its compiled view can share one instance and one model.
//! Hosts supply commands, never pointers into the retained model.
use crate::{Node, V, diff, html};

pub struct ViewStore {
    model: V,
    nodes: Vec<Node>,
    render: fn(&V) -> Vec<Node>,
}

impl ViewStore {
    pub fn new(model: V, render: fn(&V) -> Vec<Node>) -> Self {
        Self {
            nodes: render(&model),
            model,
            render,
        }
    }

    pub fn html(&self) -> String {
        html(&self.nodes)
    }

    /// The caller validates the command before mutation. The previous rendered
    /// tree remains intact until reconciliation, so no model clone is needed.
    pub fn update(&mut self, apply: impl FnOnce(&mut V)) -> Vec<V> {
        apply(&mut self.model);
        let next = (self.render)(&self.model);
        let edits = diff(&self.nodes, &next);
        self.nodes = next;
        edits
    }
}
