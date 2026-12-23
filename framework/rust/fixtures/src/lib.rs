#![cfg(test)]
include!(concat!(env!("OUT_DIR"), "/examples.rs"));
use pavlus_runtime::{V, html, json};

#[test]
fn match_roles() {
    let render = |role: &str, name: &str| {
        example_match::render(&json!({
            "user":{"role":role}, "response":{"user_role":role, "name":name}
        }))
    };
    assert_eq!(
        html(&render("admin", "Ada")),
        "<strong>Administrator</strong>"
    );
    let before = render("guest", "Ada");
    let after = render("guest", "Ben");
    assert_eq!(html(&before), "<p>Same role as Ada</p>");
    assert_eq!(
        example_match::diff(&before, &after),
        json!([["text", [0], "Same role as Ben"]])
    );
    let unknown = example_match::render(&json!({"user":{"role":"guest"}}));
    assert_eq!(html(&unknown), "<p>Unknown role</p>");
}

#[test]
fn keyed_nested_component() {
    let mut rows: Vec<_> = (0..1000)
        .map(|id| json!({"id":id,"label":format!("Row {id}")}))
        .collect();
    let old = example_keyed::render(&json!({"rows":rows}));
    rows.rotate_right(1);
    rows[2]["label"] = json!("Changed");
    let new = example_keyed::render(&json!({"rows":rows}));
    let event: V = pavlus_runtime::decode(new[0].children[0].attrs["data-pv-click"].as_bytes());
    assert_eq!(event, json!(["card.999.open", 999, []]));
    assert_eq!(
        example_keyed::diff(&old, &new),
        json!([["list", [0], [], [[999, 0]]], ["text", [0, 2], "Changed"]])
    );
}
#[test]
fn static_child_spread_and_override() {
    let rows = example_embed_static::render(
        &json!({"items":[{"id":42,"label":"original","isSelected":true}],"itemCount":1}),
    );
    assert_eq!(rows[0].children[0].body, "Item 42");
    assert_eq!(rows[0].children[0].attrs["class"], "selected");
    assert_eq!(rows[0].children[1].html(), "<small>1</small>");
}
#[test]
fn dynamic_children_use_registry() {
    let nodes =
        example_embed_dynamic::render(&json!({"panel":"page","title":"Hi","extra":"unregistered"}));
    assert_eq!(nodes[0].children.len(), 1);
    assert_eq!(nodes[0].children[0].body, "Hi");
    assert_eq!(
        nodes[0].children[0].attrs["data-pv-click"],
        r#"["panel.go",null,[]]"#
    );
    let outlet = example_shell::render(
        &json!({"outlet":{"name":"details","view":"page","state":{"title":"Nested"}}}),
    );
    assert_eq!(
        outlet[1].children[0].attrs["data-pv-click"],
        r#"["details.go",null,[]]"#
    );
    assert_eq!(outlet[1].children[0].body, "Nested");
}
#[test]
fn bindings() {
    let form =
        example_element::render(&json!({"user":{"id":7,"name":"<&"},"busy":true,"error":true}));
    let input = &form[0].children[1];
    assert_eq!(input.attrs["class"], "field invalid");
    assert!(input.attrs.contains_key("disabled"));
    let anchor = &form[0].children[3];
    assert_eq!(
        anchor.attrs["data-pv-click"],
        r#"["open",[7,"profile"],["prevent"]]"#
    );
    assert_eq!(anchor.attrs["href"], "/u/7");
    assert!(anchor.html().contains("&lt;&amp;"));
    let nodes = example_if::render(&json!({"items":["a","b"],"footer":"End"}));
    assert_eq!(
        html(&nodes),
        "<section><ul><li>a</li><li>b</li></ul><footer>End</footer></section>"
    );
}
#[test]
fn nested_table_uses_browser_positions() {
    let render = |name: &str| {
        example_for::render(&json!({"rows":[{"id":"r","cells":[{"id":7,"text":name}]}]}))
    };
    let before = render("Old");
    let after = render("New");
    assert_eq!(
        html(&before),
        "<table><tbody><tr><td><span>Old</span></td></tr></tbody></table>"
    );
    assert_eq!(
        example_for::diff(&before, &after),
        json!([["text", [0, 0, 0, 0, 0], "New"]])
    );
}

#[test]
fn direct_snapshots_match_generic_rendering() {
    let inputs = [
        json!({}),
        json!({"products":[{"sku":1,"title":"<a>"},{"sku":"1","title":"B"}]}),
        json!({"products":[{"sku":"1","title":"🦀"},{"sku":1,"title":"A"}]}),
        json!({"products":[{"sku":2,"title":23},{"sku":1,"title":null}]}),
        json!({"products":[{"sku":2},{"sku":2,"title":"duplicate"}]}),
        json!({"products":[]}),
    ];
    let project = |model: &V| direct::prepare(direct::decode_model(model.to_string().as_bytes()));
    for model in &inputs {
        let old = project(model);
        assert_eq!(direct::snapshot_html(&old), html(&direct::render(model)));
        for next in &inputs {
            assert_eq!(
                direct::snapshot_diff(&old, &project(next)),
                direct::diff(&direct::render(model), &direct::render(next))
            );
        }
    }
}

#[test]
fn targeted_positions_follow_previous_commands() {
    use pavlus_runtime::keyed::{Change::*, Patch, Row};
    let row = |i| Row {
        key: json!(i),
        label: format!("{i} &"),
    };
    let mut rows = vec![row(0), row(1), row(2), row(3)];
    assert_eq!(
        direct::apply(&mut rows, Move { from: 0, to: 2 }),
        Ok(Some(Patch::Move(0, Some(3))))
    );
    assert_eq!(
        direct::apply(&mut rows, Edit(2, "A".into())),
        Ok(Some(Patch::Text(2, "A".into())))
    );
    assert_eq!(direct::apply(&mut rows, Edit(2, "A".into())), Ok(None));
    assert_eq!(
        direct::apply(&mut rows, Move { from: 2, to: 0 }),
        Ok(Some(Patch::Move(2, Some(0))))
    );
    assert_eq!(rows[0].label, "A");
    assert_eq!(
        direct::apply(&mut rows, Move { from: 0, to: 3 }),
        Ok(Some(Patch::Move(0, None)))
    );
    assert_eq!(
        direct::apply(&mut rows, Remove(3)),
        Ok(Some(Patch::Remove(3)))
    );
    assert_eq!(
        direct::apply(&mut rows, Insert(3, row(0))),
        Ok(Some(Patch::Insert("<li>0 &amp;</li>".into(), None)))
    );
    assert!(direct::apply(&mut rows, Insert(1, row(0))).is_err());
    assert!(direct::apply(&mut rows, Move { from: 0, to: 4 }).is_err());
    assert_eq!(rows, vec![row(1), row(2), row(3), row(0)]);
}
