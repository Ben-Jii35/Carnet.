// Modifications d'un dessin demandées par l'IA. Les formes sont numérotées dans l'ordre du dessin,
// comme dans `ai_pages.rs` ; le texte écrit dans une forme ou sur une flèche fait partie d'elle.
import { isObject, readColor, readNumbers, readObjects, type ApplyResult, type Fields, type Tag } from "./reply";

/** Élément Excalidraw, tel qu'enregistré. */
export type Shape = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
/** `convertToExcalidrawElements` : mesure les textes et complète les éléments. Passé en paramètre car Excalidraw est lourd. */
export type Convert = (skeletons: Shape[]) => Shape[];

export type DrawingEdit = { op: "add"; items: Fields[] } | { op: "change"; shapes: number[]; fields: Fields } | { op: "delete"; shapes: number[] };

const BOXES = new Set(["rectangle", "ellipse", "diamond"]);
const TYPES = new Set([...BOXES, "text", "arrow", "line"]);
const isPath = (type: unknown) => type === "arrow" || type === "line";
const LIMIT = 100_000;
const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.max(-LIMIT, Math.min(LIMIT, n)) : null;
};
const size = (v: unknown, usual: number) => Math.max(10, num(v) ?? usual);
const label = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

export function readDrawingEdit({ attrs: a, body }: Tag): DrawingEdit | null {
  const shapes = readNumbers(a.shape);
  switch (a.op) {
    case "add": {
      const items = readObjects(body);
      return items && { op: "add", items };
    }
    case "change": {
      const fields = readObjects(body);
      return shapes && fields?.length === 1 ? { op: "change", shapes, fields: fields[0] } : null;
    }
    case "delete":
      return shapes && { op: "delete", shapes };
    default:
      return null;
  }
}

/** Formes dans l'ordre des numéros envoyés au modèle. */
export function shapesOf(elements: readonly Shape[]): Shape[] {
  const live = elements.filter((e) => !e.isDeleted);
  const ids = new Set(live.map((e) => e.id));
  return live.filter((e) => !(e.type === "text" && e.containerId && ids.has(e.containerId)));
}

type Point = [number, number];
const center = (e: Shape): Point => [e.x + e.width / 2, e.y + e.height / 2];
const GAP = 6;

/** Point où une flèche vers `toward` quitte le bord de `e`. */
export function edge(e: Shape, toward: Point): Point {
  const [cx, cy] = center(e);
  const [dx, dy] = [toward[0] - cx, toward[1] - cy];
  const far = Math.hypot(dx, dy);
  if (!far) return [cx, cy];
  const [w, h] = [Math.max(1, e.width / 2), Math.max(1, e.height / 2)];
  const t = e.type === "ellipse" ? 1 / Math.hypot(dx / w, dy / h) : e.type === "diamond" ? 1 / (Math.abs(dx) / w + Math.abs(dy) / h) : Math.min(w / Math.abs(dx || 1e-9), h / Math.abs(dy || 1e-9));
  const k = t + GAP / far;
  return [cx + dx * k, cy + dy * k];
}

