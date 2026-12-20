import { t } from "../../i18n";
// Modèle d'une carte mentale : arbre de nœuds, opérations pures, mise en page
// automatique et conversions (liste à puces, Markdown, SVG).

export type MindNode = {
  id: string;
  text: string;
  color?: string;
  collapsed?: boolean;
  pageId?: string;
  children: MindNode[];
};
export type MindDoc = { root: MindNode };

export const BRANCH_COLORS = ["#4f6bed", "#d9730d", "#0f7b6c", "#ad1a72", "#9065b0", "#cb912f", "#64738b"];

let seq = 0;
export const newNodeId = () => `n${Date.now().toString(36)}${(seq++).toString(36)}`;

export function normalize(doc: unknown, title = ""): MindDoc {
  const fix = (n: Partial<MindNode> | undefined, fallbackText: string): MindNode => ({
    id: typeof n?.id === "string" && n.id ? n.id : newNodeId(),
    text: typeof n?.text === "string" ? n.text : fallbackText,
    ...(n?.color ? { color: n.color } : {}),
    ...(n?.collapsed ? { collapsed: true } : {}),
    ...(n?.pageId ? { pageId: n.pageId } : {}),
    children: Array.isArray(n?.children) ? n.children.map((c) => fix(c, "")) : [],
  });
  const root = fix((doc as MindDoc | null)?.root, title);
  root.id = "root";
  return { root };
}

// ---------- Parcours ----------

export function find(root: MindNode, id: string): MindNode | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}

export function parentOf(root: MindNode, id: string): MindNode | null {
  for (const c of root.children) {
    if (c.id === id) return root;
    const p = parentOf(c, id);
    if (p) return p;
  }
  return null;
}

export function isDescendant(root: MindNode, ancestorId: string, id: string): boolean {
  const a = find(root, ancestorId);
  return !!a && !!find(a, id);
}

/** Couleur effective : la sienne, sinon celle de sa branche de premier niveau. */
export function colorOf(root: MindNode, id: string): string {
  const path: MindNode[] = [];
  const walk = (n: MindNode): boolean => {
    path.push(n);
    if (n.id === id) return true;
    for (const c of n.children) if (walk(c)) return true;
    path.pop();
    return false;
  };
  walk(root);
  for (let i = path.length - 1; i >= 0; i--) if (path[i].color) return path[i].color!;
  if (path.length < 2) return "var(--fg)";
  const idx = root.children.indexOf(path[1]);
  return BRANCH_COLORS[idx % BRANCH_COLORS.length];
}

// ---------- Opérations (immutables) ----------

function clone(n: MindNode): MindNode {
  return { ...n, children: n.children.map(clone) };
}

function edit(doc: MindDoc, fn: (root: MindNode) => void): MindDoc {
  const root = clone(doc.root);
  fn(root);
  return { root };
}

export function updateNode(doc: MindDoc, id: string, patch: Partial<Omit<MindNode, "id" | "children">>): MindDoc {
  return edit(doc, (r) => {
    const n = find(r, id);
    if (!n) return;
    Object.assign(n, patch);
    for (const k of Object.keys(patch) as (keyof typeof patch)[]) if (patch[k] === undefined) delete n[k];
  });
}

export function addChild(doc: MindDoc, parentId: string, text = ""): { doc: MindDoc; id: string } {
  const id = newNodeId();
  const next = edit(doc, (r) => {
    const p = find(r, parentId);
    if (!p) return;
    p.collapsed = undefined;
    delete p.collapsed;
    p.children.push({ id, text, children: [] });
  });
  return { doc: next, id };
}

export function addSibling(doc: MindDoc, id: string, text = ""): { doc: MindDoc; id: string } {
  const parent = parentOf(doc.root, id);
  if (!parent) return addChild(doc, id, text);
  const nid = newNodeId();
  const next = edit(doc, (r) => {
    const p = find(r, parent.id)!;
    const i = p.children.findIndex((c) => c.id === id);
    p.children.splice(i + 1, 0, { id: nid, text, children: [] });
  });
  return { doc: next, id: nid };
}

