import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ScanLine,
  Plus,
  Check,
  Folder,
  ShieldCheck,
  Search,
  X,
  CheckCircle2,
} from "lucide-react";
import { bits, kinds, labels, Group, Source } from "./resources";
import { short } from "./model";
import { Tile } from "./Tiles";
type Result = {
  groups: Group[];
  warnings: string[];
  memory_counts?: [string, number][];
};
type Props = {
  sources: Source[];
  updateSources: (sources: Source[]) => void;
  close: () => void;
  reload: () => Promise<unknown>;
  done: (selected: Group[]) => void;
};
function toggle<T>(a: T[], v: T) {
  return a.includes(v) ? a.filter((x) => x !== v) : [...a, v];
}
export function Scanner({
  sources,
  close,
  reload,
  done,
  updateSources,
}: Props) {
  const [mask, setMask] = useState(
    () => Number(localStorage.getItem("scan-mask")) || 15,
  );
  const [paths, pathsSet] = useState<string[]>(() => {
    const disabled = JSON.parse(
      localStorage.getItem("scan-off") || "[]",
    ) as string[];
    return sources.map((s) => s.id).filter((id) => !disabled.includes(id));
  });
  const [progress, setProgress] = useState(""),
    [result, setResult] = useState<Result>(),
    [query, Q] = useState(""),
    [selected, select] = useState<string[]>([]),
    [err, error] = useState(""),
    [pending, busy] = useState(false),
    [stopping, stop] = useState(false);
  const token = useRef("");
  const running = useRef(false);
  const active = sources.filter((s) => paths.includes(s.id) && s.mask & mask);
  useEffect(() => {
    const listener = listen<[string, string, number]>(
      "scan-progress",
      ({ payload: [id, name, n] }) => {
        if (running.current && token.current === id)
          setProgress(name + " · 已检查 " + n.toLocaleString() + " 个条目");
      },
    );
    return () => {
      listener.then((off) => off());
    };
  }, []);
  async function cancel() {
    if (stopping) return;
    if (progress) {
      stop(true);
      try {
        await invoke("cancel_scan");
      } catch (e) {
        error(String(e));
        stop(false);
      }
    } else if (!pending) close();
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        void cancel();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function run(fn: () => Promise<void>) {
    busy(true);
    error("");
    try {
      await fn();
    } catch (e) {
      if (String(e) !== "已取消扫描") error(String(e));
    } finally {
      busy(false);
      stop(false);
      running.current = false;
      setProgress("");
    }
  }
  function add() {
    run(async () => {
      const added = await invoke<[string, Source[]] | null>("choose_scan_path");
      if (added) {
        const [dir, next] = added;
        updateSources(next);
        pathsSet((p) => Array.from(new Set([...p, dir])));
      }
    });
  }
  function start() {
    run(async () => {
      localStorage.setItem("scan-mask", String(mask));
      localStorage.setItem(
        "scan-off",
        JSON.stringify(
          sources.filter((s) => !paths.includes(s.id)).map((s) => s.id),
        ),
      );
      running.current = true;
      token.current = Date.now().toString();
      setProgress("准备扫描…");
      const r = await invoke<Result>("scan_resources", {
        sources: active.map((s) => s.id),
        mask,
        token: token.current,
      });
      setResult(r);
      select(r.groups.filter((x) => !x.removed).map((x) => x.key));
      Q("");
    });
  }
  const visible =
    result?.groups.filter((g) =>
      (g.title + " " + g.key + " " + g.roots.join(" "))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    ) || [];
  const all = visible.every((g) => selected.includes(g.key));
  const chosen = result?.groups.filter((g) => selected.includes(g.key)) || [];
  const count = (g: Group) => g.rules + g.skills + g.memory + g.mcp;
  return (
    <div className="scrim">
      <section
        role="dialog"
        aria-modal="true"
        className="modal"
        aria-label="全局扫描"
      >
        <div className="modalhead">
          <h2>{progress ? "正在扫描" : result ? "扫描结果" : "全局扫描"}</h2>
          <div className="spacer" />
          <button className="icon" onClick={cancel} aria-label="关闭">
            <X />
          </button>
        </div>
        {err && <p role="alert">{err}</p>}
        {progress ? (
          <div className="runningbody">
            <ScanLine />
            <progress />
            <p>{progress}</p>
            <button className="btn" disabled={stopping} onClick={cancel}>
              {stopping ? "正在停止…" : "取消扫描"}
            </button>
          </div>
        ) : result ? (
          <>
            <div className="hint">
              <CheckCircle2 />
              发现 {result.groups.reduce((a, g) => a + count(g), 0)} 项资源 ·
              已移除的项目默认不勾选
            </div>
            {!!result.memory_counts?.length && (
              <details>
                <summary>Codex 内部记忆库 · 只读统计，不导入正文</summary>
                {result.memory_counts.map(([name, count]) => (
                  <p key={name}>
                    ~/{name} · {count} 条记录
                  </p>
                ))}
              </details>
            )}
            {!!result.warnings.length && (
              <details>
                <summary>扫描提示 ({result.warnings.length})</summary>
                {result.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </details>
            )}
            <label className="find">
              <Search />
              <input
                value={query}
                placeholder="筛选项目或来源"
                onChange={(e) => Q(e.target.value)}
              />
            </label>
            <div className="line">
              <button
                className="link"
                onClick={() =>
                  select(
                    all
                      ? selected.filter(
                          (k) => !visible.some((g) => g.key === k),
                        )
                      : Array.from(
                          new Set([...selected, ...visible.map((g) => g.key)]),
                        ),
                  )
                }
              >
                {all ? "取消全选" : "选择全部结果"}
              </button>
              <div className="spacer" />
              <small>仅添加所选来源，不移除已收录资源</small>
            </div>
            <div className="resultsList">
              {visible.map((g) => (
                <label key={g.key} className="row" title={g.roots.join("\n")}>
                  <input
                    type="checkbox"
                    checked={selected.includes(g.key)}
                    onChange={() => select(toggle(selected, g.key))}
                  />
                  <Folder />
                  <span className="grow">
                    <b>{g.title}</b>
                    {!!g.roots.length && <small>{short(g.key)}</small>}
                    <small>
                      {[
                        g.rules && "规则 " + g.rules,
                        g.skills && "Skills " + g.skills,
                        g.memory && "记忆 " + g.memory,
                        g.mcp && "MCP " + g.mcp,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <span className="status">
                    {g.removed ? "已移除" : g.known ? "已收录" : "可导入"}
                  </span>
                </label>
              ))}
              {!visible.length && (
                <div className="empty">没有匹配的资源，请调整范围</div>
              )}
            </div>
            <div className="line">
              <button
                className="btn"
                disabled={pending}
                onClick={() => setResult(undefined)}
              >
                调整范围
              </button>
              <div className="spacer" />
              <small>已选 {chosen.reduce((a, g) => a + count(g), 0)} 项</small>
              <button
                disabled={pending || !chosen.length}
                className="primary"
                onClick={() =>
                  run(async () => {
                    await invoke("import_scan", {
                      token: token.current,
                      keys: selected,
                    });
                    await reload();
                    done(chosen);
                  })
                }
              >
                {pending ? "正在导入…" : "导入所选"}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="hint">
              <ShieldCheck />
              仅扫描所选来源。记忆库只统计条数，可导入 Markdown 文件。
            </div>
            <h4>资源类型</h4>
            <div className="typeChoices">
              {kinds.map((k) => (
                <button
                  key={k}
                  aria-pressed={!!(mask & bits[k])}
                  className={mask & bits[k] ? "picked" : ""}
                  onClick={() => setMask(mask ^ bits[k])}
                >
                  <Tile k={k} sm />
                  {labels[k]}
                  {(mask & bits[k]) !== 0 && <Check />}
                </button>
              ))}
            </div>
            <div className="line">
              <b>扫描来源</b>
              <div className="spacer" />
              <button className="link" disabled={pending} onClick={add}>
                <Plus />
                添加扫描目录
              </button>
            </div>
            <div className="choices">
              {sources.map((s) => (
                <label
                  key={s.id}
                  title={s.path}
                  className={s.mask & mask ? "" : "dim"}
                >
                  <input
                    type="checkbox"
                    disabled={!(s.mask & mask)}
                    checked={paths.includes(s.id) && !!(s.mask & mask)}
                    onChange={() => pathsSet(toggle(paths, s.id))}
                  />
                  <span className="grow">
                    <b>{s.label}</b>
                    <small>{short(s.path)}</small>
                  </span>
                </label>
              ))}
            </div>
            <div className="line">
              <small>可添加代码总目录，同时查找多个仓库。</small>
              <div className="spacer" />
              <button
                className="primary"
                disabled={!active.length || pending}
                onClick={start}
              >
                <ScanLine />
                开始扫描
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
