export type Doc = {
  key: string;
  root: string;
  path: string;
  rel: string;
  personal: boolean;
  text: string;
  time: number;
  branch: string;
};
export type Snapshot = {
  personal_enabled: boolean;
  resources: import("./resources").Extra[];
  sources: import("./resources").Source[];
  hidden_memory: string[];
  recent: { path: string; time: number }[];
  files: Doc[];
  roots: string[];
  projects: string[];
  favorites: string[];
  removed: string[];
  warnings: string[];
};
export type Version = { id: number; text: string; time: number };
export const tail = (s: string) => s.split("/").at(-1) || s;
export const short = (s: string) => s.replace(/^\/Users\/[^/]+/, "~");
export const dir = (d: Doc) => d.rel.split("/").slice(0, -1).join("/");
export const folder = (d: Doc) => d.path.slice(0, d.path.lastIndexOf("/"));
export const project = (d: Doc) => (d.personal ? "个人全局" : tail(d.key));
export const label = (d: Doc) =>
  d.personal ? "个人" : dir(d) || !d.branch ? "目录级" : "仓库级";
export const when = (t: number) =>
  new Date(t).toLocaleString("zh-CN", { hour12: false });
export const bytes = (s: string) => new TextEncoder().encode(s).length;
export const size = (s: string) => (bytes(s) / 1024).toFixed(1) + " KB";
export const peers = (files: Doc[], d: Doc) =>
  files
    .filter((f) => f.key === d.key && f.rel === d.rel)
    .sort(
      (a, b) =>
        Number(b.root === b.key) - Number(a.root === a.key) || b.time - a.time,
    );
export function projectOrder(favorites: readonly string[]) {
  const pinned = new Set(favorites);
  return (a: string, b: string) =>
    Number(pinned.has(b)) - Number(pinned.has(a)) ||
    tail(a).localeCompare(tail(b), "zh-CN") ||
    a.localeCompare(b);
}
export function group(files: Doc[], roots: string[], favorites: string[] = []) {
  const projects = new Map<string, Doc[]>();
  for (const d of files) {
    if (d.personal) continue;
    const list = projects.get(d.key) || [];
    const i = list.findIndex((f) => f.rel === d.rel);
    if (i < 0) list.push(d);
    else if (d.root === d.key) list[i] = d;
    projects.set(d.key, list);
  }
  for (const key of roots)
    if (
      !files.some((d) => d.key === key || d.root === key) &&
      !projects.has(key)
    )
      projects.set(key, []);
  for (const list of projects.values())
    list.sort(
      (a, b) => dir(a).localeCompare(dir(b)) || a.rel.localeCompare(b.rel),
    );
  const compare = projectOrder(favorites);
  return [...projects].sort(([a], [b]) => compare(a, b));
}
export function chain(files: Doc[], target: Doc) {
  const dirs = new Map<string, Doc>();
  for (const d of files) {
    if (!d.text.trim()) continue;
    if (
      !d.personal &&
      (target.personal ||
        d.root !== target.root ||
        !target.path.startsWith(folder(d) + "/"))
    )
      continue;
    const key = d.personal ? "" : folder(d);
    if (!dirs.has(key) || d.path.endsWith("AGENTS.override.md"))
      dirs.set(key, d);
  }
  return [...dirs].sort(([a], [b]) => a.length - b.length).map(([, d]) => d);
}
export function find(
  files: Doc[],
  query: string,
  scope: string,
  dirty: (d: Doc) => boolean,
) {
  const q = query.toLowerCase().trim();
  const seen = new Set<string>();
  return files
    .slice()
    .sort(
      (a, b) =>
        Number(b.personal) - Number(a.personal) ||
        Number(b.key === b.root) - Number(a.key === a.root),
    )
    .flatMap((f) => {
      if (
        scope === "有草稿" ? !dirty(f) : scope !== "全部" && scope !== label(f)
      )
        return [];
      const index = f.text.toLowerCase().indexOf(q);
      if (index < 0 && !(f.path + " " + f.branch).toLowerCase().includes(q))
        return [];
      const key = JSON.stringify([f.key, f.rel, f.text]);
      if (seen.has(key)) return [];
      seen.add(key);
      const start = Math.max(0, index);
      const line = f.text.slice(0, start).split("\n").length;
      const first = f.text.lastIndexOf("\n", start - 1) + 1;
      const sample = f.text
        .slice(Math.max(first, start - 18))
        .split("\n", 1)[0]
        .slice(0, 130);
      return [{ f, line, sample, index }];
    });
}
