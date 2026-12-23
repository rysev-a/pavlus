use crate::model::*;
use Effect::*;
use anyhow::{Result, bail, ensure};
use serde_json::{Value as V, json};
const STAGES: [&str; 5] = ["New", "Qualified", "Proposal", "Won", "Lost"];
fn money(amount: i64) -> String {
    let mut s = amount.to_string();
    for at in (1..s.len()).rev().skip(2).step_by(3) {
        s.insert(at, ',');
    }
    format!("$ {s}")
}
fn deal(p: &Page, row: &V) -> V {
    let mut d = row.clone();
    let assigned = d["assigned"]
        .as_i64()
        .unwrap_or(d["owner"].as_i64().unwrap());
    d["rep"] = person(assigned);
    d["href"] = json!(format!("/crm/deal/{}", id(row)));
    d["price"] = json!(money(d["amount"].as_i64().unwrap()));
    d["tasks"] = json!(
        p.all("task")
            .filter(|r| r["parent"] == row["id"] && r["done"] != true)
            .count()
    );
    d
}
pub fn view(p: &Page) -> Result<V> {
    let mut v = json!({"title":"Sales · Pipeline","board":p.path=="/crm","contacts":p.path=="/crm/contacts","tasks":p.path=="/crm/tasks","new":p.path=="/crm/new","stages":STAGES});
    if let Some(key) = p.path.strip_prefix("/crm/deal/") {
        let d = deal(p, p.get("deal", key.parse()?)?);
        v["title"] = json!(format!("{} · Pipeline", s(&d, "title")));
        v["history"] = V::Array(
            p.rows
                .iter()
                .rev()
                .filter(|r| r["parent"] == d["id"])
                .map(|r| {
                    let mut n = r.clone();
                    n["task"] = json!(r["kind"] == "task");
                    n
                })
                .collect(),
        );
        v["choices"] = json!(STAGES.map(|name| json!({"name":name,"selected":d["stage"]==name})));
        v["deal"] = d;
        return Ok(v);
    }
    ensure!(
        matches!(
            p.path.as_str(),
            "/crm" | "/crm/contacts" | "/crm/new" | "/crm/tasks"
        ),
        "Page not found"
    );
    let deals = p
        .all("deal")
        .rev()
        .filter(|r| p.matches(r, &["company", "title", "contact", "email"]))
        .map(|r| deal(p, r))
        .collect::<Vec<_>>();
    let mut lanes = vec![];
    let mut open = 0;
    for stage in STAGES {
        let cards = deals
            .iter()
            .filter(|r| r["stage"] == stage)
            .collect::<Vec<_>>();
        let sum = cards
            .iter()
            .map(|r| r["amount"].as_i64().unwrap())
            .sum::<i64>();
        if stage == "Won" {
            v["won"] = json!(money(sum));
        } else if stage != "Lost" {
            open += sum;
        }
        lanes.push(json!({"stage":stage,"sum":money(sum),"count":cards.len(),"cards":cards}));
    }
    v["todo"] = V::Array(
        p.all("task")
            .rev()
            .filter_map(|task| {
                let d = deals.iter().find(|r| r["id"] == task["parent"])?;
                let mut t = task.clone();
                t["company"] = d["company"].clone();
                t["href"] = d["href"].clone();
                Some(t)
            })
            .collect(),
    );
    v["open"] = json!(money(open));
    v["count"] = json!(deals.len());
    v["deals"] = V::Array(deals);
    v["lanes"] = V::Array(lanes);
    Ok(v)
}
pub fn handle(p: &Page, m: Msg) -> Result<Vec<Effect>> {
    let key = m.key();
    let stage = m.field("stage");
    Ok(match m.id() {
        "create" => {
            let amount: i64 = m.input("amount", 10)?.parse()?;
            let rep: i64 = m.field("assigned").parse()?;
            ensure!(
                (1..=6).contains(&rep) && amount >= 0 && STAGES.contains(&stage),
                "Check deal details"
            );
            vec![
                Add(
                    "deal",
                    json!({"title":m.input("title",100)?,"contact":m.input("contact",100)?,"email":m.input("email",180)?,"company":m.input("company",120)?,"amount":amount,"stage":stage,"assigned":rep}),
                ),
                Go("/crm/deal/$id".into()),
            ]
        }
        "move" => {
            ensure!(STAGES.contains(&stage), "Bad stage");
            let mut d = p.get("deal", key)?.clone();
            if d["stage"] == stage {
                return Ok(vec![]);
            }
            let log = format!("{} → {stage}", s(&d, "stage"));
            d["stage"] = json!(stage);
            vec![Save(d), Add("stage", json!({"body":log,"parent":key}))]
        }
        "note" => {
            p.get("deal", key)?;
            let kind = if m.field("kind") == "task" {
                "task"
            } else {
                "note"
            };
            vec![Add(
                kind,
                json!({"body":m.input("body",1500)?,"parent":key}),
            )]
        }
        "complete" => {
            let mut t = p.get("task", key)?.clone();
            t["done"] = json!(t["done"] != true);
            vec![Save(t)]
        }
        _ => bail!("Unknown action"),
    })
}
