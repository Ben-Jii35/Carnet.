/** Graphe des pages : construction et disposition par forces (pur, testable). */

export interface GNode {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
}

export interface GEdge {
  source: string;
  target: string;
  /** "link" = lien dans le contenu, "child" = page parente. */
  kind: "link" | "child";
}

export interface GraphInput {
  pages: { id: string; parentId: string | null }[];
  links: [string, string][];
  hierarchy: boolean;
  orphans: boolean;
}

/** Nœuds et arêtes dédoublonnés ; les pages isolées sont retirées si `orphans` est faux. */
export function buildGraph({ pages, links, hierarchy, orphans }: GraphInput): { ids: string[]; edges: GEdge[] } {
  const known = new Set(pages.map((p) => p.id));
  const seen = new Set<string>();
  const edges: GEdge[] = [];
  const add = (a: string, b: string, kind: GEdge["kind"]) => {
    if (a === b || !known.has(a) || !known.has(b)) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ source: a, target: b, kind });
  };
  for (const [a, b] of links) add(a, b, "link");
  if (hierarchy) for (const p of pages) if (p.parentId) add(p.parentId, p.id, "child");
  const linked = new Set(edges.flatMap((e) => [e.source, e.target]));
  const ids = pages.map((p) => p.id).filter((id) => orphans || linked.has(id));
  return { ids, edges };
}

/** Graine déterministe : même coffre, même dessin. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function initNodes(ids: string[], edges: GEdge[], prev?: Map<string, GNode>): Map<string, GNode> {
  const nodes = new Map<string, GNode>();
  const r = 40 * Math.sqrt(ids.length + 1);
  for (const id of ids) {
    const old = prev?.get(id);
    const a = hash(id) * Math.PI * 2;
    const d = r * Math.sqrt(hash(id + "r"));
    nodes.set(id, old ? { ...old, degree: 0 } : { id, x: Math.cos(a) * d, y: Math.sin(a) * d, vx: 0, vy: 0, degree: 0 });
  }
  for (const e of edges) {
    const s = nodes.get(e.source);
    const t = nodes.get(e.target);
    if (s && t) {
      s.degree++;
      t.degree++;
    }
  }
  return nodes;
}

/** Un pas de simulation. Renvoie l'énergie cinétique (pour arrêter quand c'est stable). */
export function step(nodes: Map<string, GNode>, edges: GEdge[], alpha = 1, pinned?: string | null): number {
  const list = [...nodes.values()];
  const REPULSE = 7000;
  const SPRING = 0.04;
  const LENGTH = 130;
  const GRAVITY = 0.008;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 0.01) {
        dx = hash(a.id + b.id) - 0.5;
        dy = hash(b.id + a.id) - 0.5;
        d2 = 0.01;
      }
      if (d2 > 640000) continue;
      const f = (REPULSE * alpha) / d2;
      const d = Math.sqrt(d2);
      a.vx += (dx / d) * f;
      a.vy += (dy / d) * f;
      b.vx -= (dx / d) * f;
      b.vy -= (dy / d) * f;
    }
  }
  for (const e of edges) {
    const s = nodes.get(e.source);
    const t = nodes.get(e.target);
    if (!s || !t) continue;
    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const f = (d - LENGTH) * SPRING * alpha;
    s.vx += (dx / d) * f;
    s.vy += (dy / d) * f;
    t.vx -= (dx / d) * f;
    t.vy -= (dy / d) * f;
  }
  let energy = 0;
  for (const n of list) {
    n.vx -= n.x * GRAVITY * alpha;
    n.vy -= n.y * GRAVITY * alpha;
    n.vx *= 0.6;
    n.vy *= 0.6;
    if (n.id === pinned) {
      n.vx = 0;
      n.vy = 0;
      continue;
    }
    n.x += n.vx;
    n.y += n.vy;
    energy += n.vx * n.vx + n.vy * n.vy;
  }
  return energy;
}

/** Voisins directs de `id` (lui compris). */
export function neighbors(id: string, edges: GEdge[]): Set<string> {
  const out = new Set([id]);
  for (const e of edges) {
    if (e.source === id) out.add(e.target);
    if (e.target === id) out.add(e.source);
  }
  return out;
}

export const nodeRadius = (degree: number) => 5 + Math.min(10, Math.sqrt(degree) * 2.4);
