//! Compile trusted, indentation-based Pavlus templates to Rust source.
//! User values are looked up at runtime and never interpreted as Rust.
mod keyed;
use std::collections::BTreeMap;
type R<T> = Result<T, String>;
type Env = BTreeMap<String, String>;
struct Line<'a> {
    no: usize,
    level: usize,
    s: &'a str,
}

fn name(s: &str) -> bool {
    !s.is_empty()
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c))
}
fn path(s: &str, env: &Env) -> R<String> {
    let s = s.trim();
    let mut fields = s.split('.');
    let var = fields.next().unwrap();
    if !name(var) {
        return Err(format!("invalid name {s}"));
    }
    let mut result = env
        .get(var)
        .cloned()
        .unwrap_or_else(|| format!("&state[{var:?}]"));
    for field in fields {
        if !name(field) {
            return Err(format!("invalid expression {s}"));
        }
        result = format!("&({result})[{field:?}]");
    }
    Ok(result)
}
fn quoted(s: &str) -> bool {
    s.len() >= 2
        && ((s.starts_with('"') && s.ends_with('"')) || (s.starts_with('\'') && s.ends_with('\'')))
}
fn string(s: &str, env: &Env) -> R<String> {
    let mut expr = String::from("String::new()");
    let mut literal = String::new();
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        match c {
            '\\' => literal.push(chars.next().ok_or("unfinished escape")?),
            '{' => {
                if !literal.is_empty() {
                    expr += &format!("+{literal:?}");
                    literal.clear();
                }
                let mut prop = String::new();
                loop {
                    let c = chars.next().ok_or("missing }")?;
                    if c == '}' {
                        break;
                    }
                    prop.push(c);
                }
                let value = path(&prop, env)?;
                if expr == "String::new()" && chars.as_str().is_empty() {
                    return Ok(format!("text({value})"));
                }
                expr += &format!("+&text({value})");
            }
            _ => literal.push(c),
        }
    }
    if !literal.is_empty() {
        expr += &format!("+{literal:?}");
    }
    Ok(expr)
}

// Split only at the top level, respecting quoted strings and event arguments.
fn split(s: &str, by: char) -> R<Vec<&str>> {
    let mut out = vec![];
    let (mut depth, mut quote, mut start) = (0, None, 0);
    for (i, c) in s.char_indices() {
        if let Some(q) = quote {
            if c == q {
                quote = None
            }
            continue;
        }
        match c {
            '"' | '\'' => quote = Some(c),
            '(' => depth += 1,
            ')' => depth -= 1,
            _ if c == by && depth == 0 => {
                if i > start {
                    out.push(&s[start..i])
                }
                start = i + 1;
            }
            _ => (),
        }
        if depth < 0 {
            return Err("unexpected )".into());
        }
    }
    if depth != 0 || quote.is_some() {
        return Err("unclosed argument".into());
    }
    if start < s.len() {
        out.push(&s[start..])
    }
    Ok(out)
}

