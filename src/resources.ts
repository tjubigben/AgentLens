import type { Doc, Snapshot } from "./model";
import { tail, short } from "./model";
export type Kind = "rule" | "memory" | "skill" | "mcp";
export type Page = Kind | "home" | "projects" | "all" | "history" | "settings";
export const kinds: Kind[] = ["rule", "memory", "skill", "mcp"];
export const labels: Record<Kind, string> = {
  rule: "规则",
  memory: "记忆",
  skill: "Skills",
  mcp: "MCP 服务",
};
export const bits: Record<Kind, number> = {
  rule: 1,
  memory: 4,
  skill: 2,
  mcp: 8,
};
export type Source = {
  id: string;
  label: string;
  path: string;
  mask: number;
  enabled: boolean;
  custom: boolean;
};
export type Group = {
  key: string;
  title: string;
  roots: string[];
  rules: number;
  skills: number;
  memory: number;
  mcp: number;
  known: boolean;
  removed: boolean;
};
export type Extra = {
  kind: Exclude<Kind, "rule">;
  name: string;
  path: string;
  key: string;
  root: string;
  source: string;
  time: number;
  text: string;
  enabled: boolean | null;
  transport: string;
  folders: string[];
};
export const scopeDescriptions = {
  个人: "当前用户的配置、共享技能和本地记忆。",
  项目: "项目主目录及其子目录中的规则和技能。",
  工作树: "同一 Git 仓库的其他工作目录中的规则和技能。",
  插件: "从插件缓存中读取的技能。",
  系统: "Codex 内置的技能。",
};
export type Scope = keyof typeof scopeDescriptions;
export const scopeNames = Object.keys(scopeDescriptions) as Scope[];
export type Item = {
  kind: Kind;
  id: string;
  name: string;
  path: string;
  key: string;
  root: string;
  scope: Scope;
  source: string;
  time: number;
  text: string;
  enabled?: boolean | null;
  transport?: string;
  folders?: string[];
  doc?: Doc;
  branch: string;
};
export function resources(s: Snapshot): Item[] {
  const scope = (r: { key: string; root: string }) =>
    r.key ? (r.root === r.key ? "项目" : "工作树") : "个人";
  const rules = s.files.map((d): Item => ({
    kind: "rule",
    id: d.path,
    name: d.personal
      ? "个人规则 / " + d.rel
      : d.rel.includes("/")
        ? d.rel
        : tail(d.key) + " / " + d.rel,
    path: d.path,
    key: d.personal ? "" : d.key,
    root: d.root,
    scope: d.personal ? "个人" : scope(d),
    source: d.personal ? "个人规则" : tail(d.key),
    time: d.time,
    text: d.text,
    doc: d,
    branch: d.branch,
  }));
  const more = s.resources.map((r): Item => ({
    ...r,
    id: r.kind === "mcp" ? r.path + "#" + r.name : r.path,
    scope:
      r.source === "插件缓存"
        ? "插件"
        : r.source === "系统技能"
          ? "系统"
          : scope(r),
    branch: "",
  }));
  return [...rules, ...more].sort(
    (a, b) => b.time - a.time || a.id.localeCompare(b.id),
  );
}
export function duplicates(items: Item[]) {
  const names = new Map<string, Map<string, Item[]>>();
  for (const r of items)
    if (r.kind === "skill") {
      const bodies = names.get(r.name) ?? new Map<string, Item[]>();
      const group = bodies.get(r.text) ?? [];
      group.push(r);
      bodies.set(r.text, group);
      names.set(r.name, bodies);
    }
  return [...names.values()]
    .flatMap((b) => [...b.values()])
    .filter((g) => g.length > 1);
}
export function matches(r: Item, q: string) {
  const needle = q.trim().toLowerCase();
  return (
    !needle ||
    [
      r.name,
      r.source,
      r.scope,
      r.path,
      r.key,
      r.branch,
      r.transport,
      labels[r.kind],
      r.text,
    ].some((s) => s?.toLowerCase().includes(needle))
  );
}
export function origin(r: Item) {
  return r.key
    ? r.scope === "工作树"
      ? tail(r.key) +
        " · " +
        (r.branch || short(r.root).split("/").slice(-2, -1)[0])
      : tail(r.key) + " · " + r.scope
    : r.source;
}
export function formatTime(t: number) {
  const d = new Date(t);
  return (
    (d.toDateString() === new Date().toDateString()
      ? "今天"
      : d.getMonth() + 1 + "/" + d.getDate()) +
    " " +
    d.toTimeString().slice(0, 5)
  );
}
