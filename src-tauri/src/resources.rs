use super::*;
use std::sync::atomic::{AtomicBool, Ordering};

pub const RULE: u8 = 1;
pub const SKILL: u8 = 2;
const MEMORY: u8 = 4;
const MCP: u8 = 8;
const GLOBALS: [(&str, &str, u8); 6] = [
    ("personal", "个人规则", RULE),
    ("shared", "共享技能", SKILL),
    ("skills", "Codex 技能", SKILL),
    ("plugins", "插件缓存", SKILL),
    ("memory", "Codex 记忆", MEMORY),
    ("mcp", "MCP 配置", MCP),
];
#[derive(Serialize, Clone, Debug)]
pub struct Resource {
    pub kind: &'static str,
    pub name: String,
    pub path: String,
    pub key: String,
    pub root: String,
    pub source: String,
    pub time: u64,
    pub text: String,
    pub enabled: Option<bool>,
    pub transport: String,
    pub folders: Vec<String>,
}
fn modified(p: &Path) -> u64 {
    p.metadata()
        .and_then(|m| m.modified())
        .map(millis)
        .unwrap_or(0)
}
pub(super) fn document(path: &Path) -> Result<String> {
    let meta = path.symlink_metadata()?;
    ensure!(
        meta.is_file() && meta.len() <= 4 * 1024 * 1024 && path.canonicalize()? == path,
        "文件过大、链接或路径已变更"
    );
    Ok(fs::read_to_string(path)?)
}
fn resource(p: &Path, kind: &'static str, source: &str) -> Resource {
    Resource {
        kind,
        source: source.into(),
        name: p
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        path: string(p),
        key: String::new(),
        root: String::new(),
        time: modified(p),
        text: String::new(),
        enabled: None,
        transport: String::new(),
        folders: vec![],
    }
}
pub fn is_skill(path: &Path) -> bool {
    path.ends_with("SKILL.md")
        && path
            .ancestors()
            .skip(1)
            .any(|p| p.ends_with(".agents/skills") || p.ends_with(".codex/skills"))
}
pub fn skill(p: &Path, source: &str, root: &str, key: &str) -> Result<Resource> {
    let mut r = resource(p, "skill", source);
    let folder = p.parent().unwrap();
    r.name = folder
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    r.key = key.into();
    r.root = root.into();
    r.text = document(p)?;
    r.folders = ["scripts", "references", "assets", "agents"]
        .into_iter()
        .filter(|d| folder.join(d).is_dir())
        .map(String::from)
        .collect();
    Ok(r)
}
fn services(path: &Path) -> Result<Vec<Resource>> {
    let text = document(path)?;
    // Never return parser diagnostics, command lines, addresses or environment values across IPC.
    let table = text
        .parse::<toml::Table>()
        .map_err(|_| anyhow::anyhow!("config.toml 格式异常，无法读取 MCP 配置"))?;
    let mut out = vec![];
    if let Some(servers) = table.get("mcp_servers").and_then(|x| x.as_table()) {
        for (name, val) in servers {
            let Some(t) = val.as_table() else { continue };
            let mut r = resource(path, "mcp", "MCP 配置");
            r.name = name.clone();
            r.enabled = Some(t.get("enabled").map_or(true, |x| x.as_bool() == Some(true)));
            r.transport = if t.contains_key("url") {
                "HTTP"
            } else if t.contains_key("command") {
                "stdio"
            } else {
                "未知"
            }
            .into();
            out.push(r)
        }
    }
    Ok(out)
}
pub fn global_dir(home: &Path, id: &str) -> PathBuf {
    home.join(match id {
        "shared" => ".agents/skills",
        "skills" => ".codex/skills",
        "plugins" => ".codex/plugins/cache",
        "memory" => ".codex/memories",
        "mcp" => ".codex/config.toml",
        _ => ".codex",
    })
}
fn read_global(
    dir: &Path,
    id: &str,
    source: &str,
    warn: &mut Vec<String>,
    cancel: &AtomicBool,
) -> Vec<Resource> {
    let mut out = vec![];
    if !dir.exists() {
        return out;
    }
    if dir.canonicalize().ok().as_deref() != Some(dir) {
        warn.push(format!("已跳过链接 {}", dir.display()));
        return out;
    }
    if id == "mcp" {
        return services(dir).unwrap_or_else(|e| {
            warn.push(e.to_string());
            vec![]
        });
    }
    for ent in WalkDir::new(dir)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| !skip(e.path()))
    {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        let ent = match ent {
            Ok(e) => e,
            Err(e) => {
                if warn.len() < 32 {
                    warn.push(e.to_string())
                }
                continue;
            }
        };
        if !ent.file_type().is_file() {
            continue;
        }
        let p = ent.path();
        let result = if id == "memory" || id == "notes" {
            if p.extension().and_then(|v| v.to_str()) != Some("md")
                || is_rule(p)
                || p.ends_with("SKILL.md")
            {
                continue;
            }
            document(p).map(|text| Resource {
                text,
                ..resource(p, "memory", source)
            })
        } else {
            if !p.ends_with("SKILL.md")
                || (id == "plugins" && !p.ancestors().any(|a| a.ends_with("skills")))
            {
                continue;
            }
            let origin = if p.starts_with(dir.join(".system")) {
                "系统技能"
            } else {
                source
            };
            skill(p, origin, "", "")
        };
        match result {
            Ok(r) => out.push(r),
            Err(e) => {
                if warn.len() < 32 {
                    warn.push(format!("{} · {e}", p.display()))
                }
            }
        }
    }
    out
}
#[derive(Clone, Serialize, Debug, Default)]
pub struct Candidate {
    pub key: String,
    pub title: String,
    pub roots: BTreeSet<String>,
    pub rules: usize,
    pub skills: usize,
    pub memory: usize,
    pub mcp: usize,
    pub removed: bool,
    pub known: bool,
    #[serde(skip)]
    pub mask: u8,
    #[serde(skip)]
    paths: BTreeMap<String, Vec<PathBuf>>,
}
#[derive(Serialize)]
pub struct Scan {
    pub memory_counts: Vec<(String, usize)>,
    pub groups: Vec<Candidate>,
    pub warnings: Vec<String>,
}
#[derive(Serialize)]
pub struct Source {
    pub id: String,
    pub label: String,
    pub path: String,
    pub mask: u8,
    pub enabled: bool,
    pub custom: bool,
}
#[derive(Serialize)]
pub struct Entry {
    pub path: String,
    pub time: u64,
}
impl Store {
    pub fn settings(&self) -> Result<BTreeSet<String>> {
        let mut s = self.db.prepare("SELECT name FROM settings WHERE value=1")?;
        let rows = s
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }
    pub fn sources(&self) -> Result<Vec<Source>> {
        let enabled = self.settings()?;
        let mut list = vec![];
        for (id, label, mask) in GLOBALS {
            list.push(Source {
                id: id.into(),
                label: label.into(),
                path: string(&global_dir(&self.home, id)),
                mask,
                enabled: enabled.contains(id),
                custom: false,
            });
        }
        let mut dirs = BTreeSet::new();
        for sub in [
            "code",
            "Projects",
            "Developer",
            "Documents/Projects",
            ".codex/worktrees",
        ] {
            let path = self.home.join(sub);
            if path.is_dir() && !path.is_symlink() {
                dirs.insert(string(&path));
            }
        }
        let mut q = self
            .db
            .prepare("SELECT path FROM scan_paths ORDER BY path")?;
        let custom = q
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<BTreeSet<String>>>()?;
        dirs.extend(custom.clone());
        for path in dirs {
            list.push(Source {
                id: path.clone(),
                label: if path.ends_with("/.codex/worktrees") {
                    "Codex 工作树".into()
                } else {
                    Path::new(&path)
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .into_owned()
                },
                mask: RULE | SKILL,
                enabled: false,
                custom: custom.contains(&path),
                path,
            });
        }
        Ok(list)
    }
    pub fn scan_dir(&self, dir: &Path) -> Result<String> {
        let root = dir.canonicalize()?;
        ensure!(
            root.is_dir() && root.parent().is_some() && root != self.home.join(".codex"),
            "请选择代码目录或用户主目录"
        );
        self.db.execute(
            "INSERT OR IGNORE INTO scan_paths VALUES(?1)",
            [string(&root)],
        )?;
        Ok(string(&root))
    }
    pub fn disable_source(&mut self, id: &str) -> Result<()> {
        ensure!(GLOBALS.iter().any(|x| x.0 == id), "无效来源");
        self.db
            .execute("DELETE FROM settings WHERE name=?1", [id])?;
        self.allowed.clear();
        Ok(())
    }
    pub fn scan(
        &self,
        source_ids: &[String],
        mask: u8,
        cancel: &AtomicBool,
        progress: impl Fn(&str, usize) + Sync,
    ) -> Result<Scan> {
        let mut warnings = vec![];
        let mut groups = vec![];
        let mut projects = BTreeMap::<String, Candidate>::new();
        let mut seen = BTreeSet::new();
        let mut n = 0;
        let mut stmt = self.db.prepare("SELECT owner FROM hidden")?;
        let removed = stmt
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<BTreeSet<String>>>()?;
        let blocked: BTreeSet<_> = [".codex", ".agents", "Library", ".Trash"]
            .iter()
            .map(|d| self.home.join(d))
            .collect();
        let mut covered = Vec::<PathBuf>::new();
        for src in self.sources()? {
            if !source_ids.contains(&src.id) || mask & src.mask == 0 {
                continue;
            }
            progress(&src.label, n);
            ensure!(!cancel.load(Ordering::Relaxed), "已取消扫描");
            let base = Path::new(&src.path);
            if !base.exists() {
                if base.is_absolute() && src.id.starts_with('/') {
                    warnings.push(format!("目录不存在 {}", src.path))
                }
                continue;
            }
            if !src.id.starts_with('/') {
                let mut c = Candidate {
                    key: src.id.clone(),
                    title: src.label.clone(),
                    known: src.enabled,
                    mask: src.mask,
                    ..Default::default()
                };
                if src.id == "personal" {
                    c.rules = ["AGENTS.md", "AGENTS.override.md"]
                        .iter()
                        .filter(|name| safe_file(&base.join(name)).is_ok())
                        .count();
                } else {
                    let mut found = read_global(base, &src.id, &src.label, &mut warnings, cancel);
                    if src.id == "memory" {
                        let hidden = self
                            .db
                            .prepare("SELECT path FROM hidden_memory")?
                            .query_map([], |r| r.get::<_, String>(0))?
                            .collect::<rusqlite::Result<BTreeSet<_>>>()?;
                        found.retain(|r| !hidden.contains(&r.path));
                    }
                    let count = found.len();
                    match src.mask {
                        SKILL => c.skills = count,
                        MCP => c.mcp = count,
                        MEMORY => c.memory = count,
                        _ => {}
                    };
                }
                if c.skills + c.rules + c.memory + c.mcp > 0 {
                    groups.push(c)
                }
                continue;
            }
            ensure!(base.canonicalize()? == base, "扫描目录已变化");
            // Sources are sorted parent first. Explicit roots inside excluded
            // directories still need their own pass.
            if covered.iter().any(|outer| {
                base.starts_with(outer)
                    && base
                        .ancestors()
                        .take_while(|a| *a != outer.as_path())
                        .all(|a| !skip(a) && !blocked.contains(a))
            }) {
                continue;
            }
            let before = warnings.len();
            let (hits, checked) = finder::discover(
                base,
                &blocked,
                mask,
                cancel,
                |i| progress(&src.label, n + i),
                &mut warnings,
            );
            if before == warnings.len() && before < 32 {
                covered.push(base.to_path_buf());
            }
            n += checked;
            progress(&src.label, n);
            for p in &hits {
                ensure!(!cancel.load(Ordering::Relaxed), "已取消扫描");
                let p = p.as_path();
                let rule = is_rule(p) && mask & RULE != 0;
                if !rule && !(is_skill(p) && mask & SKILL != 0) {
                    continue;
                }
                if p.starts_with(self.home.join(".codex/skills"))
                    || p.starts_with(self.home.join(".agents/skills"))
                    || p.starts_with(self.home.join(".codex/plugins"))
                    || p.starts_with(self.home.join(".codex/memories"))
                    || p.parent() == Some(self.home.join(".codex").as_path())
                    || !seen.insert(p.to_path_buf())
                {
                    continue;
                }
                if let Err(e) = document(p) {
                    if warnings.len() < 32 {
                        warnings.push(format!("{} · {e}", p.display()))
                    }
                    continue;
                }
                let parent = p.parent().unwrap();
                let root = git_root(parent, base).unwrap_or_else(|| {
                    let fallback = if rule {
                        parent
                    } else {
                        p.ancestors()
                            .find(|a| a.ends_with(".agents") || a.ends_with(".codex"))
                            .and_then(Path::parent)
                            .unwrap_or(parent)
                    };
                    if fallback.starts_with(base) {
                        fallback.to_path_buf()
                    } else {
                        base.to_path_buf()
                    }
                });
                if root == self.home || root == self.home.join(".codex") {
                    continue;
                }
                let owner = git_info(&root).0;
                let g = projects.entry(owner.clone()).or_insert_with(|| Candidate {
                    title: Path::new(&owner)
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .into_owned(),
                    key: owner.clone(),
                    removed: removed.contains(&owner),
                    known: true,
                    mask: mask & (RULE | SKILL),
                    ..Default::default()
                });
                g.paths
                    .entry(string(&root))
                    .or_default()
                    .push(p.to_path_buf());
                if g.roots.insert(string(&root)) {
                    let saved:u8=self.db.query_row("SELECT COALESCE((SELECT COALESCE((SELECT mask FROM project_types WHERE root=?1),1) FROM projects WHERE root=?1),0)",[string(&root)],|r|r.get(0))?;
                    g.known &= (saved & g.mask) == g.mask && !g.removed;
                }
                if rule {
                    g.rules += 1
                } else {
                    g.skills += 1
                }
            }
        }
        ensure!(!cancel.load(Ordering::Relaxed), "已取消扫描");
        groups.extend(projects.into_values());
        let mut memory_counts = vec![];
        // Codex owns these stores. Only show aggregate counts during explicit discovery.
        if mask & MEMORY != 0 && source_ids.iter().any(|id| id == "memory") {
            for name in [
                ".codex/memories_1.sqlite",
                ".codex/sqlite/memories_1.sqlite",
            ] {
                let p = self.home.join(name);
                if !p.is_file() || p.canonicalize().ok().as_deref() != Some(&p) {
                    continue;
                }
                let result =
                    Connection::open_with_flags(&p, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
                        .and_then(|db| {
                            db.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;")?;
                            db.query_row("SELECT COUNT(*) FROM stage1_outputs", [], |row| {
                                row.get::<_, usize>(0)
                            })
                        });
                match result {
                    Ok(count) => memory_counts.push((name.into(), count)),
                    Err(_) => warnings.push(format!("无法统计 ~/{name}，未导入数据库内容")),
                }
            }
        }
        Ok(Scan {
            groups,
            warnings,
            memory_counts,
        })
    }
    pub fn import(&mut self, groups: &[Candidate], keys: &[String]) -> Result<()> {
        ensure!(
            !keys.is_empty() && keys.iter().all(|k| groups.iter().any(|g| &g.key == k)),
            "扫描结果已失效，请重新扫描"
        );
        let tx = self.db.transaction()?;
        let mut pending = BTreeMap::new();
        for g in groups {
            let selected = keys.contains(&g.key);
            if g.roots.is_empty() {
                if selected {
                    tx.execute("INSERT OR REPLACE INTO settings VALUES(?1,1)", [&g.key])?;
                }
                continue;
            }
            for root in &g.roots {
                if !selected {
                    // A selected parent must never absorb an unchecked nested project.
                    if groups.iter().any(|a| {
                        keys.contains(&a.key)
                            && a.roots
                                .iter()
                                .any(|r| r != root && Path::new(root).starts_with(r))
                    }) {
                        tx.execute("INSERT OR IGNORE INTO excluded_roots VALUES(?1)", [root])?;
                    }
                    continue;
                }
                let p = Path::new(root);
                ensure!(
                    p.is_dir() && p.canonicalize()? == p && git_info(p).0 == g.key,
                    "项目路径已变化，请重新扫描"
                );
                let old:u8=tx.query_row("SELECT COALESCE((SELECT COALESCE((SELECT mask FROM project_types WHERE root=?1),1) FROM projects WHERE root=?1),0)",[root],|r|r.get(0))?;
                tx.execute(
                    "INSERT OR REPLACE INTO projects VALUES(?1,?2)",
                    params![root, g.key],
                )?;
                tx.execute(
                    "INSERT OR REPLACE INTO project_types VALUES(?1,?2)",
                    params![root, old | g.mask],
                )?;
                // A partial scan cannot supply previously enabled resource types.
                if old & !g.mask == 0 {
                    if let Some(paths) = g.paths.get(root) {
                        pending.insert(root.clone(), paths.clone());
                    }
                }
                tx.execute("DELETE FROM hidden WHERE owner=?1", [&g.key])?;
                tx.execute("DELETE FROM excluded_roots WHERE root=?1", [root])?;
            }
        }
        tx.commit()?;
        self.pending = pending;
        self.allowed.clear();
        Ok(())
    }
    pub fn extra(&self, warn: &mut Vec<String>) -> Result<Vec<Resource>> {
        let enabled = self.settings()?;
        let mut out = vec![];
        let flag = AtomicBool::new(false);
        for (id, label, _) in GLOBALS {
            if id != "personal" && enabled.contains(id) {
                out.extend(read_global(
                    &global_dir(&self.home, id),
                    id,
                    label,
                    warn,
                    &flag,
                ))
            }
        }
        out.extend(read_global(&self.notes, "notes", "本地笔记", warn, &flag));
        Ok(out)
    }
    pub fn new_note(&self, name: &str, body: &str) -> Result<String> {
        let name = name.trim();
        ensure!(
            !name.is_empty()
                && name.len() <= 150
                && !name.contains(['/', ':', '\\'])
                && !name.starts_with('.')
                && !name.chars().any(char::is_control),
            "请输入有效的笔记名称"
        );
        ensure!(body.len() <= 4 * 1024 * 1024, "笔记过大");
        fs::create_dir_all(&self.notes)?;
        ensure!(
            self.notes.canonicalize()? == self.notes,
            "笔记目录路径已改变"
        );
        let path = self.notes.join(format!("{name}.md"));
        ensure!(
            !["agents", "agents.override", "skill"].contains(&name.to_lowercase().as_str()),
            "请更换笔记名称"
        );
        let mut temp = tempfile::NamedTempFile::new_in(&self.notes)?;
        temp.write_all(body.as_bytes())?;
        temp.as_file().sync_all()?;
        temp.persist_noclobber(&path)
            .context("无法创建笔记，请检查是否重名")?;
        Ok(string(&path))
    }
    pub fn recent(&self) -> Result<Vec<Entry>> {
        let mut s = self
            .db
            .prepare("SELECT path,MAX(time) FROM history GROUP BY path ORDER BY MAX(time) DESC")?;
        let rows = s
            .query_map([], |r| {
                Ok(Entry {
                    path: r.get(0)?,
                    time: r.get(1)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }
}
