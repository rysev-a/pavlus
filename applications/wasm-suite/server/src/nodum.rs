use crate::model::*;
use Effect::*;
use anyhow::{Result, bail, ensure};
use serde_json::{Value as V, json};

pub fn link(t: &V) -> String {
    format!("/topic/{}-{}", id(t), slug(s(t, "title")))
}
fn current(p: &Page) -> Result<&V> {
    p.all("topic")
        .find(|t| link(t) == p.path)
        .ok_or_else(|| anyhow::anyhow!("Unknown topic"))
}
fn tag(v: &V) -> V {
    let name = s(v, "tag");
    json!({"label":name,"href":format!("/tag/{name}")})
}
pub fn view(p: &Page) -> Result<V> {
    let mut topics = p.all("topic").collect::<Vec<_>>();
    let mut threads: std::collections::BTreeMap<i64, Vec<&V>> = std::collections::BTreeMap::new();
    for reply in p.all("reply") {
        if let Some(key) = reply["topic"].as_i64() {
            threads.entry(key).or_default().push(reply);
        }
    }
    topics.sort_by_cached_key(|t| {
        std::cmp::Reverse(
            threads
                .get(&id(t))
                .and_then(|r| r.last())
                .map_or(id(t), |r| id(r)),
        )
    });
    let solved = topics.iter().filter(|t| !t["solution"].is_null()).count();
    let mut tags = std::collections::BTreeMap::new();
    for t in &topics {
        *tags.entry(s(t, "tag")).or_insert(0) += 1;
    }
    let labels:Vec<V>=tags.iter().map(|(name,n)|json!({"id":name,"n":n,"href":format!("/tag/{name}"),"active":p.path==format!("/tag/{name}")})).collect();
    let mut v = json!({"title":"Nodum · Public discussions","description":"Search practical questions, experiments and solutions from the community.","topics":topics.len(),"solved":solved,"tags":labels,"all":p.path=="/","only":p.path=="/solved","saved":p.path=="/saved","online":p.online.len(),"new":p.path=="/new"});
    if p.path == "/new" {
        v["title"] = json!("Ask a question · Nodum");
        return Ok(v);
    }
    if p.path.starts_with("/topic/") {
        let t = current(p)?;
        let mut replies = vec![];
        let mut sources = std::collections::BTreeMap::new();
        let mut who = std::collections::BTreeSet::from([t["owner"].as_i64().unwrap()]);
        for r in threads.remove(&id(t)).unwrap_or_default() {
            let mut item = r.clone();
            item.as_object_mut().unwrap().remove("votes");
            who.insert(r["owner"].as_i64().unwrap());
            let anchor = format!("reply-{}", id(r));
            item["anchor"] = json!(anchor);
            item["url"] = json!(format!("{}#{anchor}", link(t)));
            item["accepted"] = json!(t["solution"] == r["id"]);
            item["liked"] = json!(marked(r, "votes", p.me));
            item["score"] = json!(total(r, "votes"));
            if item["accepted"] == true {
                v["solution"] = item.clone();
            }
            if let Some(parent) = r["parent"].as_i64().and_then(|key| sources.get(&key)) {
                item["quote"] = V::clone(parent);
            }
            let excerpt = json!({"id":id(r),"name":r["author"]["name"],"body":s(r,"body").chars().take(140).collect::<String>(),"url":item["url"]});
            if p.quote == Some(id(r)) {
                v["quote"] = excerpt.clone();
            }
            sources.insert(id(r), excerpt);
            replies.push(item);
        }
        let people = who
            .into_iter()
            .map(|n| {
                let mut u = person(n);
                u["online"] = json!(p.online.contains(&n));
                u
            })
            .collect::<Vec<_>>();
        let names = p
            .typing
            .iter()
            .map(|n| person(*n)["name"].as_str().unwrap().to_string())
            .collect::<Vec<_>>();
        v["typing"] = json!(if names.is_empty() {
            String::new()
        } else {
            format!("{} typing…", names.join(", "))
        });
        v["topic"] = t.clone();
        v["topic"].as_object_mut().unwrap().remove("saved");
        v["participants"] = json!(people);
        v["replyCount"] = json!(replies.len());
        v["tag"] = tag(t);
        v["replies"] = json!(replies);
        v["bookmarked"] = json!(marked(t, "saved", p.me));
        v["title"] = json!(format!("{} · Nodum", s(t, "title")));
        v["description"] = json!(s(t, "body").chars().take(175).collect::<String>());
        return Ok(v);
    }
    let heading = match p.path.as_str() {
        "/" if !p.q.is_empty() => format!("Results for “{}”", p.q),
        "/" => "Latest discussions".into(),
        "/solved" => "Solved topics".into(),
        "/saved" => "Saved topics".into(),
        route if route.starts_with("/tag/") => format!("#{}", &route[5..]),
        _ => bail!("Not found"),
    };
    let mut items = vec![];
    for t in topics {
        if (p.path == "/solved" && t["solution"].is_null())
            || (p.path == "/saved" && !marked(t, "saved", p.me))
            || (p.path.starts_with("/tag/") && tag(t)["href"] != p.path)
        {
            continue;
        }
        let responses = threads.remove(&id(t)).unwrap_or_default();
        let hit = responses.iter().find(|r| p.hits.contains(&id(r)));
        if !p.q.is_empty() && !p.hits.contains(&id(t)) && hit.is_none() {
            continue;
        }
        let mut summary = t.clone();
        summary
            .as_object_mut()
            .unwrap()
            .retain(|k, _| !matches!(k.as_str(), "saved" | "context" | "attempt"));
        let show = hit.filter(|_| !p.q.is_empty() && !p.hits.contains(&id(t)));
        summary["href"] = json!(link(t));
        summary["label"] = tag(t);
        summary["count"] = json!(responses.len());
        summary["bookmarked"] = json!(marked(t, "saved", p.me));
        summary["latest"] = responses
            .last()
            .map_or_else(|| t["time"].clone(), |r| r["time"].clone());
        if let Some(reply) = show {
            summary["hit"] = json!(format!("{}#reply-{}", link(t), id(reply)));
            summary["body"] = reply["body"].clone();
        }
        summary["body"] = json!(s(&summary, "body").chars().take(240).collect::<String>());
        items.push(summary);
    }
    v["heading"] = json!(heading);
    v["empty"] = json!(items.is_empty());
    v["items"] = json!(items);
    Ok(v)
}

