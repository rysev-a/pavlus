use crate::model::*;
use Effect::{Add, Go, Save};
use anyhow::{Result, bail, ensure};
use serde_json::{Value as V, json};
use std::{
    fs,
    io::Write,
    process::{Command, Stdio},
};

pub fn dir() -> String {
    std::env::var("PAVLUS_DATA").unwrap_or("data".into())
}
fn repo() -> String {
    format!("{}/harbor.git", dir())
}

const FILES: [&str; 4] = ["README.md", "index.html", "style.css", "app.js"];
const README: &str = "# Harbor\n\nA tide journal for the coast.\n";
pub enum Git {
    Branch(String, String, String, String, i64),
    Merge(String, i64),
}

// Only use a private, bare demo repository. Git never checks out or executes
// user content. File names, branch names and object paths are server controlled.
fn git(args: &[&str], input: &str, who: i64) -> Result<String> {
    let name = PEOPLE[(who - 1) as usize].0;
    let mut child = Command::new("git")
        .current_dir(repo())
        .env_clear()
        .env("PATH", std::env::var("PATH")?)
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_AUTHOR_NAME", name)
        .env("GIT_COMMITTER_NAME", name)
        .env("GIT_AUTHOR_EMAIL", "demo@forge.example")
        .env("GIT_COMMITTER_EMAIL", "demo@forge.example")
        .args(["-c", "core.hooksPath=/dev/null"])
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    child.stdin.take().unwrap().write_all(input.as_bytes())?;
    let output = child.wait_with_output()?;
    ensure!(
        output.status.success(),
        "Git operation failed. Check for conflicting changes."
    );
    Ok(String::from_utf8(output.stdout)?)
}
fn head(branch: &str) -> Result<String> {
    Ok(git(&["rev-parse", "--verify", branch], "", 1)?
        .trim()
        .into())
}
fn blob(file: &str) -> Result<String> {
    ensure!(FILES.contains(&file), "Unknown file");
    git(&["show", &format!("main:{file}")], "", 1)
}
fn commit(
    branch: &str,
    files: Vec<(&str, String)>,
    parents: &[String],
    title: &str,
    who: i64,
) -> Result<()> {
    let mut tree = String::new();
    for (name, data) in files {
        let hash = git(&["hash-object", "-w", "--stdin"], &data, who)?;
        tree += &format!("100644 blob {}\t{name}\n", hash.trim());
    }
    let tree = git(&["mktree"], &tree, who)?;
    make_ref(branch, tree.trim(), parents, title, who)
}
fn make_ref(branch: &str, tree: &str, parents: &[String], title: &str, who: i64) -> Result<()> {
    let mut args = vec!["commit-tree", tree];
    for p in parents {
        args.extend(["-p", p.as_str()]);
    }
    let id = git(&args, title, who)?;
    let previous = if branch == "main" && !parents.is_empty() {
        parents[0].as_str()
    } else {
        ""
    };
    git(
        &[
            "update-ref",
            &format!("refs/heads/{branch}"),
            id.trim(),
            previous,
        ],
        "",
        who,
    )?;
    Ok(())
}
pub fn perform(action: Git) -> Result<()> {
    match action {
        Git::Branch(branch, file, content, title, who) => {
            ensure!(FILES.contains(&file.as_str()), "Unknown file");
            let mut files = vec![];
            for name in FILES {
                files.push((
                    name,
                    if name == file {
                        content.clone()
                    } else {
                        blob(name)?
                    },
                ));
            }
            commit(&branch, files, &[head("main")?], &title, who)
        }
        Git::Merge(branch, who) => {
            let parents = [head("main")?, head(&branch)?];
            let tree = git(
                &["merge-tree", "--write-tree", &parents[0], &parents[1]],
                "",
                who,
            )?;
            make_ref(
                "main",
                tree.trim(),
                &parents,
                &format!("Merge {branch}"),
                who,
            )
        }
    }
}
pub fn init() -> Result<()> {
    if std::path::Path::new(&repo()).join("HEAD").exists() {
        return Ok(());
    }
    fs::create_dir_all(repo())?;
    git(&["init", "--bare", "--initial-branch=main"], "", 1)?;
    commit(
        "main",
        vec![
            ("README.md", README.into()),
            (
                "index.html",
                "<!doctype html>\n<title>Harbor</title>\n<main>Notes from the coast</main>\n"
                    .into(),
            ),
            (
                "style.css",
                "body {\n  color: #042d35;\n  background: #e7f4f4;\n}\n".into(),
            ),
            ("app.js", "export const title = 'Harbor';\n".into()),
        ],
        &[],
        "Start the tide journal",
        1,
    )?;
    perform(Git::Branch(
        "docs-quickstart".into(),
        "README.md".into(),
        format!("{README}\n## Quick start\n\nOpen index.html in your browser.\n"),
        "Add a getting started section".into(),
        2,
    ))
}
fn card(p: &Page, row: &V) -> V {
    let mut r = row.clone();
    let mr = r["kind"] == "mr";
    r["mr"] = json!(mr);
    r["href"] = json!(format!(
        "/forge/{}/{}",
        if mr { "merges" } else { "issues" },
        id(row)
    ));
    r["status"] = json!(if r["merged"] == true {
        "Merged"
    } else if r["closed"] == true {
        "Closed"
    } else {
        "Open"
    });
    r["notes"] = json!(p.all("note").filter(|c| c["parent"] == row["id"]).count());
    r["assignee"] = person(r["assignee"].as_i64().unwrap_or(p.me));
    r
}
pub fn view(p: &Page) -> Result<V> {
    let code = p.path == "/forge" || p.path.starts_with("/forge/file/");
    let mut v = json!({"title":"Harbor · Forge","code":code,"issues":p.path.starts_with("/forge/issues"),"merges":p.path.starts_with("/forge/merges"),"commits":p.path=="/forge/commits"});
    if code {
        let file = p.path.strip_prefix("/forge/file/").unwrap_or("README.md");
        v["files"] = json!(FILES.map(
            |name| json!({"name":name,"href":format!("/forge/file/{name}"),"active":name==file})
        ));
        v["file"] = json!(file);
        v["content"] = json!(blob(file)?);
        v["rev"] = json!(&head("main")?[..8]);
        v["edit"] = json!(format!("/forge/edit/{file}"));
    } else if let Some(file) = p.path.strip_prefix("/forge/edit/") {
        v["editing"] = json!(file);
        v["content"] = json!(blob(file)?);
    } else if v["commits"] == true {
        let log = git(&["log", "main", "--format=%h%x09%an%x09%s"], "", 1)?;
        v["history"]=V::Array(log.lines().filter_map(|line|{
            let mut fields=line.splitn(3,'\t');
            Some(json!({"rev":fields.next()?,"author":fields.next()?,"title":fields.next()?}))
        }).collect());
    } else if p.path == "/forge/issues/new" {
        v["new"] = json!(true);
    } else if v["merges"] == true || v["issues"] == true {
        let kind = if v["merges"] == true { "mr" } else { "issue" };
        if let Some((_, key)) = p.path.strip_prefix("/forge/").unwrap().split_once('/') {
            let item = card(p, p.get(kind, key.parse()?)?);
            v["title"] = json!(format!("{} · Harbor", s(&item, "title")));
            if kind == "mr" {
                let b = s(&item, "branch");
                v["diff"] = json!(git(
                    &["diff", "--no-ext-diff", &format!("{b}^"), b, "--"],
                    "",
                    1
                )?);
            }
            v["notes"] = V::Array(
                p.all("note")
                    .filter(|r| r["parent"] == item["id"])
                    .cloned()
                    .collect(),
            );
            v["item"] = item;
        } else {
            let items = p
                .all(kind)
                .rev()
                .filter(|r| p.matches(r, &["title", "body", "label"]))
                .map(|r| card(p, r))
                .collect::<Vec<_>>();
            v["empty"] = json!(items.is_empty());
            v["items"] = V::Array(items);
        }
    } else {
        bail!("Not found")
    }
    Ok(v)
}
pub fn handle(p: &Page, m: Msg) -> Result<Vec<Effect>> {
    let k = m.key();
    Ok(match m.id() {
        "issue" => {
            let rep: i64 = m.field("assignee").parse()?;
            ensure!((1..=6).contains(&rep), "Invalid assignee");
            vec![
                Add(
                    "issue",
                    json!({"title":m.input("title",150)?,"body":m.input("body",4000)?,"label":m.input("label",30)?,"assignee":rep}),
                ),
                Go("/forge/issues/$id".into()),
            ]
        }
        "commit" => {
            let file = p
                .path
                .strip_prefix("/forge/edit/")
                .ok_or_else(|| anyhow::anyhow!("Open a file"))?;
            let title = m.input("title", 120)?;
            let body = s(&m.0["payload"]["fields"], "content");
            ensure!(
                body.len() <= 32000 && !body.contains('\0'),
                "Check file size"
            );
            let branch = format!("patch-{}", p.all("mr").count() + 1);
            vec![
                Effect::Git(Git::Branch(
                    branch.clone(),
                    file.into(),
                    body.into(),
                    title.into(),
                    p.me,
                )),
                Add(
                    "mr",
                    json!({"title":title,"file":file,"body":format!("Update {file}"),"branch":branch}),
                ),
                Go("/forge/merges/$id".into()),
            ]
        }
        "comment" => {
            ensure!(
                p.get("issue", k).is_ok() || p.get("mr", k).is_ok(),
                "Not found"
            );
            vec![Add(
                "note",
                json!({"parent":k,"body":m.input("body",5000)?}),
            )]
        }
        "close" => {
            let mut r = p.get("issue", k)?.clone();
            r["closed"] = json!(r["closed"] != true);
            vec![Save(r)]
        }
        "merge" => {
            let mut r = p.get("mr", k)?.clone();
            ensure!(r["merged"] != true, "Already merged");
            r["merged"] = json!(true);
            vec![
                Effect::Git(Git::Merge(s(&r, "branch").into(), p.me)),
                Save(r),
            ]
        }
        _ => bail!("Unknown action"),
    })
}