/** Applique `edits` aux éléments d'un dessin ; `seen` : ids des formes telles que le modèle les a vues. */
export function applyDrawingEdits(elements: readonly Shape[], seen: string[], edits: DrawingEdit[], convert: Convert): ApplyResult & { elements: Shape[]; touched: string[] } {
  const all = new Map<string, Shape>(elements.map((e) => [e.id, e]));
  const touched = new Set<string>();
  /** Nouvelles formes par le nom que le modèle leur a donné. */
  const names = new Map<string, string>();
  let applied = 0;
  let skipped = 0;
  const count = (ok: boolean) => void (ok ? applied++ : skipped++);

  const live = (id: string | undefined | null) => {
    const e = id ? all.get(id) : undefined;
    return e && !e.isDeleted ? e : null;
  };
  /** Écrit une nouvelle version d'un élément : Excalidraw compare les versions. */
  const put = (e: Shape, patch: Shape) => {
    const next = { ...e, ...patch, version: (all.get(e.id)?.version ?? e.version ?? 0) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() };
    all.set(e.id, next);
    return next;
  };
  const textOf = (e: Shape) => [...all.values()].find((t) => t.type === "text" && t.containerId === e.id && !t.isDeleted) ?? null;
  const others = (e: Shape, drop: string) => (e.boundElements ?? []).filter((b: Shape) => b.id !== drop);
  const attach = (id: string, bound: { id: string; type: string }) => {
    const e = live(id);
    if (e) put(e, { boundElements: [...others(e, bound.id), bound] });
  };
  const resolve = (ref: unknown): string | null => {
    const name = label(ref);
    const id = names.get(name) ?? (/^\d+$/.test(name) ? seen[Number(name) - 1] : undefined);
    const e = live(id);
    return e && !isPath(e.type) ? e.id : null;
  };
  const style = (f: Fields): Shape => {
    const background = readColor(f.background);
    const stroke = readColor(f.stroke);
    return { ...(background && { backgroundColor: background, fillStyle: "solid" }), ...(stroke && { strokeColor: stroke }) };
  };
  const font = (f: Fields) => {
    const n = num(f.fontSize);
    return n ? { fontSize: Math.max(8, Math.min(200, n)) } : {};
  };

  /** (Ré)écrit le texte d'une forme ou d'une flèche ; une forme trop petite s'agrandit. */
  const setLabel = (e: Shape, text: string, extra: Shape = {}) => {
    const old = textOf(e);
    if (!text) {
      if (old) {
        put(old, { isDeleted: true });
        put(e, { boundElements: others(e, old.id) });
      }
      return;
    }
    const keep = old ? { fontSize: old.fontSize, fontFamily: old.fontFamily, strokeColor: old.strokeColor, textAlign: old.textAlign, verticalAlign: old.verticalAlign } : {};
    const { boundElements: _bound, startBinding: _start, endBinding: _end, ...bare } = e;
    const made = convert([{ ...bare, label: { ...keep, ...extra, text } }]);
    const box = made.find((m) => m.id === e.id);
    const written = made.find((m) => m.type === "text");
    if (!box || !written) throw new Error("texte non mesuré");
    const id = old?.id ?? written.id;
    all.set(id, { ...written, id, containerId: e.id, version: (old?.version ?? 0) + 1 });
    put(e, { ...(!isPath(e.type) && { x: box.x, y: box.y, width: box.width, height: box.height }), boundElements: [...others(e, id), { id, type: "text" }] });
  };

  /** Replace une flèche droite entre les formes qu'elle relie, avec son texte au milieu. */
  const route = (id: string, ends: { from?: Point; to?: Point } = {}) => {
    const e = live(id);
    if (!e || e.points?.length !== 2 || e.elbowed) return;
    const [a, b] = [live(e.startBinding?.elementId), live(e.endBinding?.elementId)];
    const free = { from: ends.from ?? ([e.x, e.y] as Point), to: ends.to ?? ([e.x + e.points[1][0], e.y + e.points[1][1]] as Point) };
    const from = a ? edge(a, b ? center(b) : free.to) : free.from;
    const to = b ? edge(b, a ? center(a) : free.from) : free.to;
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    put(e, { x: from[0], y: from[1], width: Math.abs(dx), height: Math.abs(dy), points: [[0, 0], [dx, dy]], lastCommittedPoint: null });
    const t = textOf(e);
    if (t) put(t, { x: from[0] + dx / 2 - t.width / 2, y: from[1] + dy / 2 - t.height / 2 });
  };
  const bind = (id: string, key: "startBinding" | "endBinding", target: string | null) => {
    const e = live(id)!;
    const old = live(e[key]?.elementId);
    if (old && old.id !== target) put(old, { boundElements: others(old, id) });
    put(live(id)!, { [key]: target ? { elementId: target, focus: 0, gap: GAP } : null });
    if (target) attach(target, { id, type: "arrow" });
  };
  const point = (f: Fields, x: string, y: string): Point | undefined => {
    const [a, b] = [num(f[x]), num(f[y])];
    return a !== null && b !== null ? [a, b] : undefined;
  };

  const add = (f: Fields): boolean => {
    const type = String(f.type);
    const text = label(f.text);
    let base: Shape;
    if (isPath(type)) {
      const [from, to] = type === "arrow" ? [resolve(f.from), resolve(f.to)] : [null, null];
      const [p, q] = [point(f, "x", "y"), point(f, "x2", "y2")];
      if (!(from || p) || !(to || q) || (from && from === to)) return false;
      const [s, e] = [p ?? center(live(from)!), q ?? center(live(to)!)];
      const [dx, dy] = [e[0] - s[0], e[1] - s[1]];
      base = convert([{ type, x: s[0], y: s[1], width: Math.abs(dx), height: Math.abs(dy), points: [[0, 0], [dx, dy]], ...style(f) }])[0];
      all.set(base.id, base);
      if (from) bind(base.id, "startBinding", from);
      if (to) bind(base.id, "endBinding", to);
      route(base.id);
      if (text && type === "arrow") setLabel(live(base.id)!, text, font(f));
    } else {
      const at = { x: num(f.x) ?? 0, y: num(f.y) ?? 0 };
      if (type === "text") {
        if (!text) return false;
        base = convert([{ type, ...at, text, ...font(f), ...style(f) }])[0];
        all.set(base.id, base);
      } else {
        base = convert([{ type, ...at, width: size(f.width, 200), height: size(f.height, 80), ...(type !== "ellipse" && { roundness: { type: type === "diamond" ? 2 : 3 } }), ...style(f) }])[0];
        all.set(base.id, base);
        if (text) setLabel(base, text, font(f));
      }
    }
    const name = label(f.id);
    if (name) names.set(name, base.id);
    touched.add(base.id);
    return true;
  };

  const change = (id: string, f: Fields) => {
    let e = live(id)!;
    const [x, y] = [num(f.x), num(f.y)];
    if (isPath(e.type)) {
      put(e, style(f));
      if (e.type === "arrow") {
        for (const [key, side] of [["from", "startBinding"], ["to", "endBinding"]] as const) {
          const target = key in f ? resolve(f[key]) : null;
          if (target) bind(id, side, target);
        }
      }
      route(id, { from: point(f, "x", "y"), to: point(f, "x2", "y2") });
      if (e.type === "arrow" && "text" in f) setLabel(live(id)!, label(f.text), font(f));
    } else {
      const move = { x: x ?? e.x, y: y ?? e.y };
      const [dx, dy] = [move.x - e.x, move.y - e.y];
      const inner = textOf(e);
      const resizable = BOXES.has(e.type) || e.type === "image";
      e = put(e, { ...move, ...style(f), ...(resizable && { width: size(f.width, e.width), height: size(f.height, e.height) }) });
      if (e.type === "text") {
        if ("text" in f || "fontSize" in f) {
          const made = convert([{ type: "text", x: e.x, y: e.y, fontFamily: e.fontFamily, fontSize: e.fontSize, ...font(f), text: label(f.text) || e.originalText || e.text }])[0];
          put(e, { text: made.text, originalText: made.originalText, fontSize: made.fontSize, width: made.width, height: made.height });
        }
      } else if (BOXES.has(e.type)) {
        if (inner && (dx || dy)) put(inner, { x: inner.x + dx, y: inner.y + dy });
        const text = "text" in f ? label(f.text) : inner ? inner.originalText || inner.text : "";
        if ("text" in f || (inner && ["width", "height", "fontSize"].some((k) => k in f))) setLabel(e, text, font(f));
      }
      // Les flèches accrochées suivent la forme.
      for (const b of live(id)!.boundElements ?? []) if (b.type === "arrow") route(b.id);
    }
    touched.add(id);
  };

  const remove = (id: string) => {
    const e = live(id)!;
    const inner = textOf(e);
    if (inner) put(inner, { isDeleted: true });
    put(e, { isDeleted: true });
    for (const o of [...all.values()]) {
      if (o.isDeleted) continue;
      const patch: Shape = {};
      if (o.startBinding?.elementId === id) patch.startBinding = null;
      if (o.endBinding?.elementId === id) patch.endBinding = null;
      if (o.boundElements?.some((b: Shape) => b.id === id)) patch.boundElements = others(o, id);
      if (Object.keys(patch).length) put(o, patch);
    }
  };

  /** Un échec (texte impossible à mesurer…) laisse le dessin comme avant cette modification. */
  const attempt = (run: () => boolean) => {
    const before = new Map(all);
    let ok = false;
    try {
      ok = run();
    } catch {
      // Compté comme non appliqué.
    }
    if (!ok) {
      all.clear();
      before.forEach((v, k) => all.set(k, v));
    }
    count(ok);
  };
  const targets = (shapes: number[]) => shapes.map((n) => seen[n - 1]).filter((id) => live(id));

  for (const e of edits) {
    if (e.op === "add") continue;
    attempt(() => {
      const ids = targets(e.shapes);
      ids.forEach((id) => live(id) && (e.op === "delete" ? remove(id) : change(id, e.fields)));
      return ids.length > 0;
    });
  }
  // Les formes d'abord : une flèche peut citer une forme écrite après elle.
  const items = edits.flatMap((e) => (e.op === "add" ? e.items : []));
  for (const wantPath of [false, true]) {
    for (const f of items) {
      const known = isObject(f) && TYPES.has(String(f.type));
      if (known ? isPath(f.type) === wantPath : !wantPath) attempt(() => known && add(f));
    }
  }
  return { elements: [...all.values()], applied, skipped, touched: [...touched].filter((id) => live(id)) };
}
