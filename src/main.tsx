import { FavoriteButton, ProjectFilter } from "./ProjectFavorites";
import React, { useEffect, useState, useRef, useMemo, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  LucideIcon,
  PanelLeft,
  FolderTree,
  Search,
  RotateCw,
  Folder,
  FolderOpen,
  ChevronDown,
  ChevronRight,
  UserRound,
  FileText,
  Plus,
  ChevronsDownUp,
  EyeOff,
  Laptop,
  Info,
  BookMarked,
  GitBranch,
  PenLine,
  Eye,
  CodeXml,
  Copy,
  Maximize,
  Minimize,
  History,
  Save,
  Layers,
  LoaderCircle,
  CircleAlert,
  X,
  Check,
} from "lucide-react";
import { Modal, Diff, Combined, Inspector } from "./Panels";
import {
  Doc,
  Snapshot,
  Version,
  tail,
  project,
  when,
  short,
  dir,
  label,
  group,
  peers,
  chain,
  find,
} from "./model";
import "./style.css";
import "./start.css";
import { About } from "./Welcome";
import { HideProjectButton } from "./HideButton";
import { Desktop } from "./Desktop";
import type { Page } from "./resources";

type Draft = { base: string; text: string };
type Tab = "view" | "raw" | "trees" | "history" | "edit";
type Popup =
  | { type: "info" | "hiddenProjects" | "combined" | "quit" }
  | {
      type: "diff";
      title: string;
      path: string;
      before: string;
      after: string;
      action?: "save" | "restore" | "merge";
    };
