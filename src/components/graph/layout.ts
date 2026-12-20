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

const CUTOFF2 = 640000; // au-delà de 800 px, deux pages ne se repoussent plus
/** Au-delà, la répulsion passe par un quadtree (Barnes-Hut) : O(n log n) au lieu de O(n²). */
export const BH_THRESHOLD = 400;

export function repulseExact(list: GNode[], k: number) {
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
      if (d2 > CUTOFF2) continue;
      const f = k / d2;
      const d = Math.sqrt(d2);
      a.vx += (dx / d) * f;
      a.vy += (dy / d) * f;
      b.vx -= (dx / d) * f;
      b.vy -= (dy / d) * f;
    }
  }
}

interface Quad {
  x: number;
  y: number;
  size: number;
  mass: number;
  cx: number;
  cy: number;
  node: GNode | null;
  kids: Quad[] | null;
}

const quad = (x: number, y: number, size: number): Quad => ({ x, y, size, mass: 0, cx: 0, cy: 0, node: null, kids: null });

function insert(q: Quad, n: GNode, depth = 0) {
  q.cx = (q.cx * q.mass + n.x) / (q.mass + 1);
  q.cy = (q.cy * q.mass + n.y) / (q.mass + 1);
  q.mass++;
  if (q.mass === 1) {
    q.node = n;
    return;
  }
  if (depth > 40) return; // pages superposées : on arrête de découper
  if (!q.kids) {
    const h = q.size / 2;
    q.kids = [quad(q.x, q.y, h), quad(q.x + h, q.y, h), quad(q.x, q.y + h, h), quad(q.x + h, q.y + h, h)];
    const old = q.node!;
    q.node = null;
    insert(child(q, old), old, depth + 1);
  }
  insert(child(q, n), n, depth + 1);
}

function child(q: Quad, n: GNode): Quad {
  const h = q.size / 2;
  return q.kids![(n.x >= q.x + h ? 1 : 0) + (n.y >= q.y + h ? 2 : 0)];
}

export function repulseBarnesHut(list: GNode[], k: number) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of list) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x);
    maxY = Math.max(maxY, n.y);
  }
  const root = quad(minX - 1, minY - 1, Math.max(maxX - minX, maxY - minY) + 2);
  for (const n of list) insert(root, n);
  const THETA2 = 0.81;
  for (const a of list) {
    const stack: Quad[] = [root];
    while (stack.length) {
      const q = stack.pop()!;
      if (!q.mass || (q.node === a && !q.kids)) continue;
      let dx = a.x - q.cx;
      let dy = a.y - q.cy;
      let d2 = dx * dx + dy * dy;
      const far = !q.kids || (q.size * q.size) / Math.max(d2, 0.01) < THETA2;
      if (!far) {
        for (const c of q.kids!) stack.push(c);
        continue;
      }
      if (q.node === a) continue;
      if (d2 < 0.01) {
        dx = hash(a.id + String(q.mass)) - 0.5;
        dy = hash(String(q.mass) + a.id) - 0.5;
        d2 = 0.01;
      }
      if (d2 > CUTOFF2 + q.size * q.size) continue;
      const f = (k * q.mass) / d2;
      const d = Math.sqrt(d2);
      a.vx += (dx / d) * f;
      a.vy += (dy / d) * f;
    }
  }
}

/** Un pas de simulation. Renvoie l'énergie cinétique (pour arrêter quand c'est stable). */
export function step(nodes: Map<string, GNode>, edges: GEdge[], alpha = 1, pinned?: string | null): number {
  const list = [...nodes.values()];
  const REPULSE = 7000;
  const SPRING = 0.04;
  const LENGTH = 130;
  const GRAVITY = 0.008;
  if (list.length > BH_THRESHOLD) repulseBarnesHut(list, REPULSE * alpha);
  else repulseExact(list, REPULSE * alpha);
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