fn binding(s: &str, env: &Env) -> R<String> {
    if quoted(s) {
        return string(&s[1..s.len() - 1], env);
    }
    if let Ok(n) = s.parse::<i64>() {
        return Ok(n.to_string());
    }
    if matches!(s, "true" | "false") {
        return Ok(s.to_owned());
    }
    path(s, env)
}
fn attrs(s: &str, env: &Env) -> R<String> {
    let mut result = String::new();
    for token in split(s, ' ')? {
        let (key, v) = token.split_once('=').unwrap_or((token, ""));
        if let Some(event) = key.strip_prefix('@') {
            let mut pieces = event.split('.');
            let kind = pieces.next().unwrap();
            if !name(kind) {
                return Err("invalid event".into());
            }
            let (id, params) = if let Some((id, args)) = v.split_once('(') {
                let args = split(args.strip_suffix(')').ok_or("event missing )")?, ',')?;
                let values = args
                    .iter()
                    .map(|arg| binding(arg.trim(), env))
                    .collect::<R<Vec<_>>>()?;
                (
                    id,
                    match values.len() {
                        0 => "null".into(),
                        1 => values[0].clone(),
                        _ => format!("[{}]", values.join(",")),
                    },
                )
            } else {
                (v, "null".into())
            };
            if !id.split('.').all(name) {
                return Err(format!("invalid message {id}"));
            }
            let modifiers = pieces.collect::<Vec<_>>();
            if modifiers.iter().any(|m| !matches!(*m, "prevent" | "stop")) {
                return Err("unsupported event modifier".into());
            }
            result += &format!(
                "n.attr(\"data-pv-{kind}\",json!([String::from(messages)+{id:?},{params},{modifiers:?}]).to_string());"
            );
        } else if let Some(class) = key.strip_prefix("class:") {
            if !name(class) {
                return Err("invalid class".into());
            }
            result += &format!(
                "if truth({}){{n.attr(\"class\",{class:?}.into());}}\n",
                path(v, env)?
            );
        } else {
            if !name(key) || key.to_lowercase().starts_with("on") || key == "srcdoc" {
                return Err(format!("invalid attribute {key}"));
            }
            if v.is_empty() || quoted(v) {
                let val = if v.is_empty() {
                    "String::new()".into()
                } else {
                    binding(v, env)?
                };
                result += &format!("n.attr({key:?},{val});");
            } else {
                let expr = v
                    .strip_prefix('{')
                    .and_then(|v| v.strip_suffix('}'))
                    .unwrap_or(v);
                result += &format!("n.bind({key:?},{});", path(expr, env)?);
            }
        }
    }
    Ok(result)
}

fn element(s: &str, env: &Env) -> R<(String, String, String)> {
    let at = s.find([' ', '(']).unwrap_or(s.len());
    let mut head = &s[..at];
    let mut rest = &s[at..];
    let mut attributes = String::new();
    let end = head.find(['.', '#']).unwrap_or(head.len());
    let tag = if end == 0 { "div" } else { &head[..end] };
    if !name(tag)
        || !tag.starts_with(|c: char| c.is_ascii_lowercase())
        || matches!(
            tag,
            "script" | "style" | "iframe" | "object" | "embed" | "base"
        )
    {
        return Err(format!("unsupported tag {tag}"));
    }
    head = &head[end..];
    while !head.is_empty() {
        let key = if head.starts_with('.') { "class" } else { "id" };
        head = &head[1..];
        let end = head.find(['.', '#']).unwrap_or(head.len());
        let value = &head[..end];
        if !name(value) {
            return Err("bad shorthand".into());
        }
        attributes += &format!("n.attr({key:?},{value:?}.into());");
        head = &head[end..];
    }
    if rest.starts_with('(') {
        let (mut depth, mut q, mut close) = (0, None, None);
        for (i, c) in rest.char_indices() {
            if let Some(quote) = q {
                if c == quote {
                    q = None
                }
                continue;
            }
            match c {
                '"' | '\'' => q = Some(c),
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 {
                        close = Some(i);
                        break;
                    }
                }
                _ => (),
            }
        }
        let close = close.ok_or("missing )")?;
        attributes += &attrs(&rest[1..close], env)?;
        rest = &rest[close + 1..];
    }
    Ok((tag.to_owned(), attributes, rest.trim_start().to_owned()))
}

