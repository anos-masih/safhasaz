/** Selection-card visibility: right-click ONLY inside the editor; auto-dismiss on deselect. */
export interface MenuSelection {
  range: Range;
  text: string;
  host: HTMLElement;
}

export function installSelectionMenuEvents<T extends MenuSelection>({ capture, open, close, card }: {
  capture: () => T | null;
  open: (selection: T, contextEvent?: MouseEvent) => void;
  close: () => void;
  card: () => HTMLElement | null;
}) {
  let isOpen = false;
  const editorAt = (target: EventTarget | null) => target instanceof Element
    ? target.closest<HTMLElement>('.text-frame-edit[contenteditable="true"]') : null;

  function dismiss() {
    if (!isOpen) return;
    isOpen = false;
    close();
  }

  function onMouseDown(event: MouseEvent) {
    if (card()?.contains(event.target as Node)) return;
    dismiss();
  }

  function onContextMenu(event: MouseEvent) {
    const host = editorAt(event.target);
    if (!host) return;
    const selection = capture();
    if (!selection || selection.host !== host) return;
    event.preventDefault();
    isOpen = true;
    open(selection, event);
  }

  function onSelectionChange() {
    if (!isOpen) return;
    const selection = capture();
    if (!selection) dismiss();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") dismiss();
  }

  document.addEventListener("mousedown", onMouseDown);
  document.addEventListener("contextmenu", onContextMenu);
  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("keydown", onKeyDown);
  return {
    dismiss,
    dispose() {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("keydown", onKeyDown);
    },
  };
}