/** Supprime un nœud et sa branche ; renvoie le nœud à sélectionner ensuite. */
export function removeNode(doc: MindDoc, id: string): { doc: MindDoc; select: string } {
  const parent = parentOf(doc.root, id);
  if (!parent) return { doc, select: id };
  const i = parent.children.findIndex((c) => c.id === id);
  const select = parent.children[i + 1]?.id ?? parent.children[i - 1]?.id ?? parent.id;
  return {
    doc: edit(doc, (r) => {
      const p = find(r, parent.id)!;
      p.children.splice(i, 1);
    }),
    select,
  };
}

/** Déplace `id` sous `newParentId` à la position `index` (fin par défaut). */
export function moveNode(doc: MindDoc, id: string, newParentId: string, index?: number): MindDoc {
  if (id === "root" || isDescendant(doc.root, id, newParentId)) return doc;
  return edit(doc, (r) => {
    const old = parentOf(r, id);
    const target = find(r, newParentId);
    if (!old || !target) return;
    const i = old.children.findIndex((c) => c.id === id);
    const [node] = old.children.splice(i, 1);
    let at = index ?? target.children.length;
    if (old === target && i < at) at--;
    target.children.splice(Math.max(0, Math.min(at, target.children.length)), 0, node);
    delete target.collapsed;
  });
}

/** Insère une liste de sous-arbres (collage d'un plan) sous `parentId`. */
export function addSubtrees(doc: MindDoc, parentId: string, trees: MindNode[]): MindDoc {
  return edit(doc, (r) => {
    const p = find(r, parentId);
    if (!p) return;
    delete p.collapsed;
    p.children.push(...trees.map(clone));
  });
}

// ---------- Navigation au clavier ----------

export type Side = "left" | "right" | "center";

export function sideOf(layout: Layout, id: string): Side {
  return layout.nodes.get(id)?.side ?? "center";
}

// ---------- Mise en page automatique ----------

export type Placed = { id: string; x: number; y: number; w: number; h: number; side: Side; depth: number; node: MindNode };
export type Layout = { nodes: Map<string, Placed>; edges: { from: string; to: string }[] };

export const NODE_H = 34;
export const ROOT_H = 46;
const GAP_Y = 12;
const GAP_X = 56;

export type Measure = (text: string, depth: number) => number;
export const estimateWidth: Measure = (text, depth) =>
  Math.min(320, Math.max(depth === 0 ? 120 : 60, (text || " ").length * (depth === 0 ? 9.5 : 7.6) + 28));

/**
 * Carte équilibrée : la première moitié des branches part à droite, l'autre à gauche.
 * Chaque sous-arbre occupe la hauteur de ses enfants ; le parent est centré sur eux.
 */
