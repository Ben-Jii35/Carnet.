// Modifications d'une carte mentale demandées par l'IA. Les idées sont numérotées dans l'ordre de
// lecture (parent puis enfants), comme dans `ai_pages.rs` ; 1 est l'idée centrale.
import { addSubtrees, find, moveNode, outlineToMindmap, parseOutline, removeNode, updateNode, type MindDoc, type MindNode } from "../mindmap/model";
import { readColor, readNumbers, unfence, type ApplyResult, type Tag } from "./reply";

export type MapEdit =
  | { op: "add"; node: number; trees: MindNode[] }
  | { op: "text"; node: number; text: string }
  | { op: "delete"; nodes: number[] }
  | { op: "move"; nodes: number[]; to: number }
  | { op: "color"; nodes: number[]; color: string | null }
  | { op: "replace"; outline: string };

/** Plan écrit par le modèle, sans la mise en forme que la carte afficherait telle quelle. */
const outline = (body: string) =>
  unfence(body)
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^(\s*(?:[-*+•]|\d+[.)])\s+)\[\d+\]\s+/gm, "$1");

export function readMapEdit({ attrs: a, body }: Tag): MapEdit | null {
  const nodes = readNumbers(a.node);
  const one = nodes?.length === 1 ? nodes[0] : null;
  switch (a.op) {
    case "add": {
      const trees = parseOutline(outline(body));
      return trees.length ? { op: "add", node: a.node === undefined ? 1 : (one ?? 0), trees } : null;
    }
    case "text": {
      const text = body.replace(/\s+/g, " ").trim();
      return one && text ? { op: "text", node: one, text } : null;
    }
    case "delete":
      return nodes && { op: "delete", nodes };
    case "move": {
      const to = readNumbers(a.to);
      return nodes && to?.length === 1 ? { op: "move", nodes, to: to[0] } : null;
    }
    case "color": {
      const none = !body.trim() || body.trim() === "transparent";
      const color = none ? null : readColor(body);
      return nodes && (none || color) ? { op: "color", nodes, color } : null;
    }
    case "replace":
      return body.trim() ? { op: "replace", outline: outline(body) } : null;
    default:
      return null;
  }
}

/** Identifiants dans l'ordre des numéros envoyés au modèle. */
export function mapOrder(doc: MindDoc): string[] {
  const out: string[] = [];
  const walk = (n: MindNode) => {
    out.push(n.id);
    n.children.forEach(walk);
  };
  walk(doc.root);
  return out;
}

/** Applique `edits` à `doc` ; `seen` est la carte telle que le modèle l'a vue. */
export function applyMapEdits(doc: MindDoc, seen: MindDoc, edits: MapEdit[]): ApplyResult & { doc: MindDoc } {
  const order = mapOrder(seen);
  let applied = 0;
  let skipped = 0;
  const id = (n: number) => {
    const known = order[n - 1];
    return known && find(doc.root, known) ? known : null;
  };
  /** Fait `change` sur chaque idée encore là ; la balise compte si une au moins a changé. */
  const each = (nodes: number[], change: (id: string) => MindDoc) => {
    const before = doc;
    for (const n of nodes) {
      const target = id(n);
      if (target) doc = change(target);
    }
    return doc !== before;
  };
  const applyOne = (e: MapEdit): boolean => {
    switch (e.op) {
      case "add": {
        const parent = id(e.node);
        if (!parent) return false;
        doc = addSubtrees(doc, parent, e.trees);
        return true;
      }
      case "text": {
        const target = id(e.node);
        // Libellé changé par l'utilisateur entre-temps : le sien reste.
        if (!target || find(doc.root, target)!.text !== find(seen.root, target)!.text) return false;
        doc = updateNode(doc, target, { text: e.text });
        return true;
      }
      case "delete":
        return each(e.nodes, (n) => (n === "root" ? doc : removeNode(doc, n).doc));
      case "move": {
        const to = id(e.to);
        return !!to && each(e.nodes, (n) => (n === to ? doc : moveNode(doc, n, to)));
      }
      case "color":
        return each(e.nodes, (n) => updateNode(doc, n, { color: e.color ?? undefined }));
      case "replace":
        doc = outlineToMindmap(e.outline, doc.root.text);
        return true;
    }
  };
  for (const e of edits) {
    if (applyOne(e)) applied++;
    else skipped++;
  }
  return { doc, applied, skipped };
}
