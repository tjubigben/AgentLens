//! Directory discovery shared by preview and project loading. Workers only
//! enumerate names. The caller reads matching files and owns all database I/O.
use super::{is_skill, skip};
use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Condvar, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

#[derive(Default)]
struct Queue {
    pending: Vec<PathBuf>,
    active: usize,
    checked: usize,
}
#[derive(Default)]
struct Hits {
    paths: Vec<PathBuf>,
    warnings: Vec<String>,
}
impl Hits {
    fn error(&mut self, path: &Path, e: std::io::Error) {
        if self.warnings.len() < 32 {
            self.warnings.push(format!("{} · {e}", path.display()));
        }
    }
}

pub(super) fn discover(
    root: &Path,
    blocked: &BTreeSet<PathBuf>,
    mask: u8,
    cancel: &AtomicBool,
    notify: impl Fn(usize) + Sync,
    warn: &mut Vec<String>,
) -> (Vec<PathBuf>, usize) {
    let queue = Mutex::new(Queue {
        pending: vec![root.to_path_buf()],
        ..Default::default()
    });
    let ready = Condvar::new();
    let last = Mutex::new(Instant::now());
    let worker = || {
        let mut hits = Hits::default();
        let mut children = Vec::new();
        loop {
            let dir = {
                let mut q = queue.lock().unwrap();
                while q.pending.is_empty() && q.active > 0 && !cancel.load(Ordering::Relaxed) {
                    q = ready.wait(q).unwrap();
                }
                if cancel.load(Ordering::Relaxed) {
                    break;
                }
                let Some(dir) = q.pending.pop() else { break };
                q.active += 1;
                dir
            };
            let mut count = 0;
            match fs::read_dir(&dir) {
                Err(e) => hits.error(&dir, e),
                Ok(entries) => {
                    for entry in entries {
                        if cancel.load(Ordering::Relaxed) {
                            break;
                        }
                        count += 1;
                        let item = match entry {
                            Ok(e) => e,
                            Err(e) => {
                                hits.error(&dir, e);
                                continue;
                            }
                        };
                        let ty = match item.file_type() {
                            Ok(ty) => ty,
                            Err(e) => {
                                hits.error(&item.path(), e);
                                continue;
                            }
                        };
                        if ty.is_dir() {
                            let path = item.path();
                            if !skip(&path) && !blocked.contains(&path) {
                                children.push(path)
                            }
                        } else if ty.is_file() {
                            // Don't join paths or compare their ancestors for unrelated files.
                            match item.file_name().to_str() {
                                Some("AGENTS.md" | "AGENTS.override.md")
                                    if mask & super::RULE != 0 =>
                                {
                                    hits.paths.push(item.path())
                                }
                                Some("SKILL.md") if mask & super::SKILL != 0 => {
                                    let path = item.path();
                                    if is_skill(&path) {
                                        hits.paths.push(path)
                                    }
                                }
                                _ => {}
                            }
                        }
                    }
                }
            }
            {
                let mut q = queue.lock().unwrap();
                q.checked += count;
                q.active -= 1;
                let added = children.len();
                q.pending.append(&mut children);
                if q.active == 0 || added > 1 || cancel.load(Ordering::Relaxed) {
                    ready.notify_all()
                } else if added == 1 {
                    ready.notify_one()
                }
            };
            if count > 0 {
                let mut t = last.lock().unwrap();
                if t.elapsed() >= Duration::from_millis(120) {
                    let now = queue.lock().unwrap().checked;
                    notify(now);
                    *t = Instant::now();
                }
            }
        }
        hits
    };
    let n = thread::available_parallelism()
        .map_or(4, usize::from)
        .clamp(2, 8);
    let mut matches = vec![];
    thread::scope(|scope| {
        let workers: Vec<_> = (1..n)
            .filter_map(|_| thread::Builder::new().spawn_scoped(scope, worker).ok())
            .collect();
        let local = worker();
        for hits in std::iter::once(local).chain(workers.into_iter().map(|w| w.join().unwrap())) {
            matches.extend(hits.paths);
            warn.extend(
                hits.warnings
                    .into_iter()
                    .take(32usize.saturating_sub(warn.len())),
            );
        }
    });
    matches.sort_unstable();
    (matches, queue.into_inner().unwrap().checked)
}
