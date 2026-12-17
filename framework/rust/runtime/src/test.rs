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
