use crate::model::*;
use Effect::*;
use anyhow::{Result, bail, ensure};
use serde_json::{Value as V, json};

fn other(v: &V, me: i64) -> i64 {
    if v["owner"] == me {
        v["other"].as_i64().unwrap_or(0)
    } else if v["other"] == me {
        v["owner"].as_i64().unwrap_or(0)
    } else {
        0
    }
}
fn friend(p: &Page, who: i64) -> Option<&V> {
    p.all("friend").find(|f| other(f, p.me) == who)
}
fn profile(p: &Page, n: i64) -> V {
    let mut u = person(n);
    let rel = friend(p, n);
    let state = if rel.is_some_and(|r| r["accepted"] == true) {
        "Friends"
    } else if rel.is_some_and(|r| p.mine(r)) {
        "Requested"
    } else if rel.is_some() {
        "Accept"
    } else {
        "Add friend"
    };
    u["self"] = json!(n == p.me);
    u["rel"] = json!(state);
    u["friends"] = json!(state == "Friends");
    u["chat"] = json!(format!("/orbit/messages/{n}"));
    u["online"] = json!(p.online.contains(&n));
    let info = p.all("bio").find(|r| r["owner"] == n);
    u["bio"] = json!(info.map(|v| s(v, "body")).unwrap_or(
        [
            "Designer and weekend cyclist in Portland.",
            "I follow the light. Seattle, WA.",
            "Field recordings and Sunday radio.",
            "Small magazines about wild places.",
            "Film photographer, learning to surf.",
            "Building places to read and work."
        ][(n - 1) as usize]
    ));
    u
}
const PHOTOS: [&str; 8] = [
    "lake", "bike", "forest", "studio", "city", "coffee", "coast", "stars",
];
pub fn view(p: &Page) -> Result<V> {
    let people: Vec<_> = (1..=6)
        .filter(|n| *n != p.me)
        .map(|n| profile(p, n))
        .collect();
    let mut v = json!({"title":"Orbit · Feed","people":people,"feed":p.path=="/orbit","saved":p.path=="/orbit/saved","friends":p.path=="/orbit/people","messages":p.path.starts_with("/orbit/messages"),"photos":PHOTOS});
    let mut profile_id = 0;
    match p.path.as_str() {
        "/orbit" | "/orbit/saved" => (),
        "/orbit/people" => {
            v["title"] = json!("Orbit · People");
            return Ok(v);
        }
        "/orbit/messages" => {
            v["title"] = json!("Orbit · Messages");
            return Ok(v);
        }
        path if path.starts_with("/orbit/messages/") => {
            let n = path[16..].parse()?;
            ensure!((1..=6).contains(&n) && n != p.me, "Not found");
            v["chat"] = profile(p, n);
            v["title"] = json!(format!("Orbit · {}", s(&v["chat"], "name")));
            v["letters"] = V::Array(
                p.all("dm")
                    .filter(|r| other(r, p.me) == n)
                    .cloned()
                    .collect(),
            );
            return Ok(v);
        }
        path if path.starts_with("/orbit/u/") => {
            profile_id = path[9..].parse()?;
            ensure!((1..=6).contains(&profile_id), "Unknown user");
            v["user"] = profile(p, profile_id);
            v["title"] = json!(format!("{} · Orbit", s(&v["user"], "name")));
        }
        _ => bail!("Not found"),
    }
    let mut posts = vec![];
    for post in p.all("post").rev() {
        if profile_id > 0 && post["owner"] != profile_id {
            continue;
        }
        let mut r = post.clone();
        let comments: Vec<_> = p
            .all("comment")
            .filter(|c| c["parent"] == post["id"])
            .cloned()
            .collect();
        if !p.matches(post, &["body"])
            && !p.matches(&post["author"], &["name"])
            && !comments.iter().any(|c| p.matches(c, &["body"]))
        {
            continue;
        }
        let saved = marked(post, "saved", p.me);
        if v["saved"] == true && !saved {
            continue;
        }
        r["saved"] = json!(saved);
        r["liked"] = json!(marked(post, "likes", p.me));
        r["likes"] = json!(total(post, "likes"));
        r["comments"] = json!(comments);
        r["count"] = json!(comments.len());
        posts.push(r);
    }
    if !p.q.is_empty() {
        v["results"] = V::Array(
            people
                .iter()
                .filter(|u| p.matches(u, &["name", "bio"]))
                .cloned()
                .collect(),
        );
    }
    v["write"] = json!(p.q.is_empty() && (p.path == "/orbit" || profile_id == p.me));
    v["empty"] = json!(posts.is_empty());
    v["posts"] = V::Array(posts);
    Ok(v)
}
pub fn handle(p: &Page, m: Msg) -> Result<Vec<Effect>> {
    let key = m.key();
    Ok(match m.id() {
        "publish" => {
            let photo = m.field("photo");
            ensure!(photo.is_empty() || PHOTOS.contains(&photo), "Unknown photo");
            vec![Add(
                "post",
                json!({"body":m.input("body",4000)?,"photo":photo}),
            )]
        }
        "like" | "save" => vec![toggle(
            p.get("post", key)?,
            if m.id() == "like" { "likes" } else { "saved" },
            p.me,
        )],
        "comment" => {
            p.get("post", key)?;
            vec![Add(
                "comment",
                json!({"parent":key,"body":m.input("body",2000)?}),
            )]
        }
        "bio" => {
            let text = m.input("body", 200)?;
            if let Some(r) = p.all("bio").find(|r| p.mine(r)) {
                let mut n = r.clone();
                n["body"] = json!(text);
                vec![Save(n)]
            } else {
                vec![Add("bio", json!({"body":text}))]
            }
        }
        "connect" | "send" => {
            ensure!((1..=6).contains(&key) && key != p.me, "Invalid user");
            if m.id() == "send" {
                vec![Add("dm", json!({"other":key,"body":m.input("body",4000)?}))]
            } else if let Some(f) = friend(p, key) {
                ensure!(!p.mine(f) && f["accepted"] != true, "Request already sent");
                let mut n = f.clone();
                n["accepted"] = json!(true);
                vec![Save(n)]
            } else {
                vec![Add("friend", json!({"other":key,"accepted":false}))]
            }
        }
        _ => bail!("Unknown action"),
    })
}
