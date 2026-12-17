use anyhow::{Result, bail, ensure};
use rusqlite::{Connection, params};
use serde_json::{Value as V, json};
use std::collections::{BTreeSet, HashMap};
use std::time::Instant;

pub const PEOPLE: [(&str, &str); 6] = [
    ("Alex Reed", "alex"),
    ("Mira Lane", "mira"),
    ("Sam Rivera", "sam"),
    ("Ada Moore", "ada"),
    ("Finn Larsen", "finn"),
    ("Ivy Harris", "ivy"),
];
pub fn person(id: i64) -> V {
    let (name, photo) = PEOPLE
        .get((id - 1) as usize)
        .copied()
        .unwrap_or(("Guest", "sam"));
    json!({"id":id,"name":name,"photo":format!("/media/{photo}.jpg"),"profile":format!("/orbit/u/{id}")})
}
pub fn id(v: &V) -> i64 {
    v["id"].as_i64().unwrap_or(0)
}
pub fn s<'a>(v: &'a V, k: &str) -> &'a str {
    v[k].as_str().unwrap_or_default()
}
pub fn slug(title: &str) -> String {
    title
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|v| !v.is_empty())
        .take(10)
        .collect::<Vec<_>>()
        .join("-")
}
pub fn encoded(s: &str) -> String {
    form_urlencoded::byte_serialize(s.as_bytes()).collect()
}
pub struct Peer {
    pub app: String,
    pub url: String,
    pub who: i64,
    pub typing: Option<Instant>,
    pub quote: Option<i64>,
}
pub struct Db {
    pub conn: Connection,
    pub peers: HashMap<usize, Peer>,
}
pub struct Page {
    pub app: String,
    pub path: String,
    pub q: String,
    pub me: i64,
    pub rows: Vec<V>,
    pub hits: BTreeSet<i64>,
    pub online: Vec<i64>,
    pub typing: Vec<i64>,
    pub quote: Option<i64>,
}
impl Page {
    pub fn all<'a>(&'a self, kind: &'a str) -> impl DoubleEndedIterator<Item = &'a V> {
        self.rows.iter().filter(move |r| r["kind"] == kind)
    }
    pub fn get(&self, kind: &str, key: i64) -> Result<&V> {
        self.rows
            .iter()
            .find(|r| id(r) == key && r["kind"] == kind)
            .ok_or_else(|| anyhow::anyhow!("Not found"))
    }
    pub fn matches(&self, v: &V, fields: &[&str]) -> bool {
        self.q.is_empty()
            || fields
                .iter()
                .any(|k| s(v, k).to_lowercase().contains(&self.q.to_lowercase()))
    }
    pub fn mine(&self, v: &V) -> bool {
        v["owner"] == self.me
    }
    pub fn url(&self) -> String {
        if self.q.is_empty() {
            self.path.clone()
        } else {
            format!("{}?q={}", self.path, encoded(&self.q))
        }
    }
    pub fn users(&self) -> Vec<V> {
        (1..=6)
            .map(|who| {
                let mut p = person(who);
                p["online"] = json!(self.online.contains(&who));
                p["self"] = json!(who == self.me);
                p
            })
            .collect()
    }
}
pub struct Msg<'a>(pub &'a V);
impl Msg<'_> {
    pub fn id(&self) -> &str {
        s(self.0, "id")
    }
    pub fn key(&self) -> i64 {
        self.0["payload"]["key"].as_i64().unwrap_or(0)
    }
    pub fn field(&self, name: &str) -> &str {
        s(&self.0["payload"]["fields"], name).trim()
    }
    pub fn input(&self, key: &str, max: usize) -> Result<&str> {
        let value = self.field(key);
        ensure!(
            !value.is_empty() && value.chars().count() <= max && !value.contains('\0'),
            "Check {key} (1–{max} characters)"
        );
        Ok(value)
    }
}
pub enum Effect {
    Add(&'static str, V),
    Save(V),
    Go(String),
    Quote(Option<i64>),
    Git(crate::forge::Git),
}
pub fn toggle(row: &V, field: &str, me: i64) -> Effect {
    let mut next = row.clone();
    let mut ids = next[field].as_array().cloned().unwrap_or_default();
    if ids.contains(&json!(me)) {
        ids.retain(|v| v != &json!(me));
    } else {
        ids.push(json!(me));
    }
    next[field] = V::Array(ids);
    Effect::Save(next)
}
pub fn marked(row: &V, key: &str, me: i64) -> bool {
    row[key]
        .as_array()
        .is_some_and(|ids| ids.contains(&json!(me)))
}
pub fn total(row: &V, key: &str) -> usize {
    row[key].as_array().map_or(0, Vec::len)
}
pub fn area(path: &str) -> &'static str {
    match path.split('/').nth(1).unwrap_or("") {
        "orbit" => "orbit",
        "forge" => "forge",
        "crm" => "crm",
        _ => "nodum",
    }
}
pub fn normalize(url: &str) -> Result<(String, String)> {
    ensure!(
        url.starts_with('/')
            && !url.starts_with("//")
            && !url.contains(['\\', '#'])
            && url.len() < 2048,
        "Invalid path"
    );
    let (raw, args) = url.split_once('?').unwrap_or((url, ""));
    let path = percent_encoding::percent_decode_str(raw)
        .decode_utf8()?
        .to_string();
    ensure!(
        path.chars()
            .all(|c| c.is_alphanumeric() || "/-_.".contains(c))
            && !path.contains("//")
            && !path.contains(".."),
        "Invalid path"
    );
    let q = form_urlencoded::parse(args.as_bytes())
        .find(|(k, _)| k == "q")
        .map_or(String::new(), |(_, v)| v.trim().chars().take(100).collect());
    Ok((path, q))
}
impl Db {
    pub fn open(path: &str) -> Result<Self> {
        let mut conn = Connection::open(path)?;
        conn.execute_batch("PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY,app TEXT,kind TEXT,owner INTEGER,data TEXT,
              created TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
            CREATE INDEX IF NOT EXISTS by_app ON items(app,id);
            CREATE VIRTUAL TABLE IF NOT EXISTS history USING fts5(title,body,tag,context,attempt);
            CREATE TRIGGER IF NOT EXISTS new_entry AFTER INSERT ON items WHEN new.app='nodum' BEGIN
              INSERT INTO history(rowid,title,body,tag,context,attempt) VALUES(new.id,new.data->>'title',new.data->>'body',new.data->>'tag',new.data->>'context',new.data->>'attempt'); END;
            CREATE TRIGGER IF NOT EXISTS edit_entry AFTER UPDATE ON items WHEN new.app='nodum' BEGIN
              UPDATE history SET title=new.data->>'title',body=new.data->>'body',tag=new.data->>'tag',context=new.data->>'context',attempt=new.data->>'attempt' WHERE rowid=new.id; END;")?;
        let tx = conn.transaction()?;
        let seeds: V = serde_json::from_str(include_str!("../../seed.json"))?;
        for (area, rows) in seeds.as_object().unwrap() {
            if tx.query_row("SELECT count(*) FROM items WHERE app=?", [area], |r| {
                r.get::<_, usize>(0)
            })? != 0
            {
                continue;
            }
            for r in rows.as_array().unwrap() {
                tx.execute("INSERT INTO items(id,app,kind,owner,data,created) VALUES(?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%SZ','now',?))",
                 params![id(r),area,s(r,"kind"),r["owner"].as_i64(),r.to_string(),format!("-{} minutes",r["age"])])?;
            }
        }
        tx.commit()?;
        Ok(Self {
            conn,
            peers: HashMap::new(),
        })
    }
    pub fn load(&self, url: &str, me: i64) -> Result<Page> {
        let (path, q) = normalize(url)?;
        let app = area(&path);
        let mut query = self.conn.prepare_cached(
            "SELECT id,kind,owner,data,created FROM items WHERE app=? ORDER BY id",
        )?;
        let rows = query
            .query_map([app], |r| {
                let mut item: V = serde_json::from_str(&r.get::<_, String>(3)?).unwrap();
                let owner = r.get::<_, i64>(2)?;
                let created = r.get::<_, String>(4)?;
                item["id"] = json!(r.get::<_, i64>(0)?);
                item["kind"] = json!(r.get::<_, String>(1)?);
                item["owner"] = json!(owner);
                item["author"] = person(owner);
                item["mine"] = json!(owner == me);
                item["time"] = json!(format!("{} · {} UTC", &created[5..10], &created[11..16]));
                item["created"] = json!(created);
                Ok(item)
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut hits = BTreeSet::new();
        if app == "nodum" && !q.is_empty() {
            let terms = q
                .split(|c: char| !c.is_alphanumeric())
                .filter(|v| !v.is_empty())
                .map(|v| format!("\"{v}\"*"))
                .collect::<Vec<_>>()
                .join(" AND ");
            if !terms.is_empty() {
                let mut stmt = self
                    .conn
                    .prepare_cached("SELECT rowid FROM history WHERE history MATCH ?")?;
                for hit in stmt.query_map([terms], |row| row.get(0))? {
                    hits.insert(hit?);
                }
            }
        }
        let mut online = BTreeSet::new();
        let mut typing = BTreeSet::new();
        for p in self.peers.values().filter(|p| p.app == app) {
            online.insert(p.who);
            if p.url == path && p.who != me && p.typing.is_some_and(|t| t.elapsed().as_secs() < 4) {
                typing.insert(p.who);
            }
        }
        Ok(Page {
            quote: None,
            app: app.into(),
            path,
            q,
            me,
            rows,
            hits,
            online: online.into_iter().collect(),
            typing: typing.into_iter().collect(),
        })
    }
    pub fn apply(
        &mut self,
        session: usize,
        page: &Page,
        effects: Vec<Effect>,
    ) -> Result<Option<String>> {
        let mut url = None;
        let mut added = 0;
        let mut quote = None;
        let tx = self.conn.transaction()?;
        for e in effects {
            match e {
                Effect::Add(kind, v) => {
                    tx.execute(
                        "INSERT INTO items(app,kind,owner,data) VALUES(?,?,?,?)",
                        params![page.app, kind, page.me, v.to_string()],
                    )?;
                    added = tx.last_insert_rowid();
                }
                Effect::Save(mut v) => {
                    let key = id(&v);
                    for k in ["author", "mine", "created", "time", "id", "owner", "kind"] {
                        v.as_object_mut().unwrap().remove(k);
                    }
                    ensure!(
                        tx.execute(
                            "UPDATE items SET data=? WHERE app=? AND id=?",
                            params![v.to_string(), page.app, key]
                        )? == 1,
                        "Unknown record"
                    );
                }
                Effect::Go(target) => {
                    let target = target.replace("$id", &added.to_string());
                    if area(&target) != page.app {
                        bail!("Invalid destination")
                    }
                    url = Some(target);
                }
                Effect::Quote(key) => quote = Some(key),
                Effect::Git(action) => crate::forge::perform(action)?,
            }
        }
        tx.commit()?;
        if let Some(peer) = self.peers.get_mut(&session) {
            peer.typing = None;
            if let Some(value) = quote {
                peer.quote = value;
            }
        }
        Ok(url)
    }
}
