import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, CircleMinus } from "lucide-react";
import { short, tail, type Snapshot } from "./model";

type Props = {
  project: string;
  data: Snapshot;
  variant: "shortcut" | "tree" | "catalog";
  disabled: boolean;
  onRemove: (key: string) => void;
};

const styles = {
  shortcut: "removeShortcut",
  tree: "removeProject",
  catalog: "btn",
};

export function RemoveProjectButton({
  project,
  data,
  variant,
  disabled,
  onRemove,
}: Props) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const visible = open && !disabled;
  const name = tail(project);
  const label = variant === "catalog" ? "移除项目" : "移除项目 " + name;

  // Render outside both scrolling sidebars, keeping the hint inside the window.
  useLayoutEffect(() => {
    if (!visible) {
      if (disabled) setOpen(false);
      return;
    }
    const anchor = button.current!.getBoundingClientRect();
    const el = tip.current!;
    const { width, height } = el.getBoundingClientRect();
    const left =
      anchor.right + width + 20 <= innerWidth
        ? anchor.right + 10
        : anchor.left - width - 10;
    const top = anchor.top + (anchor.height - height) / 2;
    el.style.left = Math.max(10, left) + "px";
    el.style.top =
      Math.max(10, Math.min(top, innerHeight - height - 10)) + "px";
    const close = () => setOpen(false);
    function dismiss(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    }
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", dismiss, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", dismiss, true);
    };
  }, [visible, disabled, project]);

  function hint() {
    const count = data.files.filter(
      (f) => !f.personal && f.key === project,
    ).length;
    const duplicate = data.projects.some(
      (p) => p !== project && tail(p) === name,
    );
    return createPortal(
      <div role="tooltip" className="projectHint" id={id} ref={tip}>
        <strong>移除项目 · {duplicate ? short(project) : name}</strong>
        <div>
          一并隐藏{count ? ` ${count} 份规则、` : ""}项目技能和关联工作树。
        </div>
        <div>本地文件不变，可在「项目管理 → 已移除」中恢复。</div>
      </div>,
      document.body,
    );
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        className={styles[variant]}
        disabled={disabled}
        aria-label={label}
        aria-describedby={visible ? id : undefined}
        onMouseEnter={() => !disabled && setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => {
          setOpen(false);
          onRemove(project);
        }}
      >
        {variant === "catalog" ? (
          <>
            <Archive />
            移除项目
          </>
        ) : (
          <CircleMinus size={15} />
        )}
      </button>
      {visible && hint()}
    </>
  );
}
