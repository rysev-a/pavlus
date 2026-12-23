use super::*;
fn row(i: usize) -> Node {
    let mut n = Node::new("li", i.to_string());
    n.body = format!("Row {i}");
    n
}
#[test]
fn keyed_move_and_edit() {
    let old = (0..1000).map(row).collect::<Vec<_>>();
    let mut next = (0..1000).map(row).collect::<Vec<_>>();
    next.rotate_right(1);
    next[7].body = "Edited".into();
    assert_eq!(
        diff(&old, &next),
        [
            json!(["list", [], [], [[999, 0]]]),
            json!(["text", [7], "Edited"])
        ]
    );
}
#[test]
fn insert_delete_reorder() {
    let old = [row(0), row(1), row(2)];
    let new = [row(2), row(1), row(5)];
    assert_eq!(
        diff(&old, &new),
        [json!(["list", [], [0], [[2, 1], ["<li>Row 5</li>", null]]])]
    );
    assert!(diff(&old, &old).is_empty());
}
#[test]
fn escape_user_data() {
    let mut node = Node::new("a", "key".into());
    node.body = "<script> & hello".into();
    node.attr("title", r#""hello""#.into());
    node.attr("href", "java\nscript:alert(1)".into());
    assert_eq!(
        node.html(),
        "<a title=\"&quot;hello&quot;\">&lt;script&gt; &amp; hello</a>"
    );
}

#[test]
fn ambiguous_reorders_replace_only_the_sibling_group() {
    for (old, new) in [
        (vec![row(1), row(1)], vec![row(1), row(2)]),
        (vec![row(1), row(2)], vec![row(2), row(2)]),
        (vec![row(1)], vec![row(3), row(3)]),
    ] {
        assert_eq!(diff(&old, &new), [json!(["html", [], html(&new)])]);
    }
}

#[test]
fn moved_key_at_end_and_nested_edits() {
    let mut old = (0..5).map(row).collect::<Vec<_>>();
    old[0].children.push(row(10));
    let mut next = (0..5).map(row).collect::<Vec<_>>();
    next.rotate_left(1);
    next[4].children.push(row(11));
    assert_eq!(
        diff(&old, &next),
        [
            json!(["list", [], [], [[0, null]]]),
            json!(["list", [4], [0], [["<li>Row 11</li>", null]]])
        ]
    );
}

#[test]
fn view_stores_keep_independent_models_and_previous_trees() {
    fn render(model: &V) -> Vec<Node> {
        let mut item = row(1);
        item.body = text(&model["title"]);
        vec![item]
    }
    let mut first = store::ViewStore::new(json!({"title":"initial"}), render);
    let mut second = store::ViewStore::new(json!({"title":"initial"}), render);
    let rename = |model: &mut V| model["title"] = json!("A & B");
    let expected = [json!(["text", [0], "A & B"])];
    assert_eq!(first.update(rename), expected);
    assert_eq!(first.html(), "<li>A &amp; B</li>");
    assert_eq!(second.html(), "<li>initial</li>");
    assert!(first.update(rename).is_empty());
    assert_eq!(second.update(rename), expected);
}
