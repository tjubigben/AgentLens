#[path = "finder.rs"]
mod finder;
#[path = "resources.rs"]
pub mod resources;
use anyhow::{ensure, Context, Result};
use resources::{is_skill, Entry, Resource, Source, RULE, SKILL};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::Write,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use walkdir::WalkDir;

#[derive(Clone, Serialize, Debug)]
pub struct Doc {
    pub path: String,
    pub root: String,
    pub key: String,
    pub rel: String,
    pub branch: String,
    pub text: String,
    pub time: u64,
    pub personal: bool,
}
#[derive(Serialize)]
pub struct Snapshot {
    pub personal_enabled: bool,
    pub files: Vec<Doc>,
    pub resources: Vec<Resource>,
    pub sources: Vec<Source>,
    pub recent: Vec<Entry>,
    pub hidden_memory: Vec<String>,
    pub removed: Vec<String>,
    pub favorites: Vec<String>,
    pub warnings: Vec<String>,
    pub roots: Vec<String>,
    pub projects: BTreeSet<String>,
}
#[derive(Serialize)]
pub struct Version {
    pub id: i64,
    pub time: i64,
    pub text: String,
}
pub struct Store {
    pub db: Connection,
    home: PathBuf,
    notes: PathBuf,
    // Only the immediately following snapshot can reuse discovery. File content
    // and authorization are always rebuilt from the filesystem.
    pending: BTreeMap<String, Vec<PathBuf>>,
    pub allowed: BTreeSet<String>,
}
fn string(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}
fn millis(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}
fn is_rule(p: &Path) -> bool {
    matches!(
        p.file_name().and_then(|v| v.to_str()),
        Some("AGENTS.md" | "AGENTS.override.md")
    )
}
fn safe_file(path: &Path) -> Result<String> {
    ensure!(
        is_rule(path) && path.canonicalize()? == path,
        "路径变化或符号链接，已停止操作"
    );
    let meta = path.symlink_metadata()?;
    ensure!(
        meta.is_file() && meta.len() <= 4 * 1024 * 1024,
        "仅支持 4 MiB 以内的普通规则文件"
    );
    Ok(fs::read_to_string(path)?)
}
fn skip(p: &Path) -> bool {
    let name = p.file_name().unwrap_or_default().to_string_lossy();
    matches!(
        name.as_ref(),
        ".git"
            | "node_modules"
            | ".local"
            | ".next"
            | "vendor"
            | "dist"
            | "target"
            | "build"
            | "site-packages"
            | "__pycache__"
            | ".cache"
            | "Pods"
            | "DerivedData"
            | "outputs"
    ) || name.starts_with(".venv")
}
fn walk(
    base: &Path,
    warn: &mut Vec<String>,
    blocked: &BTreeSet<PathBuf>,
    mask: u8,
    cached: Option<Vec<PathBuf>>,
) -> Vec<PathBuf> {
    if base.canonicalize().ok().as_deref() != Some(base) {
        warn.push(format!("目录无法访问或路径已变化：{}", base.display()));
        return vec![];
    }
    if let Some(mut paths) = cached {
        paths.retain(|p| {
            p.starts_with(base)
                && !p
                    .ancestors()
                    .skip(1)
                    .take_while(|a| *a != base)
                    .any(|a| blocked.contains(a))
        });
        return paths;
    }
    finder::discover(
        base,
        blocked,
        mask,
        &std::sync::atomic::AtomicBool::new(false),
        |_| {},
        warn,
    )
    .0
}
fn git_root(path: &Path, limit: &Path) -> Option<PathBuf> {
    path.ancestors()
        .take_while(|p| p.starts_with(limit))
        .find(|p| p.join(".git").exists())
        .map(Path::to_path_buf)
}
fn small(path: &Path) -> Option<String> {
    let m = path.symlink_metadata().ok()?;
    if !m.is_file() || m.len() > 4096 {
        return None;
    }
    Some(fs::read_to_string(path).ok()?.trim().to_owned())
}
fn git_info(root: &Path) -> (String, String) {
    let mut owner = string(root);
    let mut dot = root.join(".git");
    if let Some(info) = small(&dot) {
        if let Some(raw) = info.strip_prefix("gitdir: ") {
            if let Ok(git) = root.join(raw).canonicalize() {
                if let Some(common) = git
                    .parent()
                    .filter(|p| p.ends_with("worktrees"))
                    .and_then(Path::parent)
                    .filter(|p| p.ends_with(".git"))
                {
                    if small(&git.join("gitdir")).as_deref() == dot.to_str() {
                        owner = string(common.parent().unwrap());
                        dot = git;
                    }
                }
            }
        }
    }
    let head = if dot.is_symlink() {
        None
    } else {
        small(&dot.join("HEAD"))
    };
    let branch = head
        .and_then(|s| {
            s.strip_prefix("ref: refs/heads/")
                .map(str::to_owned)
                .or_else(|| {
                    (s.len() >= 40 && s.chars().all(|c| c.is_ascii_hexdigit()))
                        .then(|| s[..9].to_owned())
                })
        })
        .unwrap_or_default();
    (owner, branch)
}
impl Store {
    pub fn open(home: PathBuf, path: &Path) -> Result<Self> {
        let db = Connection::open(path)?;
        db.execute_batch("CREATE TABLE IF NOT EXISTS settings(name TEXT PRIMARY KEY,value INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS projects(root TEXT PRIMARY KEY, owner TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS favorite_projects(owner TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS hidden(owner TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY,path TEXT NOT NULL,time INTEGER NOT NULL,body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS hidden_memory(path TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS project_types(root TEXT PRIMARY KEY, mask INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS scan_paths(path TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS excluded_roots(root TEXT PRIMARY KEY);
      CREATE INDEX IF NOT EXISTS by_file ON history(path,id);")?;
        Ok(Self {
            db,
            notes: path.parent().unwrap().join("notes"),
            home,
            pending: BTreeMap::new(),
            allowed: BTreeSet::new(),
        })
    }
    pub fn enable_personal(&mut self, enabled: bool) -> Result<()> {
        self.db.execute(
            "INSERT OR REPLACE INTO settings VALUES('personal',?1)",
            [enabled],
        )?;
        self.allowed.clear();
        Ok(())
    }
    pub fn add(&mut self, folder: &Path) -> Result<String> {
        let dir = folder.canonicalize()?;
        ensure!(
            dir.is_dir()
                && dir != self.home.join(".codex")
                && dir != self.home
                && dir.parent().is_some(),
            "请选择具体项目目录。个人规则请从侧栏单独启用。"
        );
        let mut warnings = vec![];
        let hits = walk(&dir, &mut warnings, &BTreeSet::new(), RULE | SKILL, None);
        let available = hits.iter().any(|p| {
            !p.strip_prefix(&dir)
                .is_ok_and(|rel| rel.starts_with("outputs"))
                && resources::document(p).is_ok()
        });
        ensure!(available, "没有找到可用的规则或项目技能");
        let owner = git_info(&dir).0;
        let tx = self.db.transaction()?;
        tx.execute(
            "INSERT OR REPLACE INTO projects VALUES(?1,?2)",
            params![string(&dir), owner],
        )?;
        tx.execute("DELETE FROM hidden WHERE owner=?1", [&owner])?;
        tx.execute(
            "INSERT OR REPLACE INTO project_types VALUES(?1,3)",
            [string(&dir)],
        )?;
        tx.execute("DELETE FROM excluded_roots WHERE root=?1", [string(&dir)])?;
        tx.commit()?;
        self.pending.insert(string(&dir), hits);
        Ok(owner)
    }
    pub fn hide_memory(&mut self, path: &str, hidden: bool) -> Result<()> {
        if hidden {
            let p = Path::new(path);
            ensure!(
                self.allowed.contains(path)
                    && !is_rule(p)
                    && (p.starts_with(&self.notes)
                        || p.starts_with(self.home.join(".codex/memories"))),
                "记忆未载入"
            );
            self.db
                .execute("INSERT OR IGNORE INTO hidden_memory VALUES(?1)", [path])?;
            self.allowed.remove(path);
        } else {
            self.db
                .execute("DELETE FROM hidden_memory WHERE path=?1", [path])?;
        }
        Ok(())
    }
    pub fn set_favorite(&self, key: &str, favorite: bool) -> Result<()> {
        let sql = if favorite {
            "INSERT OR IGNORE INTO favorite_projects SELECT owner FROM projects WHERE owner=?1"
        } else {
            "DELETE FROM favorite_projects WHERE owner=?1"
        };
        self.db.execute(sql, [key])?;
        Ok(())
    }
    pub fn hide(&mut self, key: &str, hidden: bool) -> Result<()> {
        let sql = if hidden {
            "INSERT OR IGNORE INTO hidden SELECT owner FROM projects WHERE owner=?1"
        } else {
            "DELETE FROM hidden WHERE owner=?1"
        };
        self.db.execute(sql, [key])?;
        self.allowed.clear();
        Ok(())
    }
    pub fn load(&mut self) -> Result<Snapshot> {
        let mut warnings = vec![];
        let personal_enabled: bool = self.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM settings WHERE name='personal' AND value=1)",
            [],
            |r| r.get(0),
        )?;
        let roots = self
            .db
            .prepare("SELECT root,owner FROM projects ORDER BY root")?
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .collect::<rusqlite::Result<BTreeMap<_, _>>>()?;
        let removed = self
            .db
            .prepare("SELECT owner FROM hidden ORDER BY owner")?
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<String>>>()?;
        let mut watched = vec![];
        let mut resources = self.extra(&mut warnings)?;
        let hidden_memory = self
            .db
            .prepare("SELECT path FROM hidden_memory ORDER BY path")?
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        resources.retain(|r| r.kind != "memory" || !hidden_memory.contains(&r.path));
        let mut boundaries: BTreeSet<PathBuf> = roots.keys().map(PathBuf::from).collect();
        let mut pending = std::mem::take(&mut self.pending);
        for dir in self
            .db
            .prepare("SELECT root FROM excluded_roots")?
            .query_map([], |r| r.get::<_, String>(0))?
        {
            boundaries.insert(PathBuf::from(dir?));
        }
        let masks = self
            .db
            .prepare("SELECT root,mask FROM project_types")?
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, u8>(1)?)))?
            .collect::<rusqlite::Result<BTreeMap<_, _>>>()?;
        let personal = self.home.join(".codex");
        let mut rows = BTreeMap::new();
        if personal_enabled {
            for name in ["AGENTS.md", "AGENTS.override.md"] {
                let path = personal.join(name);
                if path.exists() {
                    rows.insert(
                        path,
                        (string(&personal), string(&personal), String::new(), true),
                    );
                }
            }
        }
        for (base, owner) in &roots {
            if removed.contains(owner) {
                continue;
            }
            let root = Path::new(base);
            watched.push(base.clone());
            let mut info = BTreeMap::new();
            let mask = masks.get(base).copied().unwrap_or(RULE);
            for path in walk(root, &mut warnings, &boundaries, mask, pending.remove(base)) {
                if path.parent() == Some(personal.as_path()) {
                    continue;
                }
                let repo = git_root(path.parent().unwrap(), root).unwrap_or_else(|| root.into());
                if path.strip_prefix(&repo)?.starts_with("outputs") {
                    continue;
                }
                if is_skill(&path) {
                    if mask & SKILL != 0 {
                        match resources::skill(&path, "项目技能", &string(&repo), owner) {
                            Ok(r) => resources.push(r),
                            Err(e) => warnings.push(format!("{} · {e}", path.display())),
                        }
                    }
                    continue;
                }
                if mask & RULE == 0 {
                    continue;
                }
                let (_, branch) = info.entry(repo.clone()).or_insert_with(|| git_info(&repo));
                rows.insert(path, (string(&repo), owner.clone(), branch.clone(), false));
            }
        }
        let mut files = vec![];
        for (path, (root, key, branch, personal)) in rows {
            match safe_file(&path) {
                Ok(text) => {
                    let time = path
                        .metadata()
                        .and_then(|m| m.modified())
                        .map(millis)
                        .unwrap_or(0);
                    files.push(Doc {
                        path: string(&path),
                        rel: string(path.strip_prefix(&root)?),
                        root,
                        key,
                        branch,
                        text,
                        time,
                        personal,
                    });
                }
                Err(e) => warnings.push(format!("{}：{}", path.display(), e)),
            }
        }
        self.allowed = files.iter().map(|f| f.path.clone()).collect();
        self.allowed.extend(
            resources
                .iter()
                .filter(|r| r.kind == "memory")
                .map(|r| r.path.clone()),
        );
        Ok(Snapshot {
            hidden_memory,
            resources,
            sources: self.sources()?,
            recent: self.recent()?,
            personal_enabled,
            files,
            removed: removed.clone(),
            favorites: self
                .db
                .prepare("SELECT owner FROM favorite_projects ORDER BY owner")?
                .query_map([], |r| r.get(0))?
                .collect::<rusqlite::Result<Vec<String>>>()?,
            warnings,
            projects: roots
                .values()
                .filter(|key| !removed.contains(key))
                .cloned()
                .collect(),
            roots: watched,
        })
    }
    pub fn history(&self, path: &str) -> Result<Vec<Version>> {
        ensure!(self.allowed.contains(path), "文件已移除或不可用");
        let mut stmt = self
            .db
            .prepare("SELECT id,time,body FROM history WHERE path=?1 ORDER BY id DESC LIMIT 50")?;
        let rows = stmt.query_map([path], |r| {
            Ok(Version {
                id: r.get(0)?,
                time: r.get(1)?,
                text: r.get(2)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }
    pub fn save(&mut self, path: &str, expected: &str, text: &str) -> Result<()> {
        ensure!(self.allowed.contains(path), "该规则未在活动项目中，请刷新");
        ensure!(text.len() <= 4 * 1024 * 1024, "规则文件超过 4 MiB");
        let file = Path::new(path);
        let read = || {
            if is_rule(file) {
                safe_file(file)
            } else {
                ensure!(
                    file.extension().and_then(|s| s.to_str()) == Some("md")
                        && !file.ends_with("SKILL.md")
                        && (file.starts_with(self.home.join(".codex/memories"))
                            || file.starts_with(&self.notes)),
                    "资源只读"
                );
                resources::document(file)
            }
        };
        let current = read().context("无法安全读取原文件")?;
        ensure!(
            current == expected,
            "磁盘文件已被其他程序更改。草稿已保留，请先对比最新内容。"
        );
        if current == text {
            return Ok(());
        }
        let meta = file.metadata()?;
        ensure!(!meta.permissions().readonly(), "原文件为只读");
        let mut tmp = tempfile::NamedTempFile::new_in(file.parent().unwrap())?;
        tmp.write_all(text.as_bytes())?;
        tmp.as_file().set_permissions(meta.permissions())?;
        tmp.as_file().sync_all()?;
        // Commit the safety copy before replacing the original.
        self.db.execute(
            "INSERT INTO history(path,time,body) VALUES(?1,?2,?3)",
            params![path, millis(SystemTime::now()), current],
        )?;
        ensure!(read()? == expected, "保存期间文件发生变化，已取消写入");
        tmp.persist(file).context("无法原子替换文件")?;
        Ok(())
    }
}
