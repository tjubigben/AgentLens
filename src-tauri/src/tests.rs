use super::*;
use std::fs;
use tempfile::tempdir;
fn rule(dir: &Path, body: &str) -> String {
    fs::create_dir_all(dir).unwrap();
    let p = dir.join("AGENTS.md");
    fs::write(&p, body).unwrap();
    p.to_str().unwrap().to_string()
}
#[test]
fn persists_selection_and_removal() {
    let d = tempdir().unwrap();
    let h = d.path().canonicalize().unwrap();
    let db = h.join("db");
    let root = h.join("new");
    rule(&h.join(".codex"), "personal");
    rule(&root, "a");
    rule(&root.join("sub"), "b");
    rule(&root.join("node_modules"), "skip");
    let mut store = Store::open(h.clone(), &db).unwrap();
    let blank = store.load().unwrap();
    assert!(blank.files.is_empty() && blank.roots.is_empty() && !blank.personal_enabled);
    store.enable_personal(true).unwrap();
    assert_eq!(store.load().unwrap().files.len(), 1);
    let key = store.add(&root).unwrap();
    store.add(&root).unwrap();
    assert_eq!(store.load().unwrap().files.len(), 3);
    drop(store);
    let mut store = Store::open(h.clone(), &db).unwrap();
    assert_eq!(store.load().unwrap().files.len(), 3);
    store.hide(&key, true).unwrap();
    drop(store);
    let mut store = Store::open(h.clone(), &db).unwrap();
    let s = store.load().unwrap();
    assert_eq!(s.removed, vec![key.clone()]);
    assert_eq!(s.files.len(), 1);
    assert!(store
        .save(root.join("AGENTS.md").to_str().unwrap(), "a", "bad")
        .is_err());
    store.hide(&key, false).unwrap();
    assert_eq!(store.load().unwrap().files.len(), 3);
    assert!(store.add(&root.join("sub/empty")).is_err());
}
#[test]
fn conflict_history_restore_and_link() {
    let d = tempdir().unwrap();
    let h = d.path().canonicalize().unwrap();
    let root = h.join("new");
    let path = rule(&root, "one");
    let mut s = Store::open(h.clone(), &h.join("db")).unwrap();
    s.add(&root).unwrap();
    s.load().unwrap();
    s.save(&path, "one", "two").unwrap();
    let previous = s.history(&path).unwrap().remove(0);
    assert_eq!(previous.text, "one");
    s.save(&path, "two", &previous.text).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), "one");
    fs::write(&path, "external").unwrap();
    assert!(s.save(&path, "one", "bad").is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "external");
    assert_eq!(s.history(&path).unwrap().len(), 2);
    let other = h.join("other");
    fs::rename(&path, &other).unwrap();
    std::os::unix::fs::symlink(&other, &path).unwrap();
    assert!(s.save(&path, "external", "bad").is_err());
    assert_eq!(fs::read_to_string(other).unwrap(), "external");
}
#[test]
fn groups_linked_worktree() {
    let d = tempdir().unwrap();
    let h = d.path().canonicalize().unwrap();
    let main = h.join("projects/sample");
    let sub = h.join("worktrees/feature");
    let git = main.join(".git/worktrees/feat");
    fs::create_dir_all(&git).unwrap();
    rule(&main, "main");
    rule(&sub, "feat");
    rule(&sub.join("outputs/old/before"), "archived");
    fs::write(main.join(".git/HEAD"), "ref: refs/heads/main").unwrap();
    fs::write(sub.join(".git"), format!("gitdir: {}", git.display())).unwrap();
    fs::write(git.join("gitdir"), sub.join(".git").to_str().unwrap()).unwrap();
    fs::write(git.join("HEAD"), "ref: refs/heads/feat").unwrap();
    let mut s = Store::open(h.clone(), &h.join("db")).unwrap();
    assert!(s.load().unwrap().files.is_empty());
    s.add(&main).unwrap();
    s.add(&sub).unwrap();
    let v = s.load().unwrap();
    assert_eq!(v.files.len(), 2);
    assert!(v.files.iter().all(|f| f.key == main.to_str().unwrap()));
    assert!(v.files.iter().any(|f| f.branch == "feat"));
    s.hide(main.to_str().unwrap(), true).unwrap();
    assert!(s.load().unwrap().files.is_empty());
}

