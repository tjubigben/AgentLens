import type { ReactNode } from "react";
import { useTooltip } from "./useTooltip";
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
  const { trigger, tooltip, close } = useTooltip<HTMLButtonElement>(
    hint,
    disabled,
  );
  return (
    <>
      <button
        {...trigger}
        type="button"
        className={styles[variant]}
        disabled={disabled}
        aria-label={label}
        onClick={() => {
          close();
          onHide();
        }}
      >
        <EyeOff size={variant === "catalog" ? 17 : 15} aria-hidden="true" />
        {variant === "catalog" && "隐藏"}
      </button>
      {tooltip}
    </>
  );
}