pub fn schema(v: &V) -> Option<V> {
    let t = v.get("topic")?;
    let comments=v["replies"].as_array()?.iter().map(|r|json!({"@type":"Comment","author":{"@type":"Person","name":r["author"]["name"]},"text":r["body"],"datePublished":r["created"],"url":r["url"]})).collect::<Vec<_>>();
    Some(
        json!({"@context":"https://schema.org","@type":"DiscussionForumPosting","headline":t["title"],"text":t["body"],"datePublished":t["created"],"author":{"@type":"Person","name":t["author"]["name"]},"keywords":t["tag"],"comment":comments}),
    )
}

pub fn handle(p: &Page, m: Msg) -> Result<Vec<Effect>> {
    Ok(match m.id() {
        "ask" => {
            let title = m.input("title", 140)?;
            let tag = slug(m.input("tag", 32)?);
            ensure!(
                !tag.is_empty() && !slug(title).is_empty(),
                "Use letters in the title and tag"
            );
            vec![
                Add(
                    "topic",
                    json!({"title":title,"tag":tag,"body":m.input("body",6000)?,"context":m.field("context"),"attempt":m.field("attempt")}),
                ),
                Go(format!("/topic/$id-{}", slug(title))),
            ]
        }
        "quote" | "reply" => {
            let topic = id(current(p)?);
            let parent = m.0["payload"]["key"].as_i64();
            if let Some(key) = parent {
                ensure!(
                    p.get("reply", key)?["topic"] == topic,
                    "This reply belongs to a different topic"
                );
            }
            if m.id() == "quote" {
                vec![Quote(parent)]
            } else {
                vec![
                    Add(
                        "reply",
                        json!({"topic":topic,"parent":parent,"body":m.input("body",6000)?}),
                    ),
                    Quote(None),
                ]
            }
        }
        "bookmark" => vec![toggle(p.get("topic", m.key())?, "saved", p.me)],
        "vote" | "accept" => {
            let r = p.get("reply", m.key())?;
            let t = current(p)?;
            ensure!(r["topic"] == t["id"], "Wrong topic");
            if m.id() == "vote" {
                vec![toggle(r, "votes", p.me)]
            } else {
                ensure!(p.mine(t), "Only the author can choose a solution");
                let mut a = t.clone();
                a["solution"] = if t["solution"] == r["id"] {
                    V::Null
                } else {
                    r["id"].clone()
                };
                vec![Save(a)]
            }
        }
        _ => bail!("Unknown action"),
    })
}

/// Export only allow-listed public fields. Saved topics, vote identities,
/// composer state and online presence are specific to the current session.
pub fn transcript(p: &Page, key: i64, origin: &str) -> Result<String> {
    ensure!(p.app == "nodum", "Expected a discussion");
    let topic = p.get("topic", key)?;
    let url = format!("{origin}{}", link(topic));
    let byline = |item: &V| format!("{} · {}", s(&item["author"], "name"), s(item, "created"));
    let mut out = format!(
        "{}\n{}\n{} · #{}\n\n{}\n",
        s(topic, "title"),
        url,
        byline(topic),
        s(topic, "tag"),
        s(topic, "body")
    );
    for (field, heading) in [("context", "Environment"), ("attempt", "Already tried")] {
        if !s(topic, field).is_empty() {
            out += &format!("\n{heading}\n{}\n", s(topic, field));
        }
    }
    if let Some(key) = topic["solution"].as_i64() {
        out += &format!("\nAccepted solution\n{url}#reply-{key}\n");
    }
    for reply in p.all("reply").filter(|item| item["topic"] == key) {
        let label = if topic["solution"] == reply["id"] {
            " · Accepted solution"
        } else {
            ""
        };
        out += &format!("\n{}{}\n{url}#reply-{}\n", byline(reply), label, id(reply));
        if let Some(parent) = reply["parent"].as_i64() {
            out += &format!("In reply to {url}#reply-{parent}\n");
        }
        out += &format!("{}\n", s(reply, "body"));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validate_topic_and_author() {
        let db = Db::open(":memory:").unwrap();
        let topic = link(db.load("/", 1).unwrap().get("topic", 6).unwrap());
        let visitor = db.load(&topic, 2).unwrap();
        assert!(handle(&visitor, Msg(&json!({"id":"accept","payload":{"key":21}}))).is_err());
        assert!(
            handle(
                &visitor,
                Msg(&json!({"id":"reply","payload":{"key":10,"fields":{"body":"Wrong topic"}}}))
            )
            .is_err()
        );
        assert!(handle(&visitor, Msg(&json!({"id":"quote","payload":{"key":21}}))).is_ok());
        let author = db.load(&topic, 1).unwrap();
        assert!(handle(&author, Msg(&json!({"id":"accept","payload":{"key":21}}))).is_ok());
        assert_eq!(
            transcript(&author, 6, "").unwrap(),
            transcript(&visitor, 6, "").unwrap()
        );
        assert!(transcript(&author, 21, "").is_err());
    }
}
