import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Modal, Diff } from "./Panels";
import { Item } from "./resources";
import { Version, when } from "./model";
export function MemoryEditor({
  item,
  history,
  dirty,
  close,
  saved,
}: {
  item?: Item;
  history?: boolean;
  dirty: (b: boolean) => void;
  close: () => void;
  saved: (path: string) => Promise<void>;
}) {
  const [name, N] = useState(""),
    [before, B] = useState(item?.text || ""),
    [body, D] = useState(item?.text || ""),
    [step, S] = useState(history ? "history" : "edit"),
    [versions, V] = useState<Version[]>([]),
    [busy, wait] = useState(false),
    [error, E] = useState(""),
    [discard, ask] = useState(false);
  const changed = before !== body || !!name;
  useEffect(() => {
    dirty(changed);
    return () => dirty(false);
  }, [changed]);
  useEffect(() => {
    if (item && history)
      invoke<Version[]>("versions", { path: item.path })
        .then(V)
        .catch((e) => E(String(e)));
  }, []);
  async function submit() {
    wait(true);
    E("");
    try {
      const path = item
        ? item.path
        : await invoke<string>("create_note", { name, body });
      if (item)
        await invoke("save_rule", { path, expected: before, text: body });
      await saved(path);
    } catch (e) {
      E(String(e));
      S("edit");
    } finally {
      wait(false);
    }
  }
  async function compare() {
    if (!item) return;
    try {
      const data = await invoke<{ resources: Item[] }>("snapshot");
      const disk = data.resources.find((x) => x.path === item.path);
      if (!disk) throw Error("文件已不可用");
      B(disk.text);
      E("已载入最新磁盘版本，请核对差异后再保存。");
      S("review");
    } catch (e) {
      E(String(e));
    }
  }
  return (
    <Modal
      title={
        discard
          ? "放弃未保存的记忆？"
          : step === "history"
            ? "记忆历史"
            : step === "review"
              ? "保存前检查"
              : item
                ? "编辑记忆"
                : "新建本地笔记"
      }
      close={() => {
        if (busy) return;
        if (changed && !discard) ask(true);
        else if (discard) ask(false);
        else close();
      }}
    >
      {discard ? (
        <div className="actions">
          <button className="light" onClick={() => ask(false)}>
            继续编辑
          </button>
          <button className="primary" onClick={close}>
            放弃并关闭
          </button>
        </div>
      ) : (
        <>
          <p className="notice">
            {item
              ? item.path
              : "保存在 AgentLens 的本地应用数据目录，仅供本应用使用。"}
          </p>
          {error && <p role="alert">{error}</p>}
          {step === "history" ? (
            <>
              {!versions.length && <p>暂无历史记录</p>}
              {versions.map((v) => (
                <div key={v.id} className="work">
                  <div className="grow">
                    {when(v.time)}
                    <small>{v.text.slice(0, 80)}</small>
                  </div>
                  <button
                    className="light"
                    onClick={() => {
                      D(v.text);
                      S("edit");
                    }}
                  >
                    载入历史草稿
                  </button>
                </div>
              ))}
            </>
          ) : step === "review" ? (
            <>
              {!item && <h3>{name}.md</h3>}
              <Diff before={before} after={body} />
              <div className="actions">
                <button
                  className="light"
                  disabled={busy}
                  onClick={() => S("edit")}
                >
                  返回编辑
                </button>
                <button
                  className="primary"
                  disabled={busy || !changed}
                  onClick={submit}
                >
                  确认保存
                </button>
              </div>
            </>
          ) : (
            <>
              {!item && (
                <input
                  className="noteName"
                  placeholder="笔记名称"
                  autoFocus
                  value={name}
                  onChange={(e) => N(e.target.value)}
                />
              )}
              <textarea
                className="memoryInput"
                autoFocus={!!item}
                value={body}
                onChange={(e) => D(e.target.value)}
                placeholder="输入 Markdown 内容"
              />
              <div className="actions">
                {error && item && (
                  <button className="light" onClick={compare}>
                    重新核对磁盘内容
                  </button>
                )}
                <button
                  className="primary"
                  disabled={
                    !changed || (!item && (!name.trim() || !body.trim()))
                  }
                  onClick={() => S("review")}
                >
                  检查修改
                </button>
              </div>
            </>
          )}
        </>
      )}
    </Modal>
  );
}
