import {
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { EyeOff } from "lucide-react";
import { short, tail, type Snapshot } from "./model";

type ProjectProps = {
  project: string;
  data: Snapshot;
  variant: "shortcut" | "tree" | "catalog";
  disabled: boolean;
  onHide: (key: string) => void;
};

const styles = {
  shortcut: "hideShortcut",
  tree: "hideProject",
  catalog: "btn",
};

export function HideProjectButton({
  project,
  data,
  variant,
  disabled,
  onHide,
}: ProjectProps) {
  const name = tail(project);
  return (
    <HideButton
      variant={variant}
      label={variant === "catalog" ? "隐藏" : "隐藏 " + name}
      disabled={disabled}
      onHide={() => onHide(project)}
      hint={() => {
        const count = data.files.filter(
          (f) => !f.personal && f.key === project,
        ).length;
        const duplicate = data.projects.some(
          (p) => p !== project && tail(p) === name,
        );
        return (
          <>
            <strong>隐藏 · {duplicate ? short(project) : name}</strong>
            <div>
              同时隐藏{count ? ` ${count} 份规则、` : ""}项目技能和关联工作树。
            </div>
            <div>本地文件不变，可在「项目管理 → 已隐藏」中重新显示。</div>
          </>
        );
      }}
    />
  );
}

type Props = {
  variant: keyof typeof styles;
  label: string;
  disabled: boolean;
  onHide: () => void;
  hint: () => ReactNode;
};

export function HideButton({ variant, label, disabled, onHide, hint }: Props) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const visible = open && !disabled;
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
  }, [visible, disabled, label]);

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
          onHide();
        }}
      >
        <EyeOff size={variant === "catalog" ? 17 : 15} aria-hidden="true" />
        {variant === "catalog" && "隐藏"}
      </button>
      {visible &&
        createPortal(
          <div role="tooltip" className="hideHint" id={id} ref={tip}>
            {hint()}
          </div>,
          document.body,
        )}
    </>
  );
}