export function layout(root: MindNode, measure: Measure = estimateWidth): Layout {
  const nodes = new Map<string, Placed>();
  const edges: Layout["edges"] = [];
  const height = (n: MindNode, depth: number): number => {
    const own = depth === 0 ? ROOT_H : NODE_H;
    if (n.collapsed || n.children.length === 0) return own;
    const kids = n.children.reduce((s, c) => s + height(c, depth + 1), 0) + GAP_Y * (n.children.length - 1);
    return Math.max(own, kids);
  };
  const place = (n: MindNode, depth: number, x: number, top: number, side: Side) => {
    const h = depth === 0 ? ROOT_H : NODE_H;
    const w = measure(n.text, depth);
    const total = height(n, depth);
    const y = top + total / 2 - h / 2;
    const nx = side === "left" ? x - w : x;
    nodes.set(n.id, { id: n.id, x: nx, y, w, h, side, depth, node: n });
    if (n.collapsed) return;
    const kidsH = n.children.reduce((s, c) => s + height(c, depth + 1), 0) + GAP_Y * Math.max(0, n.children.length - 1);
    let cy = top + total / 2 - kidsH / 2;
    for (const c of n.children) {
      const ch = height(c, depth + 1);
      const cx = side === "left" ? nx - GAP_X : nx + w + GAP_X;
      place(c, depth + 1, cx, cy, side);
      edges.push({ from: n.id, to: c.id });
      cy += ch + GAP_Y;
    }
  };

  const rw = measure(root.text, 0);
  nodes.set(root.id, { id: root.id, x: -rw / 2, y: -ROOT_H / 2, w: rw, h: ROOT_H, side: "center", depth: 0, node: root });
  if (root.collapsed) return { nodes, edges };
  const split = Math.ceil(root.children.length / 2);
  const groups: [MindNode[], Side][] = [
    [root.children.slice(0, split), "right"],
    [root.children.slice(split), "left"],
  ];
  for (const [kids, side] of groups) {
    const total = kids.reduce((s, c) => s + height(c, 1), 0) + GAP_Y * Math.max(0, kids.length - 1);
    let top = -total / 2;
    for (const c of kids) {
      const x = side === "right" ? rw / 2 + GAP_X : -rw / 2 - GAP_X;
      place(c, 1, x, top, side);
      edges.push({ from: root.id, to: c.id });
      top += height(c, 1) + GAP_Y;
    }
  }
  return { nodes, edges };
}

export function countDescendants(n: MindNode): number {
  return n.children.reduce((s, c) => s + 1 + countDescendants(c), 0);
}

// ---------- Conversions ----------

/** Plan texte (puces ou indentation) → sous-arbres. Accepte « - », « * », « 1. », tabulations. */
export function parseOutline(text: string): MindNode[] {
  const out: MindNode[] = [];
  const stack: { indent: number; node: MindNode }[] = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    if (!raw.trim()) continue;
    const expanded = raw.replace(/\t/g, "    ");
    const indent = expanded.length - expanded.trimStart().length;
    const label = expanded.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/, "").replace(/^#+\s+/, "");
    const node: MindNode = { id: newNodeId(), text: label, children: [] };
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    if (stack.length) stack[stack.length - 1].node.children.push(node);
    else out.push(node);
    stack.push({ indent, node });
  }
  return out;
}

export function toMarkdownList(root: MindNode, includeRoot = false): string {
  const lines: string[] = [];
  const walk = (n: MindNode, depth: number) => {
    lines.push(`${"  ".repeat(depth)}- ${n.text || t("Sans titre")}`);
    n.children.forEach((c) => walk(c, depth + 1));
  };
  if (includeRoot) walk(root, 0);
  else root.children.forEach((c) => walk(c, 0));
  return lines.join("\n");
}

type PMNode = { type: string; attrs?: Record<string, unknown>; content?: PMNode[]; text?: string };

/** Carte → document TipTap : une liste à puces imbriquée. */
export function toTiptapDoc(root: MindNode): PMNode {
  const item = (n: MindNode): PMNode => ({
    type: "listItem",
    content: [
      { type: "paragraph", content: n.text ? [{ type: "text", text: n.text }] : [] },
      ...(n.children.length ? [{ type: "bulletList", content: n.children.map(item) }] : []),
    ],
  });
  return {
    type: "doc",
    content: root.children.length ? [{ type: "bulletList", content: root.children.map(item) }] : [{ type: "paragraph" }],
  };
}

function inlineText(n: PMNode): string {
  if (n.type === "text") return n.text ?? "";
  if (n.type === "pageLink" || n.type === "mention") return String(n.attrs?.label ?? "");
  return (n.content ?? []).map(inlineText).join("");
}

/**
 * Document TipTap → carte : les titres forment la hiérarchie, les listes deviennent
 * des branches, les paragraphes isolés deviennent des feuilles.
 */