const tabs: [Tab, string, LucideIcon][] = [
  ["view", "预览", Eye],
  ["raw", "源码", CodeXml],
  ["trees", "工作树", GitBranch],
  ["history", "历史", History],
];
const empty: Snapshot = {
  resources: [],
  sources: [],
  recent: [],
  hidden_memory: [],
  personal_enabled: false,
  files: [],
  warnings: [],
  removed: [],
  roots: [],
  projects: [],
  favorites: [],
};
function highlight(s: string, q: string) {
  const i = s.toLowerCase().indexOf(q.toLowerCase());
  return !q || i < 0 ? (
    s
  ) : (
    <>
      {s.slice(0, i)}
      <mark>{s.slice(i, i + q.length)}</mark>
      {s.slice(i + q.length)}
    </>
  );
}
function ib(title: string, Icon: LucideIcon, action: () => void) {
  return (
    <button className="ib" title={title} aria-label={title} onClick={action}>
      <Icon size={17} />
    </button>
  );
}
function App() {
  const [fold, setFold] = useState(false);
  const [page, setPage] = useState<Page>("home");
  const [globalSearch, searchAll] = useState(false);
  const [scan, setScan] = useState(false);
  const [memoryDirty, setMemoryDirty] = useState(false);
  const [data, setData] = useState(empty),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(""),
    [targetPath, setTarget] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const favoriteRevision = useRef(0);
  const [expanded, setExpanded] = useState(new Set<string>()),
    [collapsed, collapse] = useState(false),
    [focus, setFocus] = useState(false);
  const [query, setQuery] = useState(""),
    [search, setSearch] = useState(false),
    [scope, setScope] = useState("全部");
  const [tab, setTab] = useState<Tab>("view"),
    [line, setLine] = useState(0),
    [active, setActive] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}),
    [popup, show] = useState<Popup | null>(null);
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [history, setHistory] = useState<Version[]>([]);
  const queryRef = useRef<HTMLInputElement>(null),
    reader = useRef<HTMLDivElement>(null),
    seq = useRef(0),
    timer = useRef(0);
  const opening = useRef(true),
    dirtyRef = useRef(false);
  dirtyRef.current = memoryDirty || Object.keys(drafts).length > 0;
  const files = useMemo(
    () =>
      data.files.map((f) =>
        drafts[f.path] ? { ...f, text: drafts[f.path].text } : f,
      ),
    [data, drafts],
  );
  const groups = useMemo(
    () => group(files, data.projects, data.favorites),
    [files, data.projects, data.favorites],
  );
  const favoriteGroups = groups.filter(([key]) => data.favorites.includes(key));
  const treeGroups = onlyFavorites ? favoriteGroups : groups;
  const visibleFiles = groups.flatMap(([, list]) => list);
  const global = files.filter((f) => f.personal);
  const first = visibleFiles[0] || global[0];
  const cur = files.find((f) => f.path === current) || first;
  const target = files.find((f) => f.path === targetPath) || cur;
  const draft = cur && drafts[cur.path];
  const disk = data.files.find((f) => f.path === cur?.path);
  const conflict = !!draft && draft.base !== disk?.text;
  const versions = cur ? peers(files, cur) : [];
  const nodes = target ? chain(files, target) : [];
  const options = target
    ? Array.from(new Set([...global, ...visibleFiles, target]))
    : [];
  const matches = search
    ? find(files, query, scope, (f) => !!drafts[f.path])
    : [];
  function toast(t: string) {
    setMessage(t);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(""), 2900);
  }
  function fail(e: unknown) {
    setError(String(e));
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast("已复制到剪贴板");
    } catch {
      fail("无法访问剪贴板，请在源码页选择文字复制");
    }
  }
  function select(f: Doc, keep = false, at = 0) {
    if (!f.personal && !data.favorites.includes(f.key)) setOnlyFavorites(false);
    setCurrent(f.path);
    if (!keep) setTarget(f.path);
    setExpanded((old) => new Set(old).add(f.key));
    setTab(at ? "raw" : "view");
    setLine(at);
    setActive(0);
    if (reader.current) reader.current.scrollTop = 0;
  }
  function clearSearch() {
    setSearch(false);
    setQuery("");
    setScope("全部");
    queryRef.current?.blur();
  }
  async function reload(key?: string) {
    const id = ++seq.current;
    setLoading(true);
    try {
      const revision = favoriteRevision.current;
      const s = await invoke<Snapshot>("snapshot");
      if (id !== seq.current) return;
      // A filesystem refresh can finish after a star was changed.
      const staleFavorites = revision !== favoriteRevision.current;
      setData((prev) => ({
        ...empty,
        ...s,
        favorites: staleFavorites ? prev.favorites : s.favorites,
      }));
      const next = key
        ? s.files.find((f) => f.key === key && f.root === key) ||
          s.files.find((f) => f.key === key)
        : undefined;
      if (next) {
        clearSearch();
        select(next);
      } else if (opening.current) {
        const initial =
          group(s.files, s.projects, s.favorites).flatMap(
            ([, list]) => list,
          )[0] || s.files.find((f) => f.personal);
        if (initial) select(initial);
      }
      opening.current = false;
      return true;
    } catch (e) {
      fail(e);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }
  useEffect(() => {
    let delayed = 0;
    const events = listen("rules-changed", () => {
      clearTimeout(delayed);
      delayed = window.setTimeout(() => reload(), 400);
    });
    const close = getCurrentWindow().onCloseRequested((e) => {
      if (dirtyRef.current) {
        e.preventDefault();
        show({ type: "quit" });
      }
    });
    events.catch(fail);
    close.catch(fail);
    reload();
    return () => {
      events.then((off) => off());
      close.then((off) => off());
      clearTimeout(delayed);
    };
  }, []);
  useEffect(() => {
    if (!loading && current && !data.files.some((f) => f.path === current)) {
      setCurrent("");
      setTarget("");
      setTab("view");
      if (drafts[current])
        fail(
          "该文件已移出或删除，草稿仍在本次会话中。恢复到原路径后可以继续编辑。",
        );
    }
  }, [data, loading, current]);
  useEffect(() => {
    setActive(0);
    if (reader.current) reader.current.scrollTop = 0;
    if (tab === "raw" && line)
      reader.current
        ?.querySelector(".found")
        ?.scrollIntoView({ block: "center" });
    if (tab === "history" && cur) {
      let live = true;
      setHistory([]);
      invoke<Version[]>("versions", { path: cur.path })
        .then((x) => {
          if (live) setHistory(x);
        })
        .catch(fail);
      return () => {
        live = false;
      };
    }
  }, [cur?.path, tab, line]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        popup ||
        e.isComposing ||
        scan ||
        globalSearch ||
        document.querySelector("dialog[open]")
      )
        return;
      if (e.metaKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchAll(true);
        return;
      }
      if (page !== "rule") return;
      if (e.metaKey && e.key.toLowerCase() === "s" && draft) {
        e.preventDefault();
        review();
      }
      if (e.key === "Escape") {
        clearSearch();
        setFocus(false);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  async function action(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await run();
    } catch (e) {
      show(null);
      fail(e);
      await reload();
    } finally {
      setBusy(false);
    }
  }
  function add() {
    action(async () => {
      const key = await invoke<string | null>("choose_project");
      if (key) {
        await reload(key);
        toast("项目已加载 · " + tail(key));
      }
    });
  }
  function togglePersonal() {
    action(async () => {
      await invoke("set_personal", { enabled: !data.personal_enabled });
      if (cur?.personal) {
        setCurrent("");
        setTarget("");
        setTab("view");
      }
      clearSearch();
      await reload();
    });
  }
  function toggleFavorite(key: string) {
    action(async () => {
      const favorite = !data.favorites.includes(key);
      await invoke("set_favorite", { key, favorite });
      favoriteRevision.current++;
      setData((prev) => ({
        ...prev,
        favorites: favorite
          ? [...new Set([...prev.favorites, key])]
          : prev.favorites.filter((k) => k !== key),
      }));
    });
  }
  function hideProject(key: string) {
    hide(key, true);
  }
  function hide(key: string, hidden: boolean) {
    action(async () => {
      await invoke("set_hidden", { key, hidden });
      show(null);
      if (hidden && (cur?.key === key || target?.key === key)) {
        setTarget("");
        setCurrent("");
        setTab("view");
      }
      await reload(hidden ? undefined : key);
      toast((hidden ? "已隐藏 " : "已重新显示 ") + tail(key));
    });
  }
  function update(path: string, value: string, base: string) {
    setDrafts((old) => {
      const next = { ...old };
      if (value === base) delete next[path];
      else next[path] = { base, text: value };
      return next;
    });
  }
  function review() {
    if (!draft || !disk) return;
    show({
      type: "diff",
      title: conflict ? "磁盘已变化 · 重新核对" : "保存前检查",
      path: disk.path,
      before: disk.text,
      after: draft.text,
      action: conflict ? "merge" : "save",
    });
  }
  function apply(p: Extract<Popup, { type: "diff" }>) {
    if (!disk || disk.path !== p.path || disk.text !== p.before) {
      show(null);
      fail("磁盘内容已更新，请重新检查差异");
      return;
    }
    if (p.action === "save") {
      action(async () => {
        await invoke("save_rule", {
          path: p.path,
          expected: p.before,
          text: p.after,
        });
        update(p.path, "", "");
        show(null);
        setTab("view");
        await reload();
        toast("已保存，旧版本可在历史中恢复");
      });
    } else {
      update(p.path, p.after, p.before);
      show(null);
      setTab("edit");
      toast("已载入草稿，检查后再保存");
    }
  }
  function drawTree() {
    return (
      <aside className="sidebar">
        <div className="sideTitle">
          <b>规则文件</b>
          <span className="count">{visibleFiles.length + global.length}</span>
          <div className="push" />
          <button className="addProject" disabled={busy} onClick={add}>
            <Plus size={15} />
            添加项目
          </button>
          {ib("折叠项目", ChevronsDownUp, () => setExpanded(new Set()))}
        </div>
        <div className="navScroll">
          <div className="group">
            个人
            <button
              disabled={busy}
              className="personalToggle"
              onClick={togglePersonal}
            >
              {data.personal_enabled ? "停用" : "载入个人规则"}
            </button>
          </div>
          {global.map((f) => (
            <button
              key={f.path}
              className={"nav global " + (cur === f ? "active" : "")}
              title={f.path}
              onClick={() => select(f)}
            >
              <UserRound />
              {f.rel === "AGENTS.md" ? "全局规则" : f.rel}
              {drafts[f.path] && <i />}
            </button>
          ))}
          {data.personal_enabled && !global.length && (
            <small className="missing">~/.codex 中没有规则文件</small>
          )}
          <div className="group">
            项目 <span>{groups.length}</span>
            <div className="push" />
            {data.removed.length > 0 && (
              <button
                className="hiddenList"
                onClick={() => show({ type: "hiddenProjects" })}
              >
                <EyeOff size={14} />
                已隐藏 {data.removed.length}
              </button>
            )}
          </div>
          <ProjectFilter
            total={groups.length}
            count={favoriteGroups.length}
            only={onlyFavorites}
            change={setOnlyFavorites}
          />
          {onlyFavorites && !treeGroups.length && (
            <small className="missing">
              暂无常用项目，切换到「全部」点击星标即可添加。
            </small>
          )}
          {treeGroups.map(([key, list]) => {
            const open = expanded.has(key),
              duplicate = groups.some(
                ([k]) => k !== key && tail(k) === tail(key),
              );
            const title = duplicate
              ? tail(key) + " · " + key.split("/").at(-2)
              : tail(key);
            return (
              <React.Fragment key={key}>
                <div className="projectRow">
                  <button
                    className={
                      "nav project " + (cur?.key === key ? "current" : "")
                    }
                    title={short(key)}
                    aria-expanded={open}
                    onClick={() => {
                      const next = new Set(expanded);
                      if (open) next.delete(key);
                      else next.add(key);
                      setExpanded(next);
                    }}
                  >
                    {open ? (
                      <ChevronDown size={13} />
                    ) : (
                      <ChevronRight size={13} />
                    )}
                    {open ? <FolderOpen /> : <Folder />}
                    <span className="clip">{title}</span>
                    <small>{list.length}</small>
                  </button>
                  <FavoriteButton
                    project={key}
                    selected={data.favorites.includes(key)}
                    disabled={loading || busy}
                    toggle={toggleFavorite}
                  />
                  <HideProjectButton
                    project={key}
                    data={data}
                    variant="tree"
                    disabled={loading || busy}
                    onHide={hideProject}
                  />
                </div>
                {open && (
                  <div className="sub">
                    {!list.length && <small>暂无可读规则</small>}
                    {list.map((f) => {
                      const parent = list
                        .filter(
                          (x) => dir(x) && dir(f).startsWith(dir(x) + "/"),
                        )
                        .sort((a, b) => b.rel.length - a.rel.length)[0];
                      let text =
                        dir(f).slice(parent ? dir(parent).length + 1 : 0) ||
                        "根目录";
                      if (text.length > 27)
                        text =
                          text.split("/").slice(0, 2).join("/") +
                          "/…/" +
                          tail(text);
                      if (tail(f.rel) === "AGENTS.override.md")
                        text += " · override";
                      return (
                        <button
                          className={
                            "nav leaf " +
                            (parent ? "indent " : "") +
                            (cur?.key === key && cur.rel === f.rel
                              ? "active"
                              : "")
                          }
                          title={short(f.path)}
                          key={f.path}
                          onClick={() => select(f)}
                        >
                          <FileText size={15} />
                          <span className="clip">{text}</span>
                          {peers(files, f).some((x) => drafts[x.path]) && <i />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
        <button className="foot" onClick={() => show({ type: "info" })}>
          <Laptop />
          本机文件 · {files.length} 份<Info size={14} />
        </button>
      </aside>
    );
  }
  function finder() {
    return (
      <aside className="sidebar finder">
        <div className="sideTitle">
          全局搜索 <span className="count">{matches.length}</span>
          <div className="push" />
          {ib("退出搜索", X, clearSearch)}
        </div>
        <div className="filters">
          {["全部", "个人", "仓库级", "目录级", "有草稿"].map((s) => (
            <button
              key={s}
              className={scope === s ? "chosen" : ""}
              onClick={() => setScope(s)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="summary">相同版本已折叠 · 定位首个命中行</div>
        <div id="results">
          {matches.map((m) => (
            <button
              key={m.f.path}
              className={"result " + (m.f === cur ? "selected" : "")}
              title={m.f.path}
              onClick={() =>
                select(m.f, false, query.trim() && m.index >= 0 ? m.line : 0)
              }
            >
              <span className="resultHead">
                <Folder size={15} />
                <strong className="clip">{project(m.f)}</strong>
                <small>L{m.line}</small>
              </span>
              <span className="filepath">{short(m.f.path)}</span>
              <span className="sample">
                {highlight(m.sample, query.trim())}
              </span>
            </button>
          ))}
          {!matches.length && <div className="empty">没有匹配的规则</div>}
        </div>
      </aside>
    );
  }
  function link(href: string | undefined, children: ReactNode) {
    return (
      <button
        className="link"
        title={href}
        onClick={() => {
          try {
            const url = new URL(
              href || "",
              "file://" + cur.path.split("/").map(encodeURIComponent).join("/"),
            );
            const dest = files.find(
              (x) =>
                url.protocol === "file:" &&
                x.path === decodeURIComponent(url.pathname),
            );
            if (dest) select(dest);
            else if (href) copy(href);
          } catch {
            toast("无法解析链接");
          }
        }}
      >
        {children}
      </button>
    );
  }
  function content() {
    if (!cur)
      return (
        <main className="welcome">
          {loading ? (
            <>
              <LoaderCircle className="spin" size={32} />
              <h2>正在读取本机规则…</h2>
            </>
          ) : (
            <>
              <Layers size={38} />
              <h2>
                {data.removed.length
                  ? "添加项目或查看已隐藏的项目"
                  : "添加第一个项目"}
              </h2>
              <p>选择项目目录以扫描规则文件，或从侧栏管理个人规则。</p>
              <button className="primary" onClick={add}>
                选择目录
              </button>
            </>
          )}
        </main>
      );
    const base = versions[0];
    return (
      <main>
        <div className="bread">
          <BookMarked />
          <div className="trail" title={cur.path}>
            {[project(cur), ...dir(cur).split("/").filter(Boolean)].map(
              (part, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <ChevronRight size={13} />}
                  {part}
                </React.Fragment>
              ),
            )}
          </div>
          {cur.branch && (
            <button
              className="branch"
              title={cur.root}
              onClick={() => setTab("trees")}
            >
              <GitBranch size={13} />
              <span className="clip">{cur.branch}</span>
              <ChevronDown size={13} />
            </button>
          )}
        </div>
        <div className="fileTitle">
          <div className="docico">
            <FileText size={23} />
          </div>
          <strong>{tail(cur.rel)}</strong>
          <span className="tag">{label(cur)}</span>
          {draft && (
            <span className="tag orange">{conflict ? "外部变更" : "草稿"}</span>
          )}
          <div className="push" />
          {tab === "edit" ? (
            <button
              className="primary"
              disabled={!draft || busy}
              onClick={review}
            >
              <Save />
              检查改动
            </button>
          ) : (
            <button className="primary" onClick={() => setTab("edit")}>
              <PenLine />
              编辑
            </button>
          )}
        </div>
        <div className="tabs">
          {tabs.map(([id, text, Icon]) => (
            <button
              key={id}
              className={tab === id ? "on" : ""}
              onClick={() => setTab(id)}
            >
              <Icon />
              {text}
              {id === "trees" && <em>{versions.length}</em>}
            </button>
          ))}
          <div className="push" />
          {ib("复制全文", Copy, () => copy(cur.text))}
          {ib("专注阅读", focus ? Minimize : Maximize, () => setFocus(!focus))}
        </div>
        <div
          id="reader"
          className="scroll"
          ref={reader}
          onScroll={(e) => {
            if (tab === "view") {
              const top = e.currentTarget.getBoundingClientRect().top + 60;
              let n = 0;
              e.currentTarget.querySelectorAll("h1,h2,h3").forEach((h, i) => {
                if (h.getBoundingClientRect().top < top) n = i;
              });
              setActive(n);
            }
          }}
        >
          {tab === "view" && (
            <article>
              <Markdown
                remarkPlugins={[remarkGfm]}
                skipHtml
                components={{
                  a: ({ href, children }) => link(href, children),
                  img: ({ alt }) => <span>{alt}</span>,
                }}
              >
                {cur.text || "文件为空"}
              </Markdown>
            </article>
          )}
          {tab === "raw" && (
            <div className="raw">
              {cur.text.split("\n").map((l, i) => (
                <div className={i + 1 === line ? "found" : ""} key={i}>
                  <b>{i + 1}</b>
                  <span>{l}</span>
                </div>
              ))}
            </div>
          )}
          {tab === "edit" && (
            <>
              <div className="editbar">
                <Info />
                {conflict
                  ? "磁盘已更新，保存前需重新核对"
                  : "⌘ S 查看差异，确认后写入磁盘"}
                <div className="push" />
                <button
                  className="link"
                  disabled={!draft}
                  onClick={() => update(cur.path, "", "")}
                >
                  放弃草稿
                </button>
              </div>
              <textarea
                autoFocus
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                aria-label="编辑规则"
                value={cur.text}
                onChange={(e) => {
                  const original = draft?.base ?? cur.text;
                  const value = e.currentTarget.value;
                  update(
                    cur.path,
                    original.includes("\r\n")
                      ? value.replace(/\n/g, "\r\n")
                      : value,
                    original,
                  );
                }}
              />
            </>
          )}
          {tab === "trees" && (
            <section className="works">
              <h2>工作树对比</h2>
              <p>
                {versions.length} 份文件 ·{" "}
                {new Set(versions.map((x) => x.text)).size} 种内容
              </p>
              {versions.map((f) => (
                <div
                  className={"work " + (cur === f ? "picked" : "")}
                  key={f.path}
                >
                  <div className="grow">
                    <button className="pick" onClick={() => select(f)}>
                      <GitBranch />
                      {f.branch || project(f)}
                    </button>
                    <small>{short(f.root)}</small>
                  </div>
                  <span
                    className={"tag " + (f.text === base.text ? "" : "orange")}
                  >
                    {base === f
                      ? "基准"
                      : f.text === base.text
                        ? "一致"
                        : "有差异"}
                  </span>
                  {base !== f && (
                    <button
                      className="light"
                      onClick={() =>
                        show({
                          type: "diff",
                          title:
                            "对比工作树 · " + (base.branch || project(base)),
                          path: f.path,
                          before: base.text,
                          after: f.text,
                        })
                      }
                    >
                      对比
                    </button>
                  )}
                </div>
              ))}
            </section>
          )}
          {tab === "history" && (
            <section className="works">
              <h2>保存历史</h2>
              <p>本机保存前的原文 · 最近 50 次</p>
              {!history.length && <div className="empty">还没有保存记录</div>}
              {history.map((v) => (
                <div className="work" key={v.id}>
                  <div className="grow">
                    {when(v.time)}
                    <small>
                      {v.text.split("\n")[0].slice(0, 50) || "空行"}
                    </small>
                  </div>
                  <button
                    className="light"
                    onClick={() =>
                      show({
                        type: "diff",
                        title: "对比历史版本",
                        before: disk!.text,
                        after: v.text,
                        path: cur.path,
                        action: "restore",
                      })
                    }
                  >
                    对比与恢复
                  </button>
                </div>
              ))}
            </section>
          )}
        </div>
      </main>
    );
  }
  function popupContent(p: Popup) {
    const close = () => {
      if (!busy) show(null);
    };
    const cancel = (
      <button className="light" onClick={close}>
        取消
      </button>
    );
    if (p.type === "diff")
      return (
        <Modal title={p.title} close={close}>
          <p className="notice">{p.path}</p>
          <Diff before={p.before} after={p.after} />
          {p.action && (
            <>
              <p className="notice">
                {p.action === "merge"
                  ? "上方是最新磁盘内容与草稿的差异。保留草稿后，请手动合并外部变更，再次检查后保存。"
                  : p.action === "restore"
                    ? "载入历史版本将替换本页草稿。检查并保存后才会写入磁盘。"
                    : "仅修改上述原文件，替换前会备份至本机数据库。"}
              </p>
              <div className="actions">
                {cancel}
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => apply(p)}
                >
                  {p.action === "merge"
                    ? "保留草稿并重新编辑"
                    : p.action === "restore"
                      ? "载入历史草稿"
                      : "确认保存"}
                </button>
              </div>
            </>
          )}
        </Modal>
      );
    if (p.type === "combined")
      return (
        <Modal title="预计组合规则" close={close}>
          {target && <Combined nodes={nodes} target={target} />}
        </Modal>
      );
    if (p.type === "hiddenProjects")
      return (
        <Modal title="已隐藏的项目" close={close}>
          {data.removed.map((key) => (
            <div className="work" key={key}>
              <div className="grow">
                {tail(key)}
                <small>{key}</small>
              </div>
              <button
                className="light"
                disabled={busy}
                onClick={() => hide(key, false)}
              >
                <Eye size={15} />
                重新显示
              </button>
            </div>
          ))}
        </Modal>
      );
    if (p.type === "quit")
      return (
        <Modal compact title="还有未保存的草稿" close={close}>
          <p>
            关闭会丢失 {Object.keys(drafts).length + Number(memoryDirty)}{" "}
            份本次编辑的草稿。
          </p>
          <div className="actions">
            {cancel}
            <button
              className="light"
              onClick={() => getCurrentWindow().destroy().catch(fail)}
            >
              放弃并关闭
            </button>
          </div>
        </Modal>
      );
    return (
      <Modal title="关于与帮助" close={close}>
        <About />
        <section className="help">
          {data.warnings.length > 0 && (
            <>
              <h3>需要留意</h3>
              <p>{data.warnings.join(" · ")}</p>
            </>
          )}
          <h3>项目与隐私</h3>
          <p>
            按导入范围读取本地资源，Skills 和 MCP 仅供查看。载入个人规则后会读取
            ~/.codex 下的 AGENTS.md 和
            AGENTS.override.md，可在侧栏停用。项目选择、常用标记、隐藏状态和保存前的原文保存在本机
            SQLite。隐藏项目后仍保留历史。
          </p>
          <h3>预计加载顺序</h3>
          <p>
            按选定工作目录显示全局、仓库、目录规则。同级优先非空
            AGENTS.override.md。按默认限制估算，草稿参与预览，未解析额外配置或当前会话。点击规则间的链接跳转，其他引用复制地址。
          </p>
          <h3>快捷键</h3>
          <p>⌘ K 搜索　　⌘ S 检查改动　　Esc 退出搜索或弹窗</p>
        </section>
      </Modal>
    );
  }
  return (
    <div className={page === "rule" ? "withRules" : undefined}>
      <Desktop
        fold={fold}
        toggleMenu={() => setFold(!fold)}
        data={data}
        page={page}
        go={setPage}
        loading={loading || busy}
        reload={reload}
        updateSources={(sources) => setData((prev) => ({ ...prev, sources }))}
        info={() => show({ type: "info" })}
        add={add}
        toggleFavorite={toggleFavorite}
        hideProject={hideProject}
        showHidden={() => show({ type: "hiddenProjects" })}
        scan={scan}
        setScan={setScan}
        search={globalSearch}
        setSearch={searchAll}
        openRule={(f, history, line) => {
          clearSearch();
          setFocus(false);
          collapse(false);
          select(f, false, line);
          if (history) setTab("history");
          setPage("rule");
        }}
        notify={toast}
        error={fail}
        setMemoryDirty={setMemoryDirty}
      />
      {page === "rule" && (
        <div className="classic ruleDock" inert={scan || globalSearch}>
          <header>
            {ib(fold ? "展开边栏" : "折叠边栏", PanelLeft, () =>
              setFold(!fold),
            )}
            <strong>规则管理</strong>
            {ib("切换项目栏", FolderTree, () => {
              if (search) clearSearch();
              else collapse(!collapsed);
              setFocus(false);
            })}
            <label className="search">
              <Search size={18} />
              <input
                ref={queryRef}
                placeholder="搜索规则、文件或项目…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => {
                  setSearch(true);
                  collapse(false);
                  setFocus(false);
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    matches[0] &&
                    !e.nativeEvent.isComposing
                  )
                    select(matches[0].f, false, matches[0].line);
                }}
              />
            </label>
            <button className="light" onClick={() => searchAll(true)}>
              全局搜索 ⌘ K
            </button>
            <button className="primary" onClick={() => setScan(true)}>
              全局扫描
            </button>

            <div className="push" />
            <button className="local" onClick={() => show({ type: "info" })}>
              {data.warnings.length ? <CircleAlert color="#dc8b21" /> : <i />}
              {loading
                ? "扫描中"
                : data.warnings.length
                  ? "扫描提示"
                  : "本地同步"}
            </button>
            <button
              className="ib"
              title="重新扫描"
              disabled={loading}
              onClick={() => reload().then((ok) => ok && toast("已重新扫描"))}
            >
              <RotateCw className={loading ? "spin" : ""} />
            </button>
            <span className="divider" />
            {ib("关于与帮助", Info, () => show({ type: "info" }))}
          </header>
          <div
            className={
              "layout " +
              (focus
                ? "focus"
                : collapsed
                  ? "toggled"
                  : search
                    ? "searching"
                    : "")
            }
          >
            {search ? finder() : drawTree()}
            {content()}
            {cur && target && (
              <Inspector
                cur={cur}
                target={target}
                options={options}
                nodes={nodes}
                select={select}
                copy={copy}
                active={active}
                combined={() => show({ type: "combined" })}
                jump={(i) => {
                  setTab("view");
                  requestAnimationFrame(() => {
                    reader.current
                      ?.querySelectorAll("h1,h2,h3")
                      [i]?.scrollIntoView({ block: "start" });
                    setActive(i);
                  });
                }}
              />
            )}
          </div>
        </div>
      )}
      <div className="classic">
        {popup && popupContent(popup)}
        {error ? (
          <button className="error" onClick={() => setError("")}>
            <CircleAlert />
            {error}
            <X />
          </button>
        ) : (
          message && (
            <div id="toast" className="show">
              <Check /> {message}
            </div>
          )
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
