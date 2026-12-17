// Transport changes concern the page model. The compiled view owns DOM diffing.
use serde_json::{Value as V, json};

pub fn changes(old: &V, new: &V) -> V {
    let mut set = serde_json::Map::new();
    let mut splice = vec![];
    for (field, next) in new.as_object().expect("page model") {
        let prev = old.get(field);
        if prev == Some(next) {
            continue;
        }
        // Keep a long history on the client when a single reply arrives or
        // changes. Send one contiguous edit between unchanged ends.
        if let (Some(a), Some(b)) = (prev.and_then(V::as_array), next.as_array()) {
            let from = a.iter().zip(b).take_while(|(l, r)| l == r).count();
            let same = a[from..]
                .iter()
                .rev()
                .zip(b[from..].iter().rev())
                .take_while(|(l, r)| l == r)
                .count();
            if from + same > 0 {
                splice.push(json!([
                    field,
                    from,
                    a.len() - from - same,
                    &b[from..b.len() - same]
                ]));
                continue;
            }
        }
        set.insert(field.clone(), next.clone());
    }
    let removed: Vec<_> = old
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, _)| new.get(k).is_none().then_some(k))
        .collect();
    if set.is_empty() && removed.is_empty() && splice.is_empty() {
        return V::Null;
    }
    json!({"set":set,"remove":removed,"splice":splice})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn history_keeps_unchanged_ends() {
        let old = json!({"replies":[1,2,3],"removeMe":true});
        let next = json!({"replies":[1,4,5,3],"count":4});
        assert_eq!(
            changes(&old, &next),
            json!({"remove":["removeMe"],"set":{"count":4},"splice":[["replies",1,1,[4,5]]]})
        );
        assert_eq!(changes(&next, &next), V::Null);
        let appended = json!({"replies":[1,2,3,4]});
        assert_eq!(
            changes(&old, &appended)["splice"],
            json!([["replies", 3, 0, [4]]])
        );
        assert_eq!(
            changes(&appended, &old)["splice"],
            json!([["replies", 3, 1, []]])
        );
    }
}