export function fromTiptapDoc(doc: PMNode, title: string): MindDoc {
  const root: MindNode = { id: "root", text: title, children: [] };
  const headingStack: { level: number; node: MindNode }[] = [];
  const current = () => headingStack[headingStack.length - 1]?.node ?? root;
  const listToNodes = (list: PMNode): MindNode[] =>
    (list.content ?? []).map((li) => {
      const blocks = li.content ?? [];
      const label = blocks.filter((b) => b.type === "paragraph").map(inlineText).join(" ").trim();
      const node: MindNode = { id: newNodeId(), text: label, children: [] };
      for (const b of blocks) if (/List$/.test(b.type)) node.children.push(...listToNodes(b));
      return node;
    });
  for (const block of doc.content ?? []) {
    if (block.type === "heading") {
      const level = Number(block.attrs?.level ?? 1);
      while (headingStack.length && headingStack[headingStack.length - 1].level >= level) headingStack.pop();
      const node: MindNode = { id: newNodeId(), text: inlineText(block).trim(), children: [] };
      current().children.push(node);
      headingStack.push({ level, node });
    } else if (/List$/.test(block.type)) {
      current().children.push(...listToNodes(block));
    } else if (block.type === "paragraph") {
      const t = inlineText(block).trim();
      if (t) current().children.push({ id: newNodeId(), text: t, children: [] });
    }
  }
  return { root };
}

// ---------- Export SVG ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function edgePath(a: Placed, b: Placed): string {
  const right = b.side === "right";
  const x1 = right ? a.x + a.w : a.x;
  const y1 = a.y + a.h / 2;
  const x2 = right ? b.x : b.x + b.w;
  const y2 = b.y + b.h / 2;
  const mx = (x1 + x2) / 2;
  return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
}

export function toSvg(doc: MindDoc, lay: Layout, opts: { dark?: boolean; resolveColor?: (id: string) => string } = {}): string {
  const fg = opts.dark ? "#e8e6e3" : "#2b2a28";
  const bg = opts.dark ? "#1f1e1c" : "#ffffff";
  const color = opts.resolveColor ?? ((id: string) => colorOf(doc.root, id));
  const all = [...lay.nodes.values()];
  const pad = 32;
  const minX = Math.min(...all.map((n) => n.x)) - pad;
  const minY = Math.min(...all.map((n) => n.y)) - pad;
  const maxX = Math.max(...all.map((n) => n.x + n.w)) + pad;
  const maxY = Math.max(...all.map((n) => n.y + n.h)) + pad;
  const parts: string[] = [];
  for (const e of lay.edges) {
    const a = lay.nodes.get(e.from)!;
    const b = lay.nodes.get(e.to)!;
    parts.push(`<path d="${edgePath(a, b)}" fill="none" stroke="${color(b.id)}" stroke-width="2"/>`);
  }
  for (const n of all) {
    const c = n.depth === 0 ? fg : color(n.id);
    const fill = n.depth === 0 ? fg : bg;
    const tc = n.depth === 0 ? bg : fg;
    const size = n.depth === 0 ? 17 : 14;
    const weight = n.depth <= 1 ? 600 : 400;
    parts.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.depth === 0 ? 12 : 8}" fill="${fill}" stroke="${c}" stroke-width="${n.depth === 1 ? 2 : 1.25}"/>`,
      `<text x="${n.x + n.w / 2}" y="${n.y + n.h / 2}" fill="${tc}" font-size="${size}" font-weight="${weight}" text-anchor="middle" dominant-baseline="central">${esc(n.node.text || t("Sans titre"))}</text>`,
    );
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${maxX - minX}" height="${maxY - minY}" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}" ` +
    `font-family="Inter, -apple-system, 'Segoe UI', Roboto, sans-serif">` +
    `<rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" fill="${bg}"/>` +
    parts.join("") +
    `</svg>`
  );
}

/** Liste à puces (par exemple produite par l'IA) → carte : une racine unique devient l'idée centrale. */
export function outlineToMindmap(text: string, fallbackTitle: string): MindDoc {
  const trees = parseOutline(text);
  const root: MindNode =
    trees.length === 1 ? { ...trees[0], id: "root" } : { id: "root", text: fallbackTitle, children: trees };
  return normalize({ root });
}
