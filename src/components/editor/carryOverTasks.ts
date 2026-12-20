/** Cases non cochées d'une note précédente, à reprendre dans la note du jour. */
export interface JNode {
  type?: string;
  attrs?: Record<string, unknown>;
  text?: string;
  content?: JNode[];
}

export const nodeText = (n: JNode): string => (n.text ?? "") + (n.content ?? []).map(nodeText).join("");

/** Texte de la ligne d'une case (sans ses sous-cases). */
const ownText = (item: JNode) => (item.content ?? []).filter((c) => c.type !== "taskList").map(nodeText).join(" ").trim();

/**
 * Les cases non cochées de `doc` (sous-cases non cochées comprises), sauf celles dont le texte
 * figure déjà dans `existing` (déjà reprises). Les sous-cases cochées sont retirées.
 */
export function uncheckedTasks(doc: JNode | null | undefined, existing: Set<string>): JNode[] {
  const out: JNode[] = [];
  const prune = (item: JNode): JNode => ({
    ...item,
    content: (item.content ?? [])
      .map((c) => (c.type === "taskList" ? { ...c, content: (c.content ?? []).filter((i) => !i.attrs?.checked).map(prune) } : c))
      .filter((c) => c.type !== "taskList" || (c.content ?? []).length > 0),
  });
  const walk = (n: JNode) => {
    if (n.type === "taskItem") {
      const t = ownText(n);
      if (!n.attrs?.checked && t && !existing.has(t)) out.push(prune(n));
      return; // les sous-cases suivent leur parent
    }
    (n.content ?? []).forEach(walk);
  };
  if (doc) walk(doc);
  return out;
}

/** Textes de toutes les cases d'un document (pour ne pas reprendre deux fois la même). */
export function taskTexts(doc: JNode | null | undefined): Set<string> {
  const s = new Set<string>();
  const walk = (n: JNode) => {
    if (n.type === "taskItem") s.add(ownText(n));
    (n.content ?? []).forEach(walk);
  };
  if (doc) walk(doc);
  return s;
}