// Named imports are resolved at build time. Dynamic embeds and outlets can
// choose only from the same registered templates. No module name becomes code.
fn embed(spec: &str, no: usize, env: &Env, out: &str, prefix: &str, imports: &Env) -> R<String> {
    let mut setup = String::new();
    if spec == "outlet" {
        setup += r#"let target=&state["outlet"];
           let view=target["view"].as_str().unwrap_or("");
           let local=target["name"].as_str().unwrap_or(view);
           let props=&target["state"];let address=format!("{messages}{local}.");"#;
    } else {
        let (head, args) = match spec.split_once('(') {
            None => (spec, ""),
            Some((h, a)) => (h, a.strip_suffix(')').ok_or("missing )")?),
        };
        let (source, local) = head.split_once('#').ok_or("expected +Component#name")?;
        if !name(local) {
            return Err("invalid instance name".into());
        }
        let view = if let Some(field) = source.strip_prefix('{').and_then(|s| s.strip_suffix('}')) {
            format!("V::as_str({}).unwrap_or(\"\")", path(field, env)?)
        } else {
            format!(
                "{:?}",
                imports
                    .get(source)
                    .ok_or_else(|| format!("unknown import {source}"))?
            )
        };
        setup += &format!(
            "let view={view};let local={local:?};let mut props=json!({{}});let mut address=format!(\"{{messages}}{{local}}.\");"
        );
        for token in split(args, ' ')? {
            if let Some(spread) = token.strip_prefix("...") {
                setup += &format!(
                    "if let Some(fields)=V::as_object({}){{props.as_object_mut().unwrap().extend(fields.clone());}}\n",
                    path(spread, env)?
                );
                continue;
            }
            let (key, value) = token.split_once('=').unwrap_or((token, "true"));
            if !name(key) {
                return Err("invalid property".into());
            }
            let value = value
                .strip_prefix('{')
                .and_then(|v| v.strip_suffix('}'))
                .unwrap_or(value);
            let expression = binding(value, env)?;
            if key == "key" {
                setup +=
                    &format!("address.push_str(&text(&json!({expression})));address.push('.');");
            } else {
                setup += &format!("props[{key:?}]=json!({expression});");
            }
        }
        setup += "let props=&props;";
    }
    Ok(format!(
        r#"{{
        {setup}
        for mut child in instance(view,props,&address,parents){{
            child.key=format!("{no}{{}}/{{}}:{{}}/{{}}:{{}}/{{}}",{prefix},view.len(),view,address.len(),address,child.key);
            {out}.push(child);
        }}
    }}"#
    ))
}

// Match labels are literal values or data paths, never Rust source.
fn match_string(s: &str) -> R<String> {
    let mut chars = s[1..s.len() - 1].chars();
    let mut literal = String::new();
    while let Some(c) = chars.next() {
        if c == '\\' {
            literal.push(match chars.next().ok_or("unfinished escape")? {
                'n' => '\n',
                't' => '\t',
                'r' => '\r',
                other => other,
            });
        } else if s.starts_with(c) {
            return Err("unexpected quote in match value".into());
        } else {
            literal.push(c);
        }
    }
    Ok(format!("{literal:?}"))
}

fn match_value(s: &str, env: &Env) -> R<String> {
    let s = s.trim();
    if quoted(s) {
        return Ok(format!("&V::from({})", match_string(s)?));
    }
    if matches!(s, "true" | "false" | "null") {
        return Ok(format!("&json!({s})"));
    }
    if let Ok(n) = s.parse::<i64>() {
        return Ok(format!("&V::from({n}i64)"));
    }
    path(s, env)
}

fn emit_match(
    subject: &str,
    cases: &[Line],
    env: &Env,
    out: &str,
    prefix: &str,
    imports: &Env,
) -> R<String> {
    let mut src = format!("match {subject} {{\n");
    let mut fallback = false;
    let mut pos = 0;
    while pos < cases.len() {
        let Line { no, s, level } = cases[pos];
        if fallback {
            return Err(format!("{no}: the _ case must be last"));
        }
        if level != cases[0].level {
            return Err(format!("{no}: unexpected case indentation"));
        }
        let start = pos + 1;
        pos = start;
        while pos < cases.len() && cases[pos].level > level {
            pos += 1;
        }
        if pos == start {
            return Err(format!("{no}: expected an indented case body"));
        }
        let label = s.strip_suffix(':').unwrap_or(s).trim();
        fallback = label == "_";
        if fallback {
            src += "_";
        } else if quoted(label) {
            // Compare borrowed strings without allocating a JSON value per case.
            let literal = match_string(label).map_err(|e| format!("{no}: {e}"))?;
            src += &format!("value if value.as_str() == Some({literal})");
        } else {
            let case = match_value(label, env).map_err(|e| format!("{no}: {e}"))?;
            src += &format!("value if value == {case}");
        }
        let body = emit(&cases[start..pos], env, out, prefix, imports)?;
        src += &format!(" => {{{body}}},\n");
    }
    if !fallback {
        src += "_ => {}\n";
    }
    Ok(src + "}\n")
}

