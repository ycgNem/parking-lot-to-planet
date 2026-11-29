type Child = Node | string | null | undefined | false;

interface Props {
  class?: string;
  text?: string;
  title?: string;
  onclick?: (event: MouseEvent) => void;
  [attribute: string]: unknown;
}

/** Creates an element. `class`, `text` and `onclick` are shortcuts; other props become attributes. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = String(value);
    else if (key === "text") node.textContent = String(value);
    else if (key === "onclick") node.addEventListener("click", value as EventListener);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

/** Sets text only when it changed, so per-frame updates do not thrash the DOM. */
export function setText(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}

export function setClass(node: HTMLElement, name: string, on: boolean): void {
  if (node.classList.contains(name) !== on) node.classList.toggle(name, on);
}

export function setHidden(node: HTMLElement, hidden: boolean): void {
  if (node.hidden !== hidden) node.hidden = hidden;
}

export function setAttr(node: HTMLElement, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

/** An icon image that hides itself if its file has not been generated yet. */
export function icon(path: string, size: number, alt = ""): HTMLImageElement {
  const img = el("img", { class: "icon", src: assetUrl(path), alt, width: size, height: size, draggable: "false" });
  img.addEventListener("error", () => {
    img.style.visibility = "hidden";
  });
  return img;
}

/** A scene sprite shown in a panel at a whole-number scale of its own size, whatever that size is. */
export function sprite(path: string, scale: number, alt = ""): HTMLImageElement {
  const img = el("img", { class: "sprite", src: assetUrl(path), alt, draggable: "false" });
  img.addEventListener("load", () => {
    img.width = img.naturalWidth * scale;
    img.height = img.naturalHeight * scale;
  });
  img.addEventListener("error", () => {
    img.style.visibility = "hidden";
  });
  return img;
}

export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}assets/${path}`;
}