#[test]
fn external_changes_and_atomic_saves_are_visible() {
    use std::sync::mpsc;
    use std::time::Duration;
    let dir = tempdir().unwrap();
    let root = dir.path().canonicalize().unwrap();
    let project = root.join("project");
    let rule_path = rule(&project, "old");
    let mut store = Store::open(root.clone(), &root.join("db")).unwrap();
    store.add(&project).unwrap();
    store.load().unwrap();
    let (tx, rx) = mpsc::channel();
    let mut watcher = notify::recommended_watcher(move |e: notify::Result<notify::Event>| {
        if e.is_ok_and(|v| v.paths.iter().any(|p| p.ends_with("AGENTS.md"))) {
            let _ = tx.send(());
        }
    })
    .unwrap();
    watcher.watch(&project, RecursiveMode::Recursive).unwrap();
    fs::write(&rule_path, "new").unwrap();
    rx.recv_timeout(Duration::from_secs(8)).unwrap();
    assert_eq!(store.load().unwrap().files[0].text, "new");
    assert!(store.save(&rule_path, "old", "stale").is_err());
    store.save(&rule_path, "new", "saved").unwrap();
    assert_eq!(store.load().unwrap().files[0].text, "saved");
}

#[test]
fn a_removed_child_is_not_rediscovered_by_its_parent() {
    let dir = tempdir().unwrap();
    let home = dir.path().canonicalize().unwrap();
    let root = home.join("proj");
    let sub = root.join("nested");
    rule(&root, "a");
    rule(&sub, "b");
    let mut db = Store::open(home.clone(), &home.join("db")).unwrap();
    db.add(&root).unwrap();
    let child = db.add(&sub).unwrap();
    assert_eq!(db.load().unwrap().files.len(), 2);
    db.hide(&child, true).unwrap();
    let docs = db.load().unwrap().files;
    assert_eq!(docs.len(), 1);
    assert_eq!(docs[0].text, "a");
}