fn emit(lines: &[Line], env: &Env, out: &str, prefix: &str, imports: &Env) -> R<String> {
    let mut src = String::new();
    let mut pos = 0;
    let mut branch = false;
    while pos < lines.len() {
        let Line { s, no, level } = lines[pos];
        if level != lines[0].level {
            return Err(format!("{no}: unexpected indentation"));
        }
        pos += 1;
        let start = pos;
        while pos < lines.len() && lines[pos].level > level {
            pos += 1
        }
        let children = &lines[start..pos];
        let err = |e: String| format!("{no}: {e}");
        let conditional = s.starts_with("if ") || s.starts_with("else if ") || s == "else";
        if conditional {
            if children.is_empty() {
                return Err(err("empty branch".into()));
            }
            if s.starts_with("else") && !branch {
                return Err(err("else without if".into()));
            }
            if s.starts_with("else") {
                src += "else ";
            }
            if s != "else" {
                let cond = s
                    .strip_prefix("else ")
                    .unwrap_or(s)
                    .strip_prefix("if ")
                    .unwrap();
                src += &format!("if truth({})", path(cond, env).map_err(err)?);
            }
            src += &format!("{{{}}}", emit(children, env, out, prefix, imports)?);
            src += "\n";
            branch = s != "else";
            continue;
        }
        branch = false;
        if s == "match" || s == "match:" {
            return Err(err("expected a value after match".into()));
        }
        if let Some(spec) = s.strip_prefix("match ") {
            if children.is_empty() {
                return Err(err("expected an indented match case".into()));
            }
            let subject = match_value(spec.strip_suffix(':').unwrap_or(spec), env).map_err(err)?;
            src += &emit_match(&subject, children, env, out, prefix, imports)?;
            continue;
        }
        if let Some(spec) = s.strip_prefix("for ") {
            let (vars, rest) = spec
                .split_once(" in ")
                .ok_or_else(|| err("expected for ... in ...".into()))?;
            let (rows, key) = rest
                .split_once(" key ")
                .map_or((rest, None), |(a, b)| (a, Some(b)));
            let names = vars.split(',').map(str::trim).collect::<Vec<_>>();
            if names.len() > 2 || !names.iter().copied().all(name) || children.is_empty() {
                return Err(err("invalid loop".into()));
            }
            let source = path(rows, env).map_err(err)?;
            let mut scope = env.clone();
            scope.insert(names[0].into(), format!("row{no}"));
            src += &format!("for (idx{no},row{no}) in list({source}).iter().enumerate(){{");
            if let Some(index) = names.get(1) {
                src += &format!("let num{no}=V::from(idx{no});");
                scope.insert(index.to_string(), format!("&num{no}"));
            }
            let key = if let Some(k) = key {
                format!("ToString::to_string({})", path(k, &scope).map_err(err)?)
            } else {
                format!("idx{no}.to_string()")
            };
            src += &format!(
                "let key{no}={key};let scope{no}=format!(\"{{}}/{{}}:{{}}\",{prefix},key{no}.len(),key{no});"
            );
            src += &emit(children, &scope, out, &format!("scope{no}"), imports)?;
            src += "}\n";
            continue;
        }
        if let Some(spec) = s.strip_prefix('+') {
            if !children.is_empty() {
                return Err(err("unexpected children under embed".into()));
            }
            src += &embed(spec, no, env, out, prefix, imports).map_err(err)?;
            continue;
        }
        let (tag, mut body, mut literal) = if s.starts_with('|') || s.starts_with('{') {
            (
                "span".into(),
                String::new(),
                s.trim_start_matches('|').trim_start().to_owned(),
            )
        } else {
            element(s, env).map_err(err)?
        };
        let mut inner = children;
        if !inner.is_empty()
            && inner
                .iter()
                .all(|l| l.s.starts_with('|') && l.level == children[0].level)
        {
            for l in inner {
                if !literal.is_empty() {
                    literal.push('\n')
                }
                literal.push_str(l.s[1..].trim_start());
            }
            inner = &[];
        }
        if !literal.is_empty() && !inner.is_empty() {
            body += &format!(
                "{{let mut label=Node::new(\"span\",\"label\".into());label.body={};n.children.push(label);}}",
                string(&literal, env).map_err(err)?
            );
            literal.clear();
        }
        if !literal.is_empty() {
            body += &format!("n.body={};", string(&literal, env).map_err(err)?);
        }
        if !inner.is_empty() {
            body += &emit(inner, env, "n.children", "\"\"", imports)?;
        }
        if tag == "table" {
            body += "n.group_table_rows();";
        }
        // Separate scope for each node. A child borrows the parent only on push.
        src += &format!(
            "{{let child={{let mut n=Node::new({tag:?},format!(\"{no}{{}}\",{prefix}));{body} n}};{out}.push(child);}}\n"
        );
    }
    Ok(src)
}

