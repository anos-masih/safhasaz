import { rangeInEditor, selectedParagraphs } from "./paragraphs";

export type TypographyProperty = "font-family" | "font-size" | "line-height" | "letter-spacing";
export interface TypographyTarget { host: HTMLElement; range: Range }

export function applyTypography(target: TypographyTarget, property: TypographyProperty, value: string): boolean {
  const { host, range } = target;
  if (!host.isConnected || !rangeInEditor(host, range)) return false;
  const selection = window.getSelection();
  if (!selection) return false;

  if (range.collapsed || property === "line-height" || property === "letter-spacing") {
    const element = range.startContainer instanceof Element
      ? range.startContainer : range.startContainer.parentElement;
    const cell = element?.closest<HTMLElement>("td,th");
    const blocks = selectedParagraphs(host, range).filter(block =>
      !range.collapsed || block.contains(range.startContainer)
    );
    if (!blocks.length && cell && host.contains(cell)) blocks.push(cell);
    if (!blocks.length) return false;
    blocks.forEach(block => {
      if (property === "letter-spacing") {
        block.querySelectorAll<HTMLElement>("[style*='letter-spacing']").forEach(el => {
          el.style.removeProperty("letter-spacing");
        });
      }
      setTypography(block, property, value);
    });
  } else {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const pieces: { node: Text; start: number; end: number }[] = [];
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (!range.intersectsNode(node)) continue;
      const start = range.startContainer === node ? range.startOffset : 0;
      const end = range.endContainer === node ? range.endOffset : node.length;
      if (start < end) pieces.push({ node, start, end });
    }
    if (!pieces.length) return false;
    const runs = pieces.map(({ node, start, end }) => {
      const parent = node.parentElement;
      if (start === 0 && end === node.length && parent?.tagName === "SPAN" && parent.childNodes.length === 1) {
        setTypography(parent, property, value);
        return node;
      }
      if (end < node.length) node.splitText(end);
      const selected = start ? node.splitText(start) : node;
      const span = document.createElement("span");
      setTypography(span, property, value);
      selected.replaceWith(span);
      span.append(selected);
      return selected;
    });
    range.setStart(runs[0], 0);
    const last = runs[runs.length - 1];
    range.setEnd(last, last.length);
  }

  host.focus();
  selection.removeAllRanges();
  selection.addRange(range);
  host.dispatchEvent(new Event("harfsaz-format"));
  return true;
}

function setTypography(element: HTMLElement, property: TypographyProperty, value: string): void {
  element.dataset.harfsazTypography = "";
  element.style.setProperty(property, value);
}

const TYPOGRAPHY_PROPERTIES: TypographyProperty[] = ["font-family", "font-size", "line-height", "letter-spacing"];

/** Drop scoped typography from `blocks` and from runs inside them that `range`
 *  touches, so the text follows its frame again. */
export function clearTypography(blocks: HTMLElement[], range: Range | null): void {
  const strip = (element: HTMLElement) => {
    TYPOGRAPHY_PROPERTIES.forEach(property => element.style.removeProperty(property));
    delete element.dataset.harfsazTypography;
    if (!element.getAttribute("style")) element.removeAttribute("style");
    if (element.tagName === "SPAN" && !element.attributes.length) element.replaceWith(...Array.from(element.childNodes));
  };
  blocks.forEach(block => {
    Array.from(block.querySelectorAll<HTMLElement>("[data-harfsaz-typography]"))
      .filter(run => !range || range.collapsed || range.intersectsNode(run))
      .forEach(strip);
    if (block.hasAttribute("data-harfsaz-typography")) strip(block);
    const cell = block.closest<HTMLElement>("td[data-harfsaz-typography],th[data-harfsaz-typography]");
    if (cell) strip(cell);
    block.normalize();
  });
}
