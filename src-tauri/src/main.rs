mod store;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use store::resources::{Candidate, Scan, Source};
#[derive(Default)]
struct Scanner(Arc<AtomicBool>);

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
use store::{Snapshot, Store, Version};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

struct Workspace {
    store: Store,
    preview: Option<(String, Vec<Candidate>)>,
    watcher: Option<RecommendedWatcher>,
    roots: Vec<String>,
    personal_enabled: bool,
    watched_sources: Vec<String>,
    home: PathBuf,
    watch_errors: Vec<String>,
}
impl Workspace {
    fn snapshot(&mut self, app: &AppHandle) -> anyhow::Result<Snapshot> {
        let mut result = self.store.load()?;
        let enabled: Vec<_> = result
            .sources
            .iter()
            .filter(|s| s.enabled)
            .map(|s| s.id.clone())
            .collect();
        if self.watcher.is_none()
            || enabled != self.watched_sources
            || self.roots != result.roots
            || self.personal_enabled != result.personal_enabled
            || !self.watch_errors.is_empty()
        {
            self.watch_errors.clear();
            let handle = app.clone();
            let memory = self.home.join(".codex/memories");
            let watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
                let reload = match res {
                    Err(_) => true,
                    Ok(e) => {
                        e.need_rescan()
                            || e.paths.iter().any(|p| {
                                matches!(
                                    p.file_name().and_then(|s| s.to_str()),
                                    Some(
                                        "AGENTS.md"
                                            | "AGENTS.override.md"
                                            | "SKILL.md"
                                            | "config.toml"
                                    )
                                ) || p.ends_with(".git/HEAD")
                                    || (p.starts_with(&memory)
                                        && p.extension().is_some_and(|s| s == "md"))
                            })
                    }
                };
                if reload {
                    let _ = handle.emit("rules-changed", ());
                }
            });
            match watcher {
                Ok(mut w) => {
                    let mut roots: Vec<String> = vec![];
                    for root in &result.roots {
                        if roots.iter().any(|r| Path::new(root).starts_with(r)) {
                            continue;
                        }
                        if let Err(e) = w.watch(Path::new(root), RecursiveMode::Recursive) {
                            self.watch_errors.push(format!("无法监听 {}：{}", root, e));
                        } else {
                            roots.push(root.clone())
                        }
                    }
                    for source in result.sources.iter().filter(|s| {
                        s.enabled
                            && matches!(s.id.as_str(), "shared" | "skills" | "memory" | "plugins")
                    }) {
                        let base = Path::new(&source.path);
                        if base.is_dir() && base.canonicalize().ok().as_deref() == Some(base) {
                            if let Err(e) = w.watch(base, RecursiveMode::Recursive) {
                                self.watch_errors
                                    .push(format!("{}监听失败：{e}", source.label))
                            }
                        }
                    }
                    if (result.personal_enabled || enabled.iter().any(|id| id == "mcp"))
                        && self.home.join(".codex").is_dir()
                    {
                        if let Err(e) =
                            w.watch(&self.home.join(".codex"), RecursiveMode::NonRecursive)
                        {
                            self.watch_errors.push(format!("个人规则监听失败：{e}"))
                        }
                    }
                    self.watched_sources = enabled;
                    self.personal_enabled = result.personal_enabled;
                    self.watcher = Some(w);
                    self.roots = result.roots.clone();
                }
                Err(e) => self.watch_errors.push(format!("文件监听不可用：{e}")),
            }
        }
        result.warnings.extend(self.watch_errors.clone());
        Ok(result)
    }
}
async fn use_workspace<T: Send + 'static>(
    app: AppHandle,
    f: impl FnOnce(&mut Workspace, &AppHandle) -> anyhow::Result<T> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Mutex<Workspace>>();
        let mut locked = state
            .lock()
            .map_err(|_| "本地数据库需要重新打开".to_string())?;
        f(&mut locked, &app).map_err(|e| format!("{e:#}"))
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn snapshot(app: AppHandle) -> Result<Snapshot, String> {
    use_workspace(app, Workspace::snapshot).await
}
#[tauri::command]
async fn set_personal(app: AppHandle, enabled: bool) -> Result<(), String> {
    use_workspace(app, move |w, _| w.store.enable_personal(enabled)).await
}
#[tauri::command]
async fn choose_project(app: AppHandle) -> Result<Option<String>, String> {
    let dialog = app.dialog().file().set_title("选择本地项目目录");
    let picked = tauri::async_runtime::spawn_blocking(move || dialog.blocking_pick_folder())
        .await
        .map_err(|e| e.to_string())?;
    if let Some(folder) = picked {
        let path = folder.into_path().map_err(|e| e.to_string())?;
        return use_workspace(app, move |w, _| w.store.add(&path).map(Some)).await;
    }
    Ok(None)
}
#[tauri::command]
async fn set_favorite(app: AppHandle, key: String, favorite: bool) -> Result<(), String> {
    use_workspace(app, move |w, _| w.store.set_favorite(&key, favorite)).await
}
#[tauri::command]
async fn set_hidden(app: AppHandle, key: String, hidden: bool) -> Result<(), String> {
    use_workspace(app, move |w, _| w.store.hide(&key, hidden)).await
}
#[tauri::command]
async fn versions(app: AppHandle, path: String) -> Result<Vec<Version>, String> {
    use_workspace(app, move |w, _| w.store.history(&path)).await
}
#[tauri::command]
async fn save_rule(
    app: AppHandle,
    path: String,
    expected: String,
    text: String,
) -> Result<(), String> {
    use_workspace(app, move |w, _| w.store.save(&path, &expected, &text)).await
}
#[tauri::command]
async fn choose_scan_path(app: AppHandle) -> Result<Option<(String, Vec<Source>)>, String> {
    let dialog = app.dialog().file().set_title("选择全局扫描目录");
    let picked = tauri::async_runtime::spawn_blocking(move || dialog.blocking_pick_folder())
        .await
        .map_err(|e| e.to_string())?;
    let Some(p) = picked else { return Ok(None) };
    let dir = p.into_path().map_err(|e| e.to_string())?;
    use_workspace(app, move |w, _| {
        let id = w.store.scan_dir(&dir)?;
        Ok(Some((id, w.store.sources()?)))
    })
    .await
}
#[tauri::command]
async fn forget_scan_path(app: AppHandle, path: String) -> Result<Vec<Source>, String> {
    use_workspace(app, move |w, _| {
        w.store
            .db
            .execute("DELETE FROM scan_paths WHERE path=?1", [path])?;
        w.store.sources()
    })
    .await
}
#[tauri::command]
async fn disable_source(app: AppHandle, id: String) -> Result<(), String> {
    use_workspace(app, move |w, _| w.store.disable_source(&id)).await
}
#[tauri::command]
async fn scan_resources(
    app: AppHandle,
    token: String,
    sources: Vec<String>,
    mask: u8,
) -> Result<Scan, String> {
    let cancel = app.state::<Scanner>().0.clone();
    cancel.store(false, Ordering::Relaxed);
    use_workspace(app, move |w, a| {
        w.preview = None;
        let scan = w.store.scan(&sources, mask, &cancel, |label, count| {
            let _ = a.emit("scan-progress", (&token, label, count));
        })?;
        w.preview = Some((token, scan.groups.clone()));
        Ok(scan)
    })
    .await
}
#[tauri::command]
fn cancel_scan(state: tauri::State<Scanner>) {
    state.0.store(true, Ordering::Relaxed)
}
#[tauri::command]
async fn import_scan(app: AppHandle, token: String, keys: Vec<String>) -> Result<(), String> {
    use_workspace(app, move |w, _| {
        let (_, groups) = w
            .preview
            .as_ref()
            .filter(|p| p.0 == token)
            .ok_or_else(|| anyhow::anyhow!("请重新扫描"))?;
        w.store.import(groups, &keys)?;
        w.preview = None;
        Ok(())
    })
    .await
}
#[tauri::command]
async fn hide_memory(app: AppHandle, path: String, hidden: bool) -> Result<(), String> {
    use_workspace(app, move |w, _| w.store.hide_memory(&path, hidden)).await
}
#[tauri::command]
async fn create_note(app: AppHandle, name: String, body: String) -> Result<String, String> {
    use_workspace(app, move |w, _| w.store.new_note(&name, &body)).await
}
fn main() {
    tauri::Builder::default()
        .manage(Scanner::default())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            use std::os::unix::fs::PermissionsExt;
            let home = app.path().home_dir()?;
            let data = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data)?;
            std::fs::set_permissions(&data, std::fs::Permissions::from_mode(0o700))?;
            let store = Store::open(home.clone(), &data.join("agentlens.sqlite3"))?;
            app.manage(Mutex::new(Workspace {
                store,
                preview: None,
                home,
                watcher: None,
                roots: vec![],
                personal_enabled: false,
                watched_sources: vec![],
                watch_errors: vec![],
            }));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            snapshot,
            scan_resources,
            hide_memory,
            choose_scan_path,
            forget_scan_path,
            disable_source,
            cancel_scan,
            import_scan,
            create_note,
            set_personal,
            choose_project,
            set_hidden,
            set_favorite,
            versions,
            save_rule
        ])
        .run(tauri::generate_context!())
        .expect("启动 AgentLens 失败");
}

#[cfg(test)]
mod tests;
