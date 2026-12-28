import { FavoriteButton, ProjectFilter } from "./ProjectFavorites";
import { useEffect, useState, useMemo, useRef, ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Star,
  Layers,
  PanelLeft,
  Search,
  Plus,
  LayoutDashboard,
  Layers3,
  Clock3,
  Copy,
  Power,
  ChevronRight,
  Folder,
  FolderGit2,
  Settings2,
  History,
  Monitor,
  ScanLine,
  RefreshCw,
  Info,
  Eye,
  ShieldCheck,
  Server,
  X,
  ListFilter,
  LockKeyhole,
  FileText,
  SquarePen,
  LucideIcon,
  CheckCircle2,
  FolderOpen,
} from "lucide-react";
import type { Doc, Snapshot } from "./model";
import { tail, short, when, size, projectOrder } from "./model";
import {
  type Scope,
  scopeNames,
  Item,
  Kind,
  Page,
  Group,
  kinds,
  labels,
  formatTime,
  duplicates,
  resources,
  matches,
  origin,
} from "./resources";
import { Tile, Badge, skin, icons, Art } from "./Tiles";
import { HideButton, HideProjectButton } from "./HideButton";
import { ScopeLabel, ScopeSelect, ScopeLegend } from "./ScopeHelp";
import { Scanner } from "./Scanner";
import { MemoryEditor } from "./MemoryEditor";
import { version } from "../package.json";
import "./dashboard.css";
type Props = {
  fold: boolean;
  toggleMenu: () => void;
  data: Snapshot;
  updateSources: (sources: Snapshot["sources"]) => void;
  page: Page;
  go: (p: Page) => void;
  loading: boolean;
  reload: () => Promise<unknown>;
  info: () => void;
  add: () => void;
  toggleFavorite: (key: string) => void;
  hideProject: (k: string) => void;
  showHidden: () => void;
  scan: boolean;
  setScan: (b: boolean) => void;
  search: boolean;
  setSearch: (b: boolean) => void;
  openRule: (d: Doc, history: boolean, line: number) => void;
  notify: (m: string) => void;
  error: (m: unknown) => void;
  setMemoryDirty: (b: boolean) => void;
};
function Heading({
  title,
  sub,
  children,
}: {
  title: string;
  sub: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {children}
    </div>
  );
}
function panelTitle(title: string, link?: string, click?: () => void) {
  return (
    <div className="panelTitle">
      <h3>{title}</h3>
      {click && (
        <button className="link" onClick={click}>
          {link}
          <ChevronRight />
        </button>
      )}
    </div>
  );
}
function recent(items: Item[]) {
  const seen = new Set<string>();
  return items.filter((x) => {
    const key =
      x.kind === "mcp" ? "mcp" : x.key + "|" + x.name + "|" + x.source;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function unique<T>(xs: T[]) {
  return [...new Set(xs)];
}
function row(r: Item, click: () => void, picked = false) {
  return (
    <button
      className={"row " + (picked ? "picked" : "")}
      key={r.id}
      title={r.path}
      onClick={click}
    >
      <Tile k={r.kind} />
      <span className="grow">
        <b>{r.name}</b>
        <small>
          {origin(r)}
          {r.transport ? " · " + r.transport : ""}
        </small>
      </span>
      {r.enabled === false ? (
        <span className="status">已停用</span>
      ) : (
        <ChevronRight />
      )}
    </button>
  );
}
function findBox(
  q: string,
  set: (v: string) => void,
  placeholder = "筛选名称、路径或内容",
) {
  return (
    <label className="find">
      <Search />
      <input
        type="text"
        value={q}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
      />
      {q && (
        <button aria-label="清除" onClick={() => set("")}>
          <X />
        </button>
      )}
    </label>
  );
}
function pills(xs: Item[], value: Kind | "", set: (k: Kind | "") => void) {
  return (
    <div className="pills">
      {(["", ...kinds] as const).map((k) => (
        <button
          className={k === value ? "picked" : ""}
          key={k}
          onClick={() => set(k)}
        >
          {k ? labels[k] : "全部"}{" "}
          <small>{k ? xs.filter((x) => x.kind === k).length : xs.length}</small>
        </button>
      ))}
    </div>
  );
}
function inBatch(r: Item, g: Group) {
  if (g.roots.length)
    return (
      r.key === g.key &&
      g.roots.some((root) => r.path.startsWith(root + "/")) &&
      (r.kind === "rule" ? g.rules > 0 : g.skills > 0)
    );
  return (
    r.source === g.title || (g.key === "skills" && r.source === "系统技能")
  );
}
export function Desktop(props: Props) {
  const {
    page,
    fold,
    data,
    setSearch,
    search,
    scan,
    setScan,
    openRule,
    info,
    add,
    loading,
    notify,
    error,
    reload,
  } = props;
  const [q, Q] = useState(""),
    [project, P] = useState(""),
    [scope, S] = useState<Scope | "">(""),
    [kind, K] = useState<Kind | "">(""),
    [id, ID] = useState(""),
    [filter, Filter] = useState("");
  const [term, setTerm] = useState(""),
    [searchKind, setSearchKind] = useState<Kind | "">(""),
    [batch, Batch] = useState<Group[]>([]);
  const [changingMemory, setChangingMemory] = useState(false);
  async function hideMemory(path: string, hidden: boolean) {
    if (changingMemory || loading) return;
    setChangingMemory(true);
    try {
      await invoke("hide_memory", { path, hidden });
      if (await reload()) {
        notify(
          hidden ? "已隐藏记忆，可在「修改历史」中重新显示" : "已重新显示记忆",
        );
      }
    } catch (e) {
      error(e);
    } finally {
      setChangingMemory(false);
    }
  }
  const [memory, edit] = useState<{ item?: Item; history?: boolean }>();
  const shown = useMemo(() => resources(data), [data]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [projectQuery, setProjectQuery] = useState("");
  const compare = useMemo(() => projectOrder(data.favorites), [data.favorites]);
  const ps = useMemo(
    () =>
      data.projects
        .map((key) => ({
          key,
          count: shown.filter((x) => x.key === key).length,
        }))
        .sort((a, b) => compare(a.key, b.key)),
    [shown, data, compare],
  );
  useEffect(() => {
    if (project && !data.projects.includes(project)) P("");
  }, [data.projects, project]);
  const dups = useMemo(() => duplicates(shown), [shown]);
  const stamp = useMemo(() => new Date().toTimeString().slice(0, 5), [data]);
  const favorites = ps.filter((p) => data.favorites.includes(p.key));
  const needle = projectQuery.trim().toLowerCase();
  const displayed = (onlyFavorites ? favorites : ps).filter((p) =>
    p.key.toLowerCase().includes(needle),
  );
  const tree = page === "projects",
    context = tree
      ? displayed.find((p) => p.key === project)?.key || displayed[0]?.key || ""
      : project;
  const target = shown.filter(
    (r) =>
      (context ? r.key === context : !tree) &&
      (!batch.length || batch.some((g) => inBatch(r, g))),
  );
  const pageKind = kinds.find((k) => k === page) || kind;
  const results = target.filter(
    (r) =>
      (!pageKind || r.kind === pageKind) &&
      (!scope || r.scope === scope) &&
      (filter !== "off" || r.enabled === false) &&
      matches(r, q),
  );
  const list =
    filter === "dup"
      ? dups
          .map((group) => group.find((r) => results.includes(r)))
          .filter((r): r is Item => !!r)
      : results;
  const active = list.find((r) => r.id === id) || list[0];
  const globalResults = search ? shown.filter((r) => matches(r, term)) : [];
  const hits = globalResults.filter(
    (r) => !searchKind || r.kind === searchKind,
  );
  const main = useRef<HTMLElement>(null);
  function go(t: Page, key = "", rid = "", f = "") {
    if (page !== "projects" || t !== "projects") {
      setOnlyFavorites(false);
      setProjectQuery("");
    }
    props.go(t);
    Q("");
    P(key);
    K("");
    S("");
    Filter(f);
    ID(rid);
    Batch([]);
    setSearch(false);
    main.current?.scrollTo(0, 0);
  }
  function details(r: Item, history = false, needle = "") {
    go(r.kind, "", r.id);
    if (r.doc) {
      const index = needle.trim()
        ? r.text.toLowerCase().indexOf(needle.trim().toLowerCase())
        : -1;
      openRule(
        r.doc,
        history,
        index < 0 ? 0 : r.text.slice(0, index).split("\n").length,
      );
    }
    if (history && r.kind === "memory") edit({ item: r, history: true });
  }
  useEffect(() => {
    if (search) {
      setTerm("");
      setSearchKind("");
    }
  }, [search]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSearch(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    document
      .querySelector(".hub .scroll .picked")
      ?.scrollIntoView({ block: "nearest" });
  }, [page, active?.id]);
  function nav(
    t: Page,
    title: string,
    I: LucideIcon,
    n?: number,
    hint?: string,
  ) {
    return (
      <button
        key={t}
        className={
          "nav " +
          (page === t ? "sel " : "") +
          (hint && !fold ? "explained" : "")
        }
        title={hint ? title + " · " + hint : title}
        aria-current={page === t ? "page" : undefined}
        aria-label={title}
        onClick={() => go(t)}
      >
        <I />
        <span>
          {title}
          {hint && <small>{hint}</small>}
        </span>
        {n !== undefined && <small>{n}</small>}
      </button>
    );
  }
  function projectLink(x: { key: string; count: number }) {
    return (
      <button
        title={x.key}
        className={"plink " + (context === x.key ? "picked" : "")}
        key={x.key}
        onClick={() => go("projects", x.key)}
      >
        <Folder />
        <span>{tail(x.key)}</span>
        <small>{x.count}</small>
      </button>
    );
  }
  const start = () => setScan(true);
  function overview() {
    const parts = scopeNames
      .map((n, i) => ({
        n,
        count: shown.filter((r) => r.scope === n).length,
        color: ["#4269f5", "#31bea4", "#9c81f5", "#ffb461", "#99afcb"][i],
      }))
      .filter((a) => a.count);
    let offset = 0;
    return (
      <div className="page">
        <Heading
          title="资源总览"
          sub={
            shown.length
              ? "已收录 " + ps.length + " 个项目中的资源及本机共享配置"
              : "选择扫描范围，查找本机的规则、记忆、Skills 和 MCP 服务。"
          }
        >
          <span className="stamp">
            <Clock3 />
            {loading ? "正在读取本机资源" : "最近刷新　" + stamp}
          </span>
        </Heading>
        <div className="metrics">
          {kinds.map((k, i) => {
            const xs = shown.filter((r) => r.kind === k),
              nums = [
                unique(xs.filter((r) => r.key).map((r) => r.key)).length +
                  " 个项目",
                xs.length ? "Markdown · 本地存储" : "暂无本地记忆",
                unique(xs.map((r) => r.name)).length + " 个技能名",
                xs.filter((r) => r.enabled).length +
                  " 已启用 · " +
                  xs.filter((r) => !r.enabled).length +
                  " 已停用",
              ];
            return (
              <button key={k} style={skin(k)} onClick={() => go(k)}>
                <span>
                  {labels[k]}
                  <ChevronRight />
                </span>
                <strong>{xs.length}</strong>
                <small>{nums[i]}</small>
                <Art k={k} />
              </button>
            );
          })}
        </div>
        {!shown.length ? (
          <section className="panel getting">
            <span className="tile">
              <Layers />
            </span>
            <h2>{loading ? "正在读取资源…" : "从一个项目开始"}</h2>
            <p>
              全局扫描可以一次发现多个项目。选择要导入的来源后，AgentLens
              会在下次启动时重新加载。
            </p>
            <div className="line">
              <button className="primary" disabled={loading} onClick={start}>
                <ScanLine />
                扫描本机资源
              </button>
              <button className="btn" disabled={loading} onClick={add}>
                <FolderOpen />
                选择项目目录
              </button>
            </div>
            {!!data.removed.length && (
              <button className="link" onClick={props.showHidden}>
                查看已隐藏的项目
              </button>
            )}
          </section>
        ) : (
          <div className="dash">
            <section className="panel recent">
              {panelTitle("最近修改", "查看全部", () => go("all"))}
              <div className="tr labels">
                <span>资源名称</span>
                <span>类型</span>
                <span>修改时间</span>
              </div>
              {recent(shown)
                .slice(0, 6)
                .map((r) => (
                  <button
                    key={r.id}
                    className="tr"
                    onClick={() => (r.kind === "mcp" ? go("mcp") : details(r))}
                  >
                    <div className="inline">
                      <Tile k={r.kind} />
                      <span className="grow">
                        <b>{r.kind === "mcp" ? "config.toml" : r.name}</b>
                        <small>
                          {r.kind === "mcp" ? "~/.codex · MCP 配置" : origin(r)}
                        </small>
                      </span>
                    </div>
                    <span>
                      <Badge k={r.kind} />
                    </span>
                    <time>{formatTime(r.time)}</time>
                  </button>
                ))}
            </section>
            <div className="dashright">
              <section className="panel distr">
                {panelTitle("资源分布")}
                <div className="distribution">
                  <div className="ring">
                    <svg viewBox="0 0 120 120">
                      <circle
                        cx="60"
                        cy="60"
                        r="49"
                        stroke="#edf1f7"
                        strokeWidth="13"
                        fill="none"
                      />
                      {parts.map(({ count, n, color }) => {
                        const f = (count / shown.length) * 100;
                        const from = offset;
                        offset += f;
                        return (
                          <circle
                            key={n}
                            pathLength="100"
                            cx="60"
                            cy="60"
                            r="49"
                            stroke={color}
                            strokeDasharray={Math.max(0.12, f - 0.75) + " 100"}
                            strokeDashoffset={-from}
                            strokeWidth="13"
                            fill="none"
                            transform="rotate(-90 60 60)"
                          />
                        );
                      })}
                    </svg>
                    <span>
                      <strong>{shown.length}</strong>
                      <small>全部资源</small>
                    </span>
                  </div>
                  <div className="legend">
                    {parts.map((a) => (
                      <ScopeLegend
                        key={a.n}
                        scope={a.n}
                        color={a.color}
                        count={a.count}
                        onClick={() => {
                          go("all");
                          S(a.n);
                        }}
                      />
                    ))}
                  </div>
                </div>
              </section>
              <section className="panel issues">
                {panelTitle("值得关注")}
                <button onClick={() => go("skill", "", "", "dup")}>
                  <span className="tile orange">
                    <Copy />
                  </span>
                  <span className="grow">
                    <b>重复技能</b>
                    <small>同名且内容相同</small>
                  </span>
                  <strong>{dups.length} 组</strong>
                  <ChevronRight />
                </button>
                <button onClick={() => go("mcp", "", "", "off")}>
                  <span className="tile gray">
                    <Power />
                  </span>
                  <span className="grow">
                    <b>已停用的 MCP</b>
                    <small>按配置状态统计</small>
                  </span>
                  <strong>
                    {shown.filter((r) => r.kind === "mcp" && !r.enabled).length}{" "}
                    项
                  </strong>
                  <ChevronRight />
                </button>
              </section>
            </div>
          </div>
        )}
      </div>
    );
  }
  function scopeSelect() {
    return (
      <ScopeSelect
        value={scope}
        onChange={S}
        options={unique(shown.map((r) => r.scope))}
      />
    );
  }
  function projectSelect() {
    return (
      <select
        aria-label="选择项目"
        value={project}
        onChange={(e) => P(e.target.value)}
      >
        <option value="">全部项目</option>
        {ps.map(({ key }) => (
          <option value={key} key={key}>
            {tail(key)} · {short(key)}
          </option>
        ))}
      </select>
    );
  }
  function catalog() {
    return (
      <div className={"catalog " + (tree ? "tree" : "")}>
        {tree && (
          <div className="projectList">
            <h3>
              项目管理 <small>{ps.length}</small>
            </h3>
            <input
              type="search"
              className="projectQuery"
              aria-label="搜索项目名称或路径"
              placeholder="搜索名称或路径"
              value={projectQuery}
              onChange={(e) => setProjectQuery(e.target.value)}
            />
            <ProjectFilter
              total={ps.length}
              count={favorites.length}
              only={onlyFavorites}
              change={setOnlyFavorites}
            />
            {displayed.map((x) => (
              <div className="projectEntry" key={x.key}>
                {projectLink(x)}
                <FavoriteButton
                  project={x.key}
                  selected={data.favorites.includes(x.key)}
                  disabled={loading}
                  toggle={(key) => {
                    P(context);
                    props.toggleFavorite(key);
                  }}
                />
              </div>
            ))}
            <button className="btn full" disabled={loading} onClick={add}>
              <Plus />
              添加项目
            </button>
            {!!data.removed.length && (
              <button className="btn full" onClick={props.showHidden}>
                已隐藏 {data.removed.length}
              </button>
            )}
          </div>
        )}
        <div className="page" key={context}>
          <Heading
            title={
              tree
                ? context
                  ? tail(context)
                  : needle
                    ? "没有匹配的项目"
                    : onlyFavorites
                      ? "暂无常用项目"
                      : "暂无项目"
                : "全部资源"
            }
            sub={
              tree
                ? short(context) ||
                  (needle || onlyFavorites
                    ? ""
                    : "选择本地项目或通过全局扫描导入。")
                : "跨项目和个人来源搜索规则、记忆、Skills 和 MCP 服务"
            }
          >
            {tree && context && (
              <HideProjectButton
                project={context}
                data={data}
                variant="catalog"
                disabled={loading}
                onHide={props.hideProject}
              />
            )}
          </Heading>
          {tree && !context && (needle || onlyFavorites) ? (
            <section className="panel empty">
              <Star size={26} />
              {needle
                ? "请尝试其他名称或路径。"
                : "在全部项目中点击星标，即可将项目设为常用。"}
              <button
                className="btn"
                onClick={() => {
                  setOnlyFavorites(false);
                  setProjectQuery("");
                }}
              >
                显示全部项目
              </button>
            </section>
          ) : tree && !context ? (
            <section className="panel empty">
              <FolderOpen />
              {data.removed.length
                ? "可以重新显示已隐藏的项目，或添加新项目。"
                : "添加项目后，可在这里查看它的规则和技能。"}
              <div className="line">
                {!!data.removed.length && (
                  <button className="btn" onClick={props.showHidden}>
                    查看已隐藏的项目
                  </button>
                )}
                <button className="primary" disabled={loading} onClick={add}>
                  <Plus />
                  添加项目
                </button>
              </div>
            </section>
          ) : (
            <>
              {!!batch.length && (
                <div className="hint batch">
                  <CheckCircle2 />
                  本次扫描所选
                  <div className="spacer" />
                  <button className="link" onClick={() => go("all")}>
                    显示全部资源
                  </button>
                </div>
              )}
              {pills(target, kind, K)}
              <div className="line toolbar">
                {findBox(q, Q)}
                {scopeSelect()}
                {!tree && projectSelect()}
                <div className="spacer" />
                <small>{list.length} 项</small>
              </div>
              <section className="panel table">
                <div className="labels">
                  <span>资源名称与路径</span>
                  <span>类型</span>
                  <ScopeLabel />
                  <span>修改时间</span>
                  <span />
                </div>
                {list.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => details(r, false, q)}
                    title={r.path}
                  >
                    <div className="inline">
                      <Tile k={r.kind} />
                      <span className="grow">
                        <b>{r.name}</b>
                        <small>{short(r.path)}</small>
                      </span>
                    </div>
                    <span>
                      <Badge k={r.kind} />
                    </span>
                    <ScopeLabel scope={r.scope} inRow />
                    <time>{formatTime(r.time)}</time>
                    <ChevronRight />
                  </button>
                ))}
                {!list.length && empty()}
              </section>
            </>
          )}
        </div>
      </div>
    );
  }
  function empty() {
    return (
      <div className="empty">
        <Search />
        暂无匹配的资源
        <div className="line">
          <button className="btn" onClick={() => go(page, tree ? context : "")}>
            清除筛选
          </button>
          <button className="primary" onClick={start}>
            全局扫描
          </button>
        </div>
      </div>
    );
  }
  function detail(r: Item) {
    const same = shown.filter((x) => x.name === r.name && x.kind === "skill");
    return (
      <div className="detail">
        <article key={r.id}>
          <div className="line">
            <Badge k={r.kind} />
            <div className="spacer" />
            {r.kind === "memory" ? (
              <>
                <button
                  className="btn"
                  onClick={() => edit({ item: r, history: true })}
                >
                  <History />
                  历史
                </button>
                <HideButton
                  variant="catalog"
                  label="隐藏记忆"
                  disabled={loading || changingMemory}
                  onHide={() => hideMemory(r.path, true)}
                  hint={() => (
                    <>
                      <strong>隐藏 · {r.name}</strong>
                      <div>仅在看板中隐藏这条记忆，本地文件不变。</div>
                      <div>可在「修改历史 → 已隐藏的记忆」中重新显示。</div>
                    </>
                  )}
                />
                <button className="primary" onClick={() => edit({ item: r })}>
                  <SquarePen />
                  编辑
                </button>
              </>
            ) : (
              <span className="readonly">
                <LockKeyhole />
                只读
              </span>
            )}
          </div>
          <h2>{r.name}</h2>
          <code className="path">{short(r.path)}</code>
          {r.kind === "mcp" ? (
            <>
              <div className="statebox">
                <Server />
                <span className="grow">
                  <b>{r.enabled ? "配置已启用" : "配置已停用"}</b>
                  <small>{r.transport} · 配置快照</small>
                </span>
              </div>
              <h4>配置预览</h4>
              <pre>
                {"[mcp_servers." +
                  JSON.stringify(r.name) +
                  "]\n" +
                  (r.transport === "HTTP"
                    ? 'url = "••••••"'
                    : r.transport === "stdio"
                      ? 'command = "••••••"'
                      : "") +
                  "\nenabled = " +
                  r.enabled}
              </pre>
              <p>
                仅显示配置状态，未测试连接。命令、参数、地址和环境变量值已隐藏。
              </p>
            </>
          ) : (
            <>
              <h4>{r.kind === "skill" ? "SKILL.md" : "记忆内容"}</h4>
              <pre className="note">{r.text || "（空文件）"}</pre>
            </>
          )}
        </article>
        <aside className="properties">
          {r.kind === "skill" && (
            <>
              <h3>同名技能 · {same.length} 份</h3>
              <p>按 SKILL.md 原文比对</p>
              <div className="copies">
                {same.map((x) => (
                  <button
                    className={x.id === r.id ? "picked" : ""}
                    key={x.id}
                    title={x.path}
                    onClick={() => details(x)}
                  >
                    <span>
                      {origin(x)}
                      <small>
                        {x.id === r.id
                          ? "当前文件"
                          : x.text === r.text
                            ? "内容相同"
                            : "内容不同"}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              <h4>技能目录</h4>
              <div className="box">
                <div className="item">
                  <FileText />
                  SKILL.md
                </div>
                {r.folders?.map((d) => (
                  <div className="item" key={d}>
                    <Folder />
                    {d}/
                  </div>
                ))}
              </div>
            </>
          )}
          <h4>属性</h4>
          <div className="prop">
            <span>资源来源</span>
            <b>{r.source}</b>
          </div>
          <div className="prop">
            <ScopeLabel />
            <b>
              <ScopeLabel scope={r.scope} />
            </b>
          </div>
          {[
            ["修改时间", when(r.time)],
            ...(r.kind === "mcp"
              ? []
              : [
                  ["文件大小", size(r.text)],
                  ["总行数", r.text.split("\n").length + " 行"],
                ]),
          ].map(([a, b]) => (
            <div key={a} className="prop">
              <span>{a}</span>
              <b>{b}</b>
            </div>
          ))}
          {r.key && (
            <button className="btn full" onClick={() => go("projects", r.key)}>
              <FolderGit2 />
              查看所在项目
            </button>
          )}
        </aside>
      </div>
    );
  }
  function browserPage(k: Kind) {
    return (
      <div className="browser">
        <div className="listpane">
          <div className="listhead">
            <h2>
              {labels[k]}{" "}
              <small>
                {list.length}
                {filter === "dup" ? " 组" : ""}
              </small>
              {k === "memory" && (
                <button className="link" onClick={() => edit({})}>
                  <Plus />
                  本地笔记
                </button>
              )}
            </h2>
            {findBox(q, Q)}
            <div className="line">
              {scopeSelect()}
              {k === "skill" && projectSelect()}
            </div>
            {k !== "memory" && (
              <button
                className={"filter " + (filter ? "picked" : "")}
                onClick={() =>
                  Filter(filter ? "" : k === "skill" ? "dup" : "off")
                }
              >
                <ListFilter />
                {k === "skill" ? "仅看重复组" : "仅看已停用"}
                {filter && <X />}
              </button>
            )}
          </div>
          <div className="scroll">
            {list.map((r) => row(r, () => ID(r.id), active?.id === r.id))}
          </div>
        </div>
        {k === "memory" && !shown.some((x) => x.kind === "memory") ? (
          <div className="empty">
            <Tile k="memory" />
            <h2>暂无本地记忆</h2>
            <p>
              通过全局扫描导入 ~/.codex/memories 里的 Markdown 文件，
              <br />
              也可以新建仅保存在 AgentLens 的本地笔记。
            </p>
            <div className="line">
              <button className="primary" onClick={start}>
                全局扫描
              </button>
              <button className="btn" onClick={() => edit({})}>
                <Plus />
                新建笔记
              </button>
            </div>
          </div>
        ) : active ? (
          detail(active)
        ) : (
          empty()
        )}
      </div>
    );
  }
  function settings() {
    return (
      <div className="page narrow">
        <Heading
          title="设置"
          sub={"AgentLens v" + version + " · 数据存储在本机"}
        >
          <button className="btn" onClick={info}>
            关于与帮助
          </button>
        </Heading>
        <section className="panel padded">
          <h3>扫描范围</h3>
          <p>
            在全局扫描中添加目录，勾选要查找的资源。取消勾选不会移除已导入的内容。
          </p>
          {data.sources
            .filter((s) => s.enabled || s.custom)
            .map((s) => (
              <div className="item" key={s.id}>
                <span className="grow">
                  <b>{s.label}</b>
                  <small title={s.path}>{short(s.path)}</small>
                </span>
                <button
                  className="btn"
                  disabled={loading}
                  onClick={async () => {
                    try {
                      if (s.custom) {
                        props.updateSources(
                          await invoke<Snapshot["sources"]>(
                            "forget_scan_path",
                            { path: s.path },
                          ),
                        );
                      } else {
                        await invoke("disable_source", { id: s.id });
                        await reload();
                      }
                      notify(
                        s.custom
                          ? "已移出扫描范围，已导入的项目不变"
                          : "已停止载入该来源",
                      );
                    } catch (e) {
                      error(e);
                    }
                  }}
                >
                  {s.custom ? "移出范围" : "停止载入"}
                </button>
              </div>
            ))}
          <button className="primary" onClick={start}>
            <ScanLine />
            全局扫描
          </button>
        </section>
        <section className="panel padded">
          <h3>本地数据</h3>
          <p>
            规则和 Markdown 记忆支持编辑与历史恢复。AgentLens
            笔记仅供本应用使用。Skills 和 MCP
            只读，技能脚本不会执行，服务不会启动。修改前的备份保存在本机，未加密。
          </p>
          <button className="btn" onClick={props.showHidden}>
            已隐藏的项目 · {data.removed.length}
          </button>
        </section>
        {!!data.warnings.length && (
          <section className="panel padded">
            <h3>扫描提示</h3>
            {data.warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </section>
        )}
      </div>
    );
  }
  function historyPage() {
    return (
      <div className="page narrow">
        <Heading
          title="修改历史"
          sub="按最近保存时间排列。打开文件可查看和恢复历史版本。"
        />
        <section className="panel">
          {panelTitle(
            "已隐藏的项目 · " + data.removed.length,
            data.removed.length ? "查看已隐藏的项目" : undefined,
            data.removed.length ? props.showHidden : undefined,
          )}
        </section>
        <section className="panel">
          {data.hidden_memory?.length > 0 && (
            <>
              {panelTitle("已隐藏的记忆")}
              {data.hidden_memory.map((path) => (
                <button
                  key={path}
                  className="row"
                  title={path}
                  disabled={loading || changingMemory}
                  onClick={() => hideMemory(path, false)}
                >
                  <span className="grow">
                    <b>{tail(path)}</b>
                    <small>{short(path)}</small>
                  </span>
                  <Eye />
                  重新显示
                </button>
              ))}
            </>
          )}
          {panelTitle("文件记录")}
          {data.recent.map((h) => {
            const r = shown.find((x) => x.path === h.path);
            return (
              <button
                className="row"
                key={h.path}
                disabled={!r}
                onClick={() => r && details(r, true)}
              >
                <History />
                <span className="grow">
                  <b>{r?.name || "未载入"}</b>
                  <small>{short(h.path)}</small>
                </span>
                <time>{when(h.time)}</time>
                <ChevronRight />
              </button>
            );
          })}
          {!data.recent.length && <div className="empty">暂无保存记录</div>}
        </section>
      </div>
    );
  }
  return (
    <>
      <div className="hub">
        <div inert={scan || search} className={"shell " + (fold ? "fold" : "")}>
          <aside className="sidebar">
            <button
              className="brand"
              aria-label="AgentLens"
              onClick={() => go("home")}
            >
              <Layers />
              <strong>AgentLens</strong>
            </button>
            <nav>
              {nav("home", "总览", LayoutDashboard)}
              {nav(
                "projects",
                "项目管理",
                FolderGit2,
                ps.length,
                "查看项目及工作树",
              )}
              {nav("all", "全部资源", Layers3, undefined, "跨项目搜索与筛选")}
              <h6>资源管理</h6>
              {kinds.map((k) =>
                nav(
                  k,
                  labels[k],
                  icons[k],
                  shown.filter((x) => x.kind === k).length,
                ),
              )}
            </nav>
            <div className="spacer" />
            {nav("history", "修改历史", History)}
            {nav("settings", "设置", Settings2)}
            <button className="profile" onClick={info} title="关于 AgentLens">
              <span className="profileIcon">
                <Monitor />
              </span>
              <span>
                <b>本机工作区</b>
                <small>
                  <i />
                  Codex · v{version}
                </small>
              </span>
            </button>
          </aside>
          {page !== "rule" && (
            <div className="workspace">
              <header>
                <button
                  className="icon collapse"
                  aria-label={fold ? "展开边栏" : "折叠边栏"}
                  onClick={props.toggleMenu}
                >
                  <PanelLeft />
                </button>
                <button className="search" onClick={() => setSearch(true)}>
                  <Search />
                  <span>搜索规则、记忆、Skills 和 MCP…</span>
                  <kbd>⌘ K</kbd>
                </button>
                <div className="spacer" />
                <button className="preview" onClick={info}>
                  {data.warnings.length ? (
                    <>
                      <Info />
                      扫描提示 {data.warnings.length}
                    </>
                  ) : (
                    <>
                      <ShieldCheck />
                      仅本机
                    </>
                  )}
                </button>
                <button
                  aria-label="刷新资源"
                  className="icon"
                  disabled={loading}
                  onClick={() => reload()}
                >
                  <RefreshCw className={loading ? "spin" : ""} />
                </button>
                <button disabled={loading} className="primary" onClick={start}>
                  <ScanLine />
                  全局扫描
                </button>
              </header>
              <main ref={main} key={page}>
                {page === "home"
                  ? overview()
                  : page === "projects" || page === "all"
                    ? catalog()
                    : page === "history"
                      ? historyPage()
                      : page === "settings"
                        ? settings()
                        : browserPage(page)}
              </main>
            </div>
          )}
        </div>
        {scan && (
          <Scanner
            sources={data.sources}
            updateSources={props.updateSources}
            close={() => setScan(false)}
            reload={reload}
            done={(groups) => {
              setScan(false);
              go("all");
              Batch(groups);
              notify("已更新所选来源，相同路径不会重复导入");
            }}
          />
        )}
        {search && (
          <div
            className="scrim"
            onMouseDown={(e) =>
              e.currentTarget === e.target && setSearch(false)
            }
          >
            <section
              role="dialog"
              aria-label="全局搜索"
              aria-modal="true"
              className="modal search"
            >
              <div className="modalhead">
                <h2>全局搜索</h2>
                <button
                  className="icon"
                  onClick={() => setSearch(false)}
                  aria-label="关闭"
                >
                  <X />
                </button>
              </div>
              <label className="find big">
                <Search />
                <input
                  autoFocus
                  placeholder="搜索资源名称、文件路径、分支或正文…"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.nativeEvent.isComposing &&
                      hits[0]
                    )
                      details(hits[0], false, term);
                  }}
                />
                <kbd>Esc</kbd>
              </label>
              {pills(globalResults, searchKind, setSearchKind)}
              <div className="resultsList">
                {hits.map((r) => row(r, () => details(r, false, term)))}
                {!hits.length && <p className="empty">没有匹配的结果</p>}
              </div>
            </section>
          </div>
        )}
      </div>
      {memory && (
        <div className="classic">
          <MemoryEditor
            {...memory}
            close={() => edit(undefined)}
            dirty={props.setMemoryDirty}
            saved={async (path) => {
              await reload();
              edit(undefined);
              go("memory", "", path);
              notify("已保存到本机");
            }}
          />
        </div>
      )}
    </>
  );
}
