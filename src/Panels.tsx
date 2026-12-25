import { useRef, useEffect, ReactNode } from "react";
import { diffLines } from "diff";
import {
  X,
  Layers,
  Info,
  List,
  Folder,
  ArrowRight,
  UserRound,
  Box,
  ChevronDown,
  Copy,
} from "lucide-react";
import {
  Doc,
  dir,
  folder,
  project,
  short,
  size,
  label,
  when,
  bytes,
  tail,
} from "./model";

export function Modal({
  title,
  children,
  close,
  compact = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={compact ? "projectModal" : ""}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="modalTitle">
        {title}
        <div className="push" />
        <button className="ib" title="关闭" onClick={close}>
          <X />
        </button>
      </div>
      <div className="inside">{children}</div>
    </dialog>
  );
}
export function Diff({ before, after }: { before: string; after: string }) {
  const parts = diffLines(before, after, { timeout: 400 });
  return (
    <div className="diff">
      {before === after ? (
        "内容完全一致"
      ) : parts ? (
        parts.map((p, i) => (
          <div key={i} className={p.added ? "add" : p.removed ? "del" : ""}>
            {p.value
              .replace(/\n$/, "")
              .split("\n")
              .map((s) => (p.added ? "+ " : p.removed ? "− " : "  ") + s)
              .join("\n")}
          </div>
        ))
      ) : (
        <>
          <h3>原文</h3>
          {before}
          <h3>新版本</h3>
          {after}
        </>
      )}
    </div>
  );
}
export function Combined({ nodes, target }: { nodes: Doc[]; target: Doc }) {
  let budget = 32768;
  return (
    <>
      <p className="notice">
        {short(folder(target))}
        <br />
        按默认发现规则模拟，个人指令单列。项目按 32 KiB
        估算，包含当前草稿，未解析配置覆盖或额外文档。
      </p>
      {nodes.map((f, i) => {
        const len = bytes(f.text),
          cut = !f.personal && len > budget;
        const text = cut
          ? new TextDecoder()
              .decode(new TextEncoder().encode(f.text).slice(0, budget))
              .replace(/�$/, "")
          : f.text;
        if (!f.personal) budget = Math.max(0, budget - len - 2);
        return (
          <details key={f.path} open={f.path === target.path}>
            <summary>
              {i + 1}　{short(f.path)} · {size(f.text)}{" "}
              {cut ? " · 超出预算" : ""}
            </summary>
            <pre className="plain">{text}</pre>
          </details>
        );
      })}
    </>
  );
}
type InspectorProps = {
  target: Doc;
  cur: Doc;
  nodes: Doc[];
  options: Doc[];
  select: (d: Doc, keep?: boolean) => void;
  combined: () => void;
  jump: (n: number) => void;
  copy: (s: string) => void;
  active: number;
};
export function Inspector({
  target,
  cur,
  nodes,
  options,
  select,
  combined,
  jump,
  copy,
  active,
}: InspectorProps) {
  const titles = Array.from(cur.text.matchAll(/^(#{1,3}) +(.+)$/gm));
  return (
    <aside className="inspector">
      <section className="load">
        <h3>
          <Layers />
          加载地图<span className="count">预计 {nodes.length} 层</span>
        </h3>
        <label className="targetBox" title={target.path}>
          <Folder />
          <span className="targetName">
            <b>{project(target)}</b>
            <small>
              {target.personal ? "~/.codex" : dir(target) || "根目录"}
              {target.root !== target.key
                ? " · " + (target.branch || tail(target.root))
                : ""}
            </small>
          </span>
          <select
            aria-label="模拟启动目录"
            value={target.path}
            onChange={(e) =>
              select(options.find((d) => d.path === e.target.value)!)
            }
          >
            {options.map((f) => (
              <option key={f.path} value={f.path}>
                {short(f.path)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <div className="steps">
          {nodes.map((f, i) => {
            const selected = cur.path === f.path;
            const text =
              dir(f).length > 22
                ? "…/" + dir(f).split("/").slice(-2).join("/")
                : dir(f) || project(f);
            return (
              <div key={f.path}>
                {i > 0 && (
                  <div className="connector">
                    <ChevronDown size={12} />
                  </div>
                )}
                <button
                  className={"step " + (selected ? "sel" : "")}
                  title={f.path}
                  onClick={() => select(f, true)}
                >
                  <span
                    className={
                      "square " +
                      (selected
                        ? "blue"
                        : f.personal
                          ? "purple"
                          : dir(f)
                            ? "gold"
                            : "green")
                    }
                  >
                    {f.personal ? <UserRound /> : dir(f) ? <Folder /> : <Box />}
                  </span>
                  <span className="grow">
                    <strong className="clip">{text}</strong>
                    <small>
                      {label(f)} · {size(f.text)}
                      {f.path.endsWith(".override.md") ? " · override" : ""}
                    </small>
                  </span>
                  {selected && <span className="here">阅读中</span>}
                </button>
              </div>
            );
          })}
        </div>
        <button className="combine" onClick={combined}>
          <Layers />
          查看组合规则
          <ArrowRight />
        </button>
      </section>
      <section className="outline">
        <h3>
          <List />
          本文大纲
        </h3>
        {titles.map(([_, h, title], i) => (
          <button
            key={i}
            className={
              "anchor lvl" + h.length + (i === active ? " selected" : "")
            }
            onClick={() => jump(i)}
          >
            <span className="clip">{title.replace(/[*\x60]/g, "")}</span>
          </button>
        ))}
        {!titles.length && <small>没有标题</small>}
      </section>
      <section className="props">
        <h3>
          <Info />
          文件信息
        </h3>
        <p>
          文件大小<span>{size(cur.text)}</span>
        </p>
        <p>
          磁盘修改<span>{when(cur.time)}</span>
        </p>
        <button
          className="link"
          title={cur.path}
          onClick={() => copy(cur.path)}
        >
          <Copy />
          复制路径
        </button>
      </section>
    </aside>
  );
}