#[test]
fn new_users_only_see_opted_in_folders() {
    let dir = tempdir().unwrap();
    let home = dir.path().canonicalize().unwrap();
    let db = home.join("db");
    let global = rule(&home.join(".codex"), "private");
    rule(&home.join(".codex/worktrees/feature"), "hidden");
    rule(&home.join("Documents/projects/sample"), "secret");
    let approved = home.join("sample");
    rule(&approved, "project");
    let mut s = Store::open(home.clone(), &db).unwrap();
    let blank = s.load().unwrap();
    assert!(
        blank.files.is_empty()
            && blank.roots.is_empty()
            && blank.projects.is_empty()
            && blank.removed.is_empty()
    );
    assert!(s.add(&home).is_err());
    assert!(s.add(&home.join(".codex")).is_err());
    s.add(&approved).unwrap();
    let selected = s.load().unwrap();
    assert_eq!(selected.files.len(), 1);
    assert_eq!(selected.files[0].text, "project");
    assert!(s.save(&global, "private", "oops").is_err());
    s.enable_personal(true).unwrap();
    drop(s);
    let mut s = Store::open(home.clone(), &db).unwrap();
    let personal = s.load().unwrap();
    assert!(personal.personal_enabled);
    assert_eq!(personal.files.len(), 2);
    s.enable_personal(false).unwrap();
    assert!(!s.load().unwrap().personal_enabled);
    assert!(s.save(&global, "private", "oops").is_err());
}
fn scan(store: &Store, paths: &[String], mask: u8) -> Vec<store::resources::Candidate> {
    store
        .scan(
            paths,
            mask,
            &std::sync::atomic::AtomicBool::new(false),
            |_, _| {},
        )
        .unwrap()
        .groups
}
#[test]
fn scoped_scan_import_and_upgrade() {
    let temp = tempdir().unwrap();
    let h = temp.path().canonicalize().unwrap();
    let db = h.join("old.db");
    let base = h.join("projects");
    let parent = base.join("one");
    let child = parent.join("two");
    fs::create_dir_all(parent.join(".git")).unwrap();
    fs::create_dir_all(child.join(".git")).unwrap();
    let a = rule(&parent, "one");
    let archive = parent.join("docs/outputs/old");
    rule(&archive, "not current");
    let archived_skill = archive.join(".agents/skills/demo");
    fs::create_dir_all(&archived_skill).unwrap();
    fs::write(archived_skill.join("SKILL.md"), "stale").unwrap();
    rule(&child, "two");
    rule(&base.join("node_modules/x"), "skip");
    let skill = parent.join(".agents/skills/demo");
    fs::create_dir_all(&skill).unwrap();
    fs::write(skill.join("SKILL.md"), "# Demo").unwrap();
    let mut s = Store::open(h.clone(), &db).unwrap();
    let path = s.scan_dir(&base).unwrap();
    let groups = scan(&s, &[path.clone()], 3);
    assert_eq!(groups.len(), 2);
    assert_eq!(groups.iter().map(|x| x.skills).sum::<usize>(), 1);
    assert!(s.load().unwrap().files.is_empty());
    assert!(s.import(&groups, &["other".into()]).is_err());
    let key = parent.to_string_lossy().into_owned();
    s.import(&groups, &[key.clone()]).unwrap();
    let active = s.load().unwrap();
    assert_eq!(active.files.len(), 1);
    assert_eq!(active.resources.len(), 1);
    assert!(s
        .save(
            skill.join("SKILL.md").to_str().unwrap(),
            "# Demo",
            "modified"
        )
        .is_err());
    s.save(&a, "one", "edited").unwrap();
    s.hide(&key, true).unwrap();
    drop(s);
    let mut s = Store::open(h.clone(), &db).unwrap();
    assert!(s.load().unwrap().resources.is_empty());
    assert!(scan(&s, &[path], 3)
        .iter()
        .any(|g| g.key == key && g.removed));
    s.hide(&key, false).unwrap();
    assert_eq!(s.load().unwrap().files.len(), 1);
    assert_eq!(s.history(&a).unwrap()[0].text, "one");
}
#[test]
fn sources_are_opt_in_and_credentials_stay_native() {
    let temp = tempdir().unwrap();
    let h = temp.path().canonicalize().unwrap();
    let p = h.join(".codex/config.toml");
    fs::create_dir_all(p.parent().unwrap()).unwrap();
    fs::write(&p,"[mcp_servers.local]\ncommand='SECRET'\nargs=['SECRET']\nenabled=false\n[mcp_servers.local.env]\nKEY='SECRET'\n[mcp_servers.docs]\nurl='https://SECRET'").unwrap();
    let mut store = Store::open(h.clone(), &h.join("db")).unwrap();
    let ids = vec!["mcp".to_owned()];
    let groups = scan(&store, &ids, 8);
    assert_eq!(groups[0].mcp, 2);
    assert!(store.load().unwrap().resources.is_empty());
    store.import(&groups, &ids).unwrap();
    let snapshot = store.load().unwrap();
    assert_eq!(snapshot.resources.len(), 2);
    assert!(snapshot.resources.iter().any(|r| r.enabled == Some(false)));
    assert!(!serde_json::to_string(&snapshot).unwrap().contains("SECRET"));
    assert!(store.save(p.to_str().unwrap(), "", "").is_err());
    fs::write(p, "[mcp_servers.LOCAL]\nurl=SECRET").unwrap();
    let broken = store.load().unwrap();
    assert!(!broken.warnings.is_empty());
    assert!(!serde_json::to_string(&broken).unwrap().contains("SECRET"));
}
#[test]
fn memory_edits_have_conflicts_history_and_bounds() {
    let dir = tempdir().unwrap();
    let h = dir.path().canonicalize().unwrap();
    let mut s = Store::open(h.clone(), &h.join("db")).unwrap();
    assert!(s.new_note("../bad", "a").is_err());
    let file = s.new_note("demo", "a").unwrap();
    assert!(s.new_note("demo", "b").is_err());
    assert_eq!(s.load().unwrap().resources.len(), 1);
    s.save(&file, "a", "b").unwrap();
    assert!(s.save(&file, "a", "stale").is_err());
    assert_eq!(s.history(&file).unwrap()[0].text, "a");
    let mem = h.join(".codex/memories");
    fs::create_dir_all(&mem).unwrap();
    fs::write(mem.join("MEMORY.md"), "private").unwrap();
    std::os::unix::fs::symlink(&file, mem.join("link.md")).unwrap();
    let ids = vec!["memory".to_owned()];
    let g = scan(&s, &ids, 4);
    assert_eq!(g[0].memory, 1);
    s.import(&g, &ids).unwrap();
    assert_eq!(s.load().unwrap().resources.len(), 2);
    s.disable_source("memory").unwrap();
    assert!(s
        .save(mem.join("MEMORY.md").to_str().unwrap(), "private", "new")
        .is_err());
    assert_eq!(s.load().unwrap().resources.len(), 1);
}
#[test]
fn cancel_and_skill_only_import() {
    let temp = tempdir().unwrap();
    let h = temp.path().canonicalize().unwrap();
    let d = h.join("demo");
    let mut s = Store::open(h.clone(), &h.join("db")).unwrap();
    let a = rule(&d, "private");
    let skills = d.join(".codex/skills/demo");
    fs::create_dir_all(&skills).unwrap();
    fs::write(skills.join("SKILL.md"), "# demo").unwrap();
    let key = s.scan_dir(&d).unwrap();
    let paths = vec![key.clone()];
    assert!(s
        .scan(
            &paths,
            3,
            &std::sync::atomic::AtomicBool::new(true),
            |_, _| {}
        )
        .is_err());
    let groups = scan(&s, &paths, 2);
    assert_eq!(groups.len(), 1);
    s.import(&groups, &paths).unwrap();
    let snap = s.load().unwrap();
    assert!(snap.files.is_empty());
    assert_eq!(snap.resources.len(), 1);
    assert!(s.save(&a, "private", "a").is_err());
}
#[test]
fn migrate_v02_with_saved_and_hidden_projects() {
    let data = tempdir().unwrap();
    let h = data.path().canonicalize().unwrap();
    let db = h.join("db");
    let visible = h.join("first");
    let hidden = h.join("other");
    let path = rule(&visible, "active");
    rule(&hidden, "hidden");
    let legacy = rusqlite::Connection::open(&db).unwrap();
    legacy.execute_batch("CREATE TABLE projects(root TEXT PRIMARY KEY,owner TEXT NOT NULL);
 CREATE TABLE hidden(owner TEXT PRIMARY KEY);
 CREATE TABLE settings(name TEXT PRIMARY KEY,value INTEGER NOT NULL);
 CREATE TABLE history(id INTEGER PRIMARY KEY,path TEXT NOT NULL,time INTEGER NOT NULL,body TEXT NOT NULL);
 INSERT INTO settings VALUES('personal',1);").unwrap();
    for p in [&visible, &hidden] {
        legacy
            .execute("INSERT INTO projects VALUES(?1,?1)", [p.to_str().unwrap()])
            .unwrap();
    }
    legacy
        .execute("INSERT INTO hidden VALUES(?1)", [hidden.to_str().unwrap()])
        .unwrap();
    legacy
        .execute("INSERT INTO history VALUES(1,?1,1000,'previous')", [&path])
        .unwrap();
    drop(legacy);
    let mut store = Store::open(h.clone(), &db).unwrap();
    let snap = store.load().unwrap();
    assert_eq!(snap.removed.len(), 1);
    assert!(snap.personal_enabled);
    assert_eq!(snap.files.len(), 1);
    assert_eq!(snap.files[0].path, path);
    assert_eq!(store.history(&path).unwrap()[0].text, "previous");
    let note = store.new_note("test note", "a").unwrap();
    store.load().unwrap();
    assert!(store.hide_memory(&path, true).is_err());
    store.hide_memory(&note, true).unwrap();
    assert!(store.save(&note, "a", "b").is_err());
    drop(store);
    let mut store = Store::open(h, &db).unwrap();
    let snap = store.load().unwrap();
    assert!(snap.resources.is_empty());
    assert_eq!(snap.hidden_memory.len(), 1);
    store.hide_memory(&note, false).unwrap();
    assert_eq!(store.load().unwrap().resources[0].text, "a");
}
#[test]
fn internal_memory_count_is_only_returned_on_explicit_scan() {
    let temp = tempdir().unwrap();
    let home = temp.path().canonicalize().unwrap();
    fs::create_dir_all(home.join(".codex")).unwrap();
    let db = rusqlite::Connection::open(home.join(".codex/memories_1.sqlite")).unwrap();
    db.execute_batch("CREATE TABLE stage1_outputs(raw_memory TEXT); INSERT INTO stage1_outputs VALUES('private-content');").unwrap();
    drop(db);
    let store = Store::open(home.clone(), &home.join("db")).unwrap();
    let flag = std::sync::atomic::AtomicBool::new(false);
    let selected = vec!["memory".to_owned()];
    assert!(store
        .scan(&selected, 1, &flag, |_, _| {})
        .unwrap()
        .memory_counts
        .is_empty());
    let scan = store.scan(&selected, 4, &flag, |_, _| {}).unwrap();
    assert_eq!(scan.memory_counts[0].1, 1);
    assert!(scan.groups.is_empty());
    assert!(!serde_json::to_string(&scan)
        .unwrap()
        .contains("private-content"));
}

#[test]
fn preview_paths_are_single_use_and_revalidated() {
    let temp = tempdir().unwrap();
    let h = temp.path().canonicalize().unwrap();
    let project = h.join("project");
    fs::create_dir_all(project.join(".git")).unwrap();
    let mut s = Store::open(h.clone(), &h.join("db")).unwrap();
    rule(&project, "before");
    let replaced = rule(&project.join("sub"), "sub");
    let gone = rule(&project.join("old"), "old");
    let key = s.scan_dir(&project).unwrap();
    let groups = scan(&s, std::slice::from_ref(&key), 3);
    assert_eq!(groups[0].rules, 3);
    assert!(serde_json::to_value(&groups).unwrap()[0]
        .get("paths")
        .is_none());
    rule(&project, "after");
    fs::remove_file(gone).unwrap();
    fs::remove_file(&replaced).unwrap();
    std::os::unix::fs::symlink(rule(&h.join("outside"), "outside"), &replaced).unwrap();
    rule(&project.join("new"), "new");
    s.import(&groups, &[key]).unwrap();
    let now = s.load().unwrap();
    assert_eq!(now.files.len(), 1);
    assert_eq!(now.files[0].text, "after");
    assert!(!s.allowed.contains(&replaced));
    assert_eq!(now.warnings.len(), 2);
    let next = s.load().unwrap();
    assert_eq!(next.files.len(), 2);
    assert!(next.files.iter().any(|d| d.text == "new"));
}
#[test]
fn partial_rescan_preserves_existing_types() {
    let temp = tempdir().unwrap();
    let h = temp.path().canonicalize().unwrap();
    let d = h.join("demo");
    let mut s = Store::open(h.clone(), &h.join("db")).unwrap();
    rule(&d, "rule");
    let skill = d.join(".agents/skills/demo");
    fs::create_dir_all(&skill).unwrap();
    fs::write(skill.join("SKILL.md"), "demo").unwrap();
    s.add(&d).unwrap();
    let initial = s.load().unwrap();
    assert_eq!((initial.files.len(), initial.resources.len()), (1, 1));
    let paths = vec![s.scan_dir(&d).unwrap()];
    for mask in [1, 2] {
        let groups = scan(&s, &paths, mask);
        s.import(&groups, &paths).unwrap();
        let loaded = s.load().unwrap();
        assert_eq!((loaded.files.len(), loaded.resources.len()), (1, 1));
    }
}
#[test]
fn overlap_scans_once_and_explicit_skipped_subtree_is_available() {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    let temp = tempdir().unwrap();
    let h = temp.path().canonicalize().unwrap();
    let d = h.join("code");
    let mut s = Store::open(h.clone(), &h.join("db")).unwrap();
    let sub = d.join("project");
    rule(&sub, "one");
    let skipped = d.join("build/demo");
    rule(&skipped, "two");
    let parent = s.scan_dir(&d).unwrap();
    let child = s.scan_dir(&sub).unwrap();
    let explicit = s.scan_dir(&skipped).unwrap();
    let count = AtomicUsize::new(0);
    let run = |paths: &[String]| {
        let groups = s
            .scan(paths, 1, &AtomicBool::new(false), |_, n| {
                count.store(n, Ordering::Relaxed);
            })
            .unwrap()
            .groups;
        (groups.len(), count.load(Ordering::Relaxed))
    };
    let single = run(std::slice::from_ref(&parent));
    assert_eq!(single.0, 1);
    assert_eq!(run(&[parent.clone(), child.clone()]), single);
    assert_eq!(run(&[parent, child, explicit]).0, 2);
}

#[test]
fn favorites_survive_hiding_and_restart_by_project_identity() {
    let dir = tempdir().unwrap();
    let home = dir.path().canonicalize().unwrap();
    let db = home.join("db");
    let mut store = Store::open(home.clone(), &db).unwrap();
    let mut keys = vec![];
    for repo in ["one/demo", "two/demo"] {
        let root = home.join(repo);
        rule(&root, "rule");
        keys.push(store.add(&root).unwrap());
    }
    store.set_favorite("unknown", true).unwrap();
    assert!(store.load().unwrap().favorites.is_empty());
    store.set_favorite(&keys[1], true).unwrap();
    store.hide(&keys[1], true).unwrap();
    drop(store);
    let mut store = Store::open(home.clone(), &db).unwrap();
    let hidden = store.load().unwrap();
    assert_eq!(hidden.favorites, vec![keys[1].clone()]);
    assert!(!hidden.projects.contains(&keys[1]));
    store.hide(&keys[1], false).unwrap();
    let visible = store.load().unwrap();
    assert_eq!(visible.projects.len(), 2);
    assert_eq!(visible.favorites, vec![keys[1].clone()]);
    store.set_favorite(&keys[1], false).unwrap();
    drop(store);
    assert!(Store::open(home, &db)
        .unwrap()
        .load()
        .unwrap()
        .favorites
        .is_empty());
}
