import { Info } from "lucide-react";
import { scopeDescriptions, scopeNames, type Scope } from "./resources";
import { useTooltip } from "./useTooltip";

function scopeHint(scope?: Scope | "") {
  if (scope)
    return (
      <>
        <strong>{scope}</strong>
        {scopeDescriptions[scope]}
      </>
    );
  return (
    <>
      <strong>资源归属</strong>
      <div className="scopeGuide">
        {scopeNames.map((name) => (
          <div key={name}>
            <b>{name}</b>
            <span>{scopeDescriptions[name]}</span>
          </div>
        ))}
      </div>
      <div className="scopeNote">
        按位置和来源分类，未检查当前会话的加载状态。
      </div>
    </>
  );
}

export function ScopeLabel({
  scope,
  inRow = false,
}: {
  scope?: Scope;
  inRow?: boolean;
}) {
  const { trigger, tooltip } = useTooltip<HTMLSpanElement>(() =>
    scopeHint(scope),
  );
  return (
    <>
      <span
        {...trigger}
        title=""
        tabIndex={inRow ? undefined : 0}
        className={scope ? "scopeValue" : "scopeHeading"}
      >
        {scope || (
          <>
            资源归属
            <Info aria-hidden="true" />
          </>
        )}
      </span>
      {tooltip}
    </>
  );
}

export function ScopeSelect({
  value,
  options,
  onChange,
}: {
  value: Scope | "";
  options: Scope[];
  onChange: (value: Scope | "") => void;
}) {
  const { trigger, tooltip, close } = useTooltip<HTMLSelectElement>(() =>
    scopeHint(value),
  );
  return (
    <>
      <select
        {...trigger}
        aria-label="资源归属"
        value={value}
        onPointerDown={close}
        onClick={close}
        onChange={(e) => {
          close();
          onChange(e.target.value as Scope | "");
        }}
      >
        <option value="">全部资源归属</option>
        {options.map((name) => (
          <option key={name} title={scopeDescriptions[name]}>
            {name}
          </option>
        ))}
      </select>
      {tooltip}
    </>
  );
}

export function ScopeLegend({
  scope,
  color,
  count,
  onClick,
}: {
  scope: Scope;
  color: string;
  count: number;
  onClick: () => void;
}) {
  const { trigger, tooltip } = useTooltip<HTMLButtonElement>(() =>
    scopeHint(scope),
  );
  return (
    <>
      <button {...trigger} onClick={onClick}>
        <i style={{ background: color }} />
        {scope}
        <b>{count}</b>
      </button>
      {tooltip}
    </>
  );
}
