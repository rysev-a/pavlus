use super::{Line, name};

// Accept exactly one list with one text-only element per key. Attributes,
// mixed siblings, components and nested controls need the generic renderer.
pub fn generate(lines: &[Line<'_>]) -> Option<String> {
    let [parent, repeat, item] = lines else {
        return None;
    };
    if !matches!(parent.s, "ul" | "ol")
        || repeat.level <= parent.level
        || item.level <= repeat.level
    {
        return None;
    }
    let (var, rest) = repeat.s.strip_prefix("for ")?.split_once(" in ")?;
    let (field, key) = rest.split_once(" key ")?;
    let property = |s: &str| s.strip_prefix(var)?.strip_prefix('.').map(str::to_owned);
    let key = property(key)?;
    let label = property(item.s.strip_prefix("li {")?.strip_suffix('}')?)?;
    if key == label || ![var, field, &key, &label].iter().all(|s| name(s)) {
        return None;
    }
    let tag = parent.s;
    Some(format!(
        r#"
        use pavlus_runtime::{{keyed, serde, serde_json}};
        #[derive(serde::Deserialize)]
        #[serde(crate="pavlus_runtime::serde")]
        struct Fields {{
            #[serde(rename={key:?})] key: V,
            #[serde(rename={label:?})] label: String,
        }}
        #[derive(serde::Deserialize)]
        #[serde(crate="pavlus_runtime::serde")]
        pub struct Input {{ #[serde(rename={field:?})] rows: Vec<Fields> }}
        pub type Snapshot = Vec<keyed::Row>;
        pub fn decode_model(bytes: &[u8]) -> Input {{
            serde_json::from_slice(bytes).unwrap_or_else(|_| {{
                // Preserve template coercion for nulls, numbers and missing fields.
                let model = pavlus_runtime::decode(bytes);
                Input {{ rows: list(&model[{field:?}]).iter().map(|r| Fields {{
                    key: r[{key:?}].clone(), label: text(&r[{label:?}])
                }}).collect() }}
            }})
        }}
        pub fn prepare(input: Input) -> Snapshot {{
            input.rows.into_iter().map(|r| keyed::Row {{ key:r.key,label:r.label }}).collect()
        }}
        pub fn snapshot_html(rows: &Snapshot) -> String {{ keyed::html({tag:?}, rows) }}
        pub fn snapshot_diff(old:&Snapshot,new:&Snapshot)->V {{ keyed::diff(old,new) }}
        pub fn apply(rows:&mut Snapshot, change:keyed::Change)->Result<Option<keyed::Patch>, &'static str> {{
            keyed::apply(rows,change)
        }}
    "#
    ))
}

pub const GENERIC: &str = r#"
    pub type Snapshot = Vec<Node>;
    pub fn decode_model(bytes:&[u8])->V { pavlus_runtime::decode(bytes) }
    pub fn prepare(model:V)->Snapshot { render(&model) }
    pub fn snapshot_html(nodes:&Snapshot)->String { pavlus_runtime::html(nodes) }
    pub fn snapshot_diff(old:&Snapshot,new:&Snapshot)->V { diff(old,new) }
"#;
