import { Star } from "lucide-react";
import { short, tail } from "./model";

export function FavoriteButton({
  project,
  selected,
  disabled,
  toggle,
}: {
  project: string;
  selected: boolean;
  disabled: boolean;
  toggle: (key: string) => void;
}) {
  const action = selected ? "取消常用" : "设为常用";
  return (
    <button
      type="button"
      className="projectStar"
      disabled={disabled}
      title={action + " · " + short(project)}
      aria-label={action + " " + tail(project)}
      aria-pressed={selected}
      onClick={() => toggle(project)}
    >
      <Star
        size={16}
        fill={selected ? "currentColor" : "none"}
        aria-hidden="true"
      />
    </button>
  );
}

export function ProjectFilter({
  total,
  count,
  only,
  change,
}: {
  total: number;
  count: number;
  only: boolean;
  change: (value: boolean) => void;
}) {
  return (
    <div className="projectFilter" role="group" aria-label="筛选项目">
      <button aria-pressed={!only} onClick={() => change(false)}>
        全部 {total}
      </button>
      <button aria-pressed={only} onClick={() => change(true)}>
        常用 {count}
      </button>
    </div>
  );
}
