import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { buzz } from "../../feedback/haptics";

export const LONG_PRESS = { ms: 550, slop: 10 };

type Point = { x: number; y: number };

/** Framework-free timing so the rules can be tested without a DOM. */
export function createLongPress(onLongPress: () => void, onPressing: (pressing: boolean) => void, rules = LONG_PRESS) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let origin: Point | null = null;
  let fired = false;

  function cancel() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (origin) onPressing(false);
    origin = null;
  }

  return {
    down(point: Point) {
      cancel();
      fired = false;
      origin = point;
      onPressing(true);
      timer = setTimeout(() => {
        timer = undefined;
        origin = null;
        fired = true;
        onPressing(false);
        onLongPress();
      }, rules.ms);
    },
    move(point: Point) {
      if (origin && Math.hypot(point.x - origin.x, point.y - origin.y) > rules.slop) cancel();
    },
    cancel,
    /** True once for the click that ends a long press, so it does not also open the item. */
    consumeClick() {
      const was = fired;
      fired = false;
      return was;
    },
  };
}

/** Elements inside a long-press area that keep their own tap meaning (steppers, arrows). */
const OPT_OUT = "[data-no-long-press]";

/** Drop a native selection so Android Chrome cannot open Touch to Search over the confirm sheet. */
export function clearNativeSelection() {
  window.getSelection()?.removeAllRanges();
}

export function useLongPress(onLongPress: () => void, disabled = false) {
  const latest = useRef(onLongPress);
  latest.current = onLongPress;
  const [pressing, setPressing] = useState(false);
  const press = useRef<ReturnType<typeof createLongPress> | null>(null);
  const blockSelect = useRef<((event: Event) => void) | null>(null);
  press.current ??= createLongPress(
    () => {
      buzz(30);
      clearNativeSelection();
      latest.current();
    },
    setPressing,
  );

  function stopBlockingSelect() {
    if (!blockSelect.current) return;
    document.removeEventListener("selectstart", blockSelect.current);
    blockSelect.current = null;
  }

  function startBlockingSelect() {
    stopBlockingSelect();
    const block = (event: Event) => {
      if ((event.target as Element | null)?.closest?.(OPT_OUT)) return;
      event.preventDefault();
      clearNativeSelection();
    };
    blockSelect.current = block;
    document.addEventListener("selectstart", block);
  }

  function endPress() {
    press.current?.cancel();
    stopBlockingSelect();
    clearNativeSelection();
  }

  useEffect(
    () => () => {
      press.current?.cancel();
      stopBlockingSelect();
    },
    [],
  );

  const handlers = {
    onPointerDown(event: PointerEvent) {
      if (disabled || event.button !== 0 || (event.target as Element).closest(OPT_OUT)) return;
      clearNativeSelection();
      startBlockingSelect();
      press.current?.down({ x: event.clientX, y: event.clientY });
    },
    onPointerMove(event: PointerEvent) {
      press.current?.move({ x: event.clientX, y: event.clientY });
    },
    onPointerUp: endPress,
    onPointerLeave: endPress,
    onPointerCancel: endPress,
    onContextMenu(event: MouseEvent) {
      if ((event.target as Element).closest(OPT_OUT)) return;
      event.preventDefault();
      clearNativeSelection();
    },
    onClickCapture(event: MouseEvent) {
      if (press.current?.consumeClick()) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };

  return { pressing, handlers };
}