fn body(template: &str, templates: &BTreeMap<&str, &str>) -> R<(String, Option<String>)> {
    let mut lines = vec![];
    let mut imports = Env::new();
    for (i, raw) in template.lines().enumerate() {
        let s = raw.trim();
        if s.is_empty() || s.starts_with("//") {
            continue;
        }
        if raw.contains('\t') {
            return Err(format!("{}: use spaces to indent", i + 1));
        }
        if let Some(spec) = s.strip_prefix("import ") {
            let err = || format!("{}: expected import Name from \"./file.pavlus\"", i + 1);
            let (alias, file) = spec.split_once(" from ").ok_or_else(err)?;
            if !name(alias) || !quoted(file) || !lines.is_empty() {
                return Err(err());
            }
            let key = file[1..file.len() - 1]
                .strip_prefix("./")
                .and_then(|f| f.strip_suffix(".pavlus"))
                .ok_or_else(err)?;
            if !templates.contains_key(key) {
                return Err(format!("{}: missing template {key}", i + 1));
            }
            if imports.insert(alias.into(), key.into()).is_some() {
                return Err(format!("{}: duplicate import {alias}", i + 1));
            }
            continue;
        }
        lines.push(Line {
            no: i + 1,
            s,
            level: raw.len() - raw.trim_start().len(),
        });
    }
    Ok((
        emit(&lines, &Env::new(), "roots", "\"\"", &imports)?,
        keyed::generate(&lines),
    ))
}

pub fn compile(template: &str) -> R<String> {
    compile_bundle("main", &BTreeMap::from([("main", template)]))
}

/// Generate one Rust module with a closed registry of available child templates.
/// Keys are local file stems. The caller controls which files enter the bundle.
pub fn compile_bundle(entry: &str, templates: &BTreeMap<&str, &str>) -> R<String> {
    if !templates.contains_key(entry) {
        return Err(format!("unknown entry {entry}"));
    }
    let mut cases = String::new();
    let mut strategy = None;
    for (file, src) in templates {
        if !name(file) {
            return Err(format!("invalid template name {file}"));
        }
        let (code, direct) = body(src, templates).map_err(|e| format!("{file}.pavlus:{e}"))?;
        if *file == entry {
            strategy = direct;
        }
        cases += &format!("{file:?}=>{{{code}}},\n");
    }
    let strategy = strategy.as_deref().unwrap_or(keyed::GENERIC);
    Ok(format!(
        r#"
        {strategy}
        #[allow(unused_imports)] use pavlus_runtime::{{Node,V,truth,list,json,text}};
        #[allow(unused_mut,unused_variables,clippy::single_match)]
        fn instance(view:&str,state:&V,messages:&str,parents:&mut Vec<String>)->Vec<Node>{{
            let mut roots=vec![];
            if parents.iter().any(|name|name==view){{return roots;}}
            parents.push(view.into());
            match view{{ {cases} _=>{{}} }}
            parents.pop();
            roots
        }}
        pub fn render(state:&V)->Vec<Node>{{instance({entry:?},state,"",&mut vec![])}}
        pub fn diff(previous:&[Node],next:&[Node])->V{{V::Array(pavlus_runtime::diff(previous,next))}}
    "#
    ))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn existing_templates() {
        for name in ["static", "element", "text", "for", "if", "match", "names"] {
            let path = format!(
                "{}/../../client/src/compiler/__fixtures__/{name}.pavlus",
                env!("CARGO_MANIFEST_DIR")
            );
            compile(&std::fs::read_to_string(path).unwrap()).unwrap();
        }
    }
    #[test]
    fn diagnostics() {
        for src in [
            "p {missing",
            "div(@click=x",
            "p(onclick=bad)",
            "else\n  p x",
            "div\n  +Unknown#child",
            "for item in items",
            "match role",
            "match role\n  'guest'",
            "match role\n  _\n    p unknown\n  'guest'\n    p guest",
            "match role\n  call()\n    p computed",
        ] {
            assert!(compile(src).is_err(), "{src}");
        }
    }
}
