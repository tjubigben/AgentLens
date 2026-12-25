import {
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

// A focused control can still have a hint open when the pointer enters another.
let dismissCurrent: (() => void) | undefined;

export function useTooltip<T extends HTMLElement>(
  hint: () => ReactNode,
  disabled = false,
) {
  const id = useId();
  const ref = useRef<T>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const visible = open && !disabled;
  const close = () => setOpen(false);
  useLayoutEffect(() => {
    if (!visible) {
      if (disabled) setOpen(false);
      return;
    }
    dismissCurrent?.();
    dismissCurrent = close;
    const anchor = ref.current!.getBoundingClientRect();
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
      if (dismissCurrent === close) dismissCurrent = undefined;
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", dismiss, true);
    };
  }, [visible, disabled]);

  return {
    close,
    trigger: {
      ref,
      "aria-describedby": visible ? id : undefined,
      onMouseEnter: () => !disabled && setOpen(true),
      onMouseLeave: close,
      onFocus: () => !disabled && setOpen(true),
      onBlur: close,
    },
    tooltip:
      visible &&
      createPortal(
        <div role="tooltip" className="appTooltip" id={id} ref={tip}>
          {hint()}
        </div>,
        document.body,
      ),
  };
}
