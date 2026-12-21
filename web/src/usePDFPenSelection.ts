import { useEffect, useRef, type RefObject } from "react";

type Run = { span: Element; box: DOMRect };

// PDF.js lays out independent text runs. In the gaps between them the browser
// can resolve a caret to the end of the entire page. Hit-test inside a run,
// keeping the browser's own character mapping for ligatures and RTL text.
function caret(run: Run, x: number, y: number) {
  const { span, box } = run;
  const inset = Math.min(0.5, box.width / 2);
  x = Math.max(box.left + inset, Math.min(box.right - inset, x));
  y = Math.max(
    box.top + box.height * 0.25,
    Math.min(box.bottom - box.height * 0.25, y),
  );
  const pos = document.caretPositionFromPoint?.(x, y);
  if (pos && span.contains(pos.offsetNode))
    return { node: pos.offsetNode, offset: pos.offset };
  const range = document.caretRangeFromPoint?.(x, y);
  if (range && span.contains(range.startContainer))
    return { node: range.startContainer, offset: range.startOffset };
}

function nearest(runs: Run[], x: number, y: number) {
  let best: Run | undefined;
  let lineDistance = Infinity,
    runDistance = Infinity;
  for (const run of runs) {
    const b = run.box;
    const dx = Math.max(0, b.left - x, x - b.right);
    const dy = Math.max(0, b.top - y, y - b.bottom);
    // Pick the line before the run so a longer neighboring line cannot
    // pull the selection down as the pen moves into the right margin.
    if (dy < lineDistance || (dy === lineDistance && dx < runDistance)) {
      best = run;
      lineDistance = dy;
      runDistance = dx;
      if (!dx && !dy) break;
    }
  }
  return best;
}

export function usePDFPenSelection(
  layer: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  page: number,
  onSelect: () => void,
) {
  const selected = useRef(onSelect);
  selected.current = onSelect;
  useEffect(() => {
    const node = layer.current;
    if (!node || !enabled) return;
    let drag: {
      id: number;
      start: NonNullable<ReturnType<typeof caret>>;
      runs: Run[];
    } | null = null;
    const down = (e: PointerEvent) => {
      if (drag || e.pointerType !== "pen" || e.button !== 0) return;
      const span = (e.target as Element).closest("span:not(.markedContent)");
      if (!span) return;
      const start = caret(
        { span, box: span.getBoundingClientRect() },
        e.clientX,
        e.clientY,
      );
      if (!start) return;
      e.preventDefault();
      const runs = Array.from(
        node.querySelectorAll('span:not(.markedContent):not([role="img"])'),
      )
        .map((span) => ({ span, box: span.getBoundingClientRect() }))
        .filter(({ box }) => box.width && box.height);
      drag = { id: e.pointerId, start, runs };
      window.getSelection()?.collapse(start.node, start.offset);
      try {
        node.setPointerCapture(e.pointerId);
      } catch {
        // A cancelled or synthetic pointer may no longer be capturable.
      }
    };
    const move = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      e.preventDefault();
      const run = nearest(drag.runs, e.clientX, e.clientY);
      const end = run && caret(run, e.clientX, e.clientY);
      if (end)
        window
          .getSelection()
          ?.setBaseAndExtent(
            drag.start.node,
            drag.start.offset,
            end.node,
            end.offset,
          );
    };
    const up = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      move(e);
      drag = null;
      selected.current();
    };
    const cancel = (e?: PointerEvent) => {
      if (!drag || (e && drag.id !== e.pointerId)) return;
      drag = null;
      window.getSelection()?.removeAllRanges();
    };
    const blur = () => {
      penTouch = undefined;
      cancel();
    };
    // Android also emits touch events for the S Pen. Suppress default panning
    // and the delayed touch annotation handler for this contact only.
    let penTouch: number | undefined;
    const touch = (e: TouchEvent) => {
      if (drag && e.type === "touchstart" && penTouch === undefined)
        penTouch = e.changedTouches[0]?.identifier;
      if (!Array.from(e.changedTouches).some((t) => t.identifier === penTouch))
        return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (e.type === "touchcancel") cancel();
      if (e.type === "touchend" || e.type === "touchcancel")
        penTouch = undefined;
    };
    const controller = new AbortController();
    const { signal } = controller;
    node.addEventListener("pointerdown", down, { signal });
    node.addEventListener("pointermove", move, { signal });
    node.addEventListener("pointerup", up, { signal });
    node.addEventListener("pointercancel", cancel, { signal });
    node.addEventListener("lostpointercapture", cancel, { signal });
    window.addEventListener("blur", blur, { signal });
    for (const type of [
      "touchstart",
      "touchmove",
      "touchend",
      "touchcancel",
    ] as const)
      node.addEventListener(type, touch, { signal, passive: false });
    return () => {
      controller.abort();
      cancel();
    };
  }, [layer, enabled, page]);
}
