import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { api } from "../../api";
import { scheduleDoc } from "../editor/autosave";
import { registerCanvas } from "../editor/livePages";
import {
  BRANCH_COLORS,
  addChild,
  addSibling,
  addSubtrees,
  colorOf,
  countDescendants,
  edgePath,
  find,
  layout as computeLayout,
  moveNode,
  normalize,
  parentOf,
  parseOutline,
  removeNode,
  updateNode,
  type Layout,
  type MindDoc,
  type Placed,
} from "./model";
import { t as tl } from "../../i18n";

export type MindMapHandle = { getDoc: () => MindDoc; getLayout: () => Layout };

const MAX_HISTORY = 100;

// Mesure du texte avec exactement le style des nœuds (élément caché réutilisé).
let probe: HTMLSpanElement | null = null;
const widthCache = new Map<string, number>();
function measure(text: string, depth: number): number {
  const d = Math.min(depth, 2);
  const key = `${d}|${text}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  if (!probe) {
    probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:absolute;left:-9999px;top:-9999px;visibility:hidden;width:auto;height:auto;";
    document.body.appendChild(probe);
  }
  probe.className = `mm-node d${d}`;
  probe.textContent = text || tl("Sans titre");
  const w = probe.getBoundingClientRect().width + 4;
  const out = Math.ceil(Math.min(d === 0 ? 360 : 300, Math.max(d === 0 ? 120 : 56, w)));
  if (widthCache.size > 2000) widthCache.clear();
  widthCache.set(key, out);
  return out;
}

type Drag = { id: string; startX: number; startY: number; dx: number; dy: number; active: boolean };
type Drop = { id: string; mode: "child" | "before" | "after" } | null;

export function MindMapView({
  pageId,
  initial,
  placeholder,
  onReady,
}: {
  pageId: string;
  initial: unknown;
  placeholder: string;
  onReady?: (h: MindMapHandle) => void;
}) {
  const [doc, setDoc] = useState<MindDoc>(() => normalize(initial));
  const [selected, setSelected] = useState<string>("root");
  const [editing, setEditing] = useState<string | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const past = useRef<MindDoc[]>([]);
  const future = useRef<MindDoc[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  // Tant qu'on n'a pas bougé la vue, la carte se recentre quand sa zone change de taille.
  const touched = useRef(false);
  const docRef = useRef(doc);
  docRef.current = doc;

  const lay = useMemo(
    () => computeLayout(doc.root, (t, depth) => measure(t || (depth === 0 ? placeholder || tl("Idée centrale") : tl("Idée")), depth)),
    [doc, placeholder],
  );
  const layRef = useRef(lay);
  layRef.current = lay;

  useEffect(() => {
    onReady?.({ getDoc: () => docRef.current, getLayout: () => layRef.current });
  }, [onReady]);

  const save = useCallback((d: MindDoc) => scheduleDoc(pageId, () => d, (x) => api.pageSaveContent(pageId, x)), [pageId]);

  /** Applique une modification : historique + enregistrement automatique. */
  const commit = useCallback(
    (next: MindDoc) => {
      if (next === docRef.current) return;
      past.current.push(docRef.current);
      if (past.current.length > MAX_HISTORY) past.current.shift();
      future.current = [];
      setDoc(next);
      save(next);
    },
    [save],
  );

  // L'assistant peut modifier la carte affichée.
  useEffect(
    () =>
      registerCanvas(pageId, {
        get: () => docRef.current,
        set: (d) => {
          const next = normalize(d);
          commit(next);
          docRef.current = next;
        },
      }),
    [pageId, commit],
  );

  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(docRef.current);
    setDoc(prev);
    save(prev);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(docRef.current);
    setDoc(next);
    save(next);
  };

  // Centrage initial sur la racine.
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const center = () => {
      const r = el.getBoundingClientRect();
      if (!touched.current && r.width) setView({ x: r.width / 2, y: r.height / 2, k: 1 });
    };
    center();
    const ro = new ResizeObserver(center);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = () => {
    const el = wrap.current;
    if (!el) return;
    touched.current = true;
    const all = [...lay.nodes.values()];
    const minX = Math.min(...all.map((n) => n.x));
    const maxX = Math.max(...all.map((n) => n.x + n.w));
    const minY = Math.min(...all.map((n) => n.y));
    const maxY = Math.max(...all.map((n) => n.y + n.h));
    const r = el.getBoundingClientRect();
    const k = Math.min(1.5, Math.max(0.2, Math.min((r.width - 80) / (maxX - minX), (r.height - 80) / (maxY - minY))));
    setView({ k, x: r.width / 2 - ((minX + maxX) / 2) * k, y: r.height / 2 - ((minY + maxY) / 2) * k });
  };

  // Garde le nœud sélectionné visible.
  useEffect(() => {
    const n = lay.nodes.get(selected);
    const el = wrap.current;
    if (!n || !el) return;
    const r = el.getBoundingClientRect();
    const sx = n.x * view.k + view.x;
    const sy = n.y * view.k + view.y;
    const m = 40;
    let { x, y } = view;
    if (sx < m) x += m - sx;
    if (sx + n.w * view.k > r.width - m) x -= sx + n.w * view.k - (r.width - m);
    if (sy < m) y += m - sy;
    if (sy + n.h * view.k > r.height - m) y -= sy + n.h * view.k - (r.height - m);
    if (x !== view.x || y !== view.y) setView((v) => ({ ...v, x, y }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, lay]);

  const startEdit = (id: string) => {
    touched.current = true;
    setSelected(id);
    setEditing(id);
  };

  const navigate = (key: string) => {
    const n = lay.nodes.get(selected);
    if (!n) return;
    const parent = parentOf(doc.root, selected);
    const node = find(doc.root, selected)!;
    const visibleKids = node.collapsed ? [] : node.children;
    const toward = (side: "left" | "right") => {
      if (n.side === "center") {
        const kid = visibleKids.find((c) => lay.nodes.get(c.id)?.side === side);
        if (kid) setSelected(kid.id);
      } else if (n.side === side) {
        if (visibleKids[0]) setSelected(visibleKids[Math.floor((visibleKids.length - 1) / 2)].id);
      } else if (parent) setSelected(parent.id);
    };
    if (key === "ArrowRight") toward("right");
    else if (key === "ArrowLeft") toward("left");
    else if (parent && (key === "ArrowUp" || key === "ArrowDown")) {
      // Frères visibles du même côté, dans l'ordre vertical.
      const sibs = [...lay.nodes.values()]
        .filter((p) => p.depth === n.depth && p.side === n.side)
        .sort((a, b) => a.y - b.y);
      const i = sibs.findIndex((p) => p.id === selected);
      const next = sibs[key === "ArrowUp" ? i - 1 : i + 1];
      if (next) setSelected(next.id);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }
    if (mod) return;
    switch (e.key) {
      case "Tab": {
        e.preventDefault();
        const r = addChild(doc, selected);
        commit(r.doc);
        startEdit(r.id);
        break;
      }
      case "Enter": {
        e.preventDefault();
        const r = selected === "root" ? addChild(doc, selected) : addSibling(doc, selected);
        commit(r.doc);
        startEdit(r.id);
        break;
      }
      case "F2":
        e.preventDefault();
        startEdit(selected);
        break;
      case " ": {
        e.preventDefault();
        const n = find(doc.root, selected);
        if (n && n.children.length) commit(updateNode(doc, selected, { collapsed: n.collapsed ? undefined : true }));
        break;
      }
      case "Delete":
      case "Backspace": {
        if (selected === "root") break;
        e.preventDefault();
        const r = removeNode(doc, selected);
        commit(r.doc);
        setSelected(r.select);
        break;
      }
      case "Escape":
        setSelected("root");
        break;
      case "ArrowUp":
      case "ArrowDown":
      case "ArrowLeft":
      case "ArrowRight":
        e.preventDefault();
        navigate(e.key);
        break;
      default:
        // Taper un caractère commence l'édition en remplaçant le texte.
        if (e.key.length === 1 && !e.altKey) {
          e.preventDefault();
          commit(updateNode(doc, selected, { text: e.key }));
          startEdit(selected);
        }
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (editing) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text.trim()) return;
    e.preventDefault();
    const trees = parseOutline(text);
    if (trees.length) commit(addSubtrees(doc, selected, trees));
  };

  // ---------- Déplacement du canevas et zoom ----------

  const pan = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const onBgPointerDown = (e: RPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    if ((e.target as HTMLElement).closest(".mm-node, .mm-toolbar")) return;
    wrap.current?.focus();
    setEditing(null);
    touched.current = true;
    pan.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onBgPointerMove = (e: RPointerEvent) => {
    if (!pan.current) return;
    setView((v) => ({ ...v, x: pan.current!.vx + e.clientX - pan.current!.x, y: pan.current!.vy + e.clientY - pan.current!.y }));
  };
  const onBgPointerUp = () => {
    pan.current = null;
  };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched.current = true;
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        setView((v) => {
          const k = Math.min(2.5, Math.max(0.2, v.k * Math.exp(-e.deltaY * 0.0025)));
          return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
        });
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (f: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return;
    touched.current = true;
    const px = r.width / 2;
    const py = r.height / 2;
    setView((v) => {
      const k = Math.min(2.5, Math.max(0.2, v.k * f));
      return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
    });
  };

  // ---------- Glisser un nœud pour réorganiser ----------

  const dropTarget = (clientX: number, clientY: number, dragged: string): Drop => {
    const r = wrap.current!.getBoundingClientRect();
    const x = (clientX - r.left - view.x) / view.k;
    const y = (clientY - r.top - view.y) / view.k;
    for (const p of lay.nodes.values()) {
      if (p.id === dragged || isInside(dragged, p.id)) continue;
      if (x >= p.x && x <= p.x + p.w && y >= p.y - 4 && y <= p.y + p.h + 4) {
        if (p.id === "root") return { id: p.id, mode: "child" };
        const rel = (y - p.y) / p.h;
        return { id: p.id, mode: rel < 0.28 ? "before" : rel > 0.72 ? "after" : "child" };
      }
    }
    return null;
  };
  const isInside = (ancestor: string, id: string) => {
    const a = find(doc.root, ancestor);
    return !!a && !!find(a, id);
  };

  const onNodePointerDown = (e: RPointerEvent, id: string) => {
    if (e.button !== 0 || editing === id) return;
    e.stopPropagation();
    wrap.current?.focus();
    setSelected(id);
    if (editing) setEditing(null);
    if (id === "root") return;
    setDrag({ id, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, active: false });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onNodePointerMove = (e: RPointerEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const active = drag.active || Math.hypot(dx, dy) > 5;
    setDrag({ ...drag, dx, dy, active });
    if (active) setDrop(dropTarget(e.clientX, e.clientY, drag.id));
  };
  const onNodePointerUp = () => {
    if (drag?.active && drop) {
      if (drop.mode === "child") commit(moveNode(doc, drag.id, drop.id));
      else {
        const parent = parentOf(doc.root, drop.id);
        if (parent) {
          const i = parent.children.findIndex((c) => c.id === drop.id);
          commit(moveNode(doc, drag.id, parent.id, drop.mode === "before" ? i : i + 1));
        }
      }
    }
    setDrag(null);
    setDrop(null);
  };

  const sel = find(doc.root, selected);
  const setColor = (c: string | undefined) => commit(updateNode(doc, selected, { color: c }));

  return (
    <div
      ref={wrap}
      className={`mindmap${drag?.active ? " dragging" : ""}`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onPointerDown={onBgPointerDown}
      onPointerMove={onBgPointerMove}
      onPointerUp={onBgPointerUp}
    >
      <div className="mm-stage" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <svg className="mm-edges" style={{ overflow: "visible" }} width="1" height="1">
          {lay.edges.map((e) => {
            const a = lay.nodes.get(e.from)!;
            const b = lay.nodes.get(e.to)!;
            return <path key={e.to} d={edgePath(a, b)} stroke={colorOf(doc.root, b.id)} />;
          })}
        </svg>
        {[...lay.nodes.values()].map((p) => (
          <NodeBox
            key={p.id}
            p={p}
            color={p.depth === 0 ? undefined : colorOf(doc.root, p.id)}
            placeholder={p.depth === 0 ? placeholder || tl("Idée centrale") : tl("Idée")}
            selected={selected === p.id}
            editing={editing === p.id}
            dragging={drag?.active && drag.id === p.id ? { dx: drag.dx / view.k, dy: drag.dy / view.k } : null}
            drop={drop?.id === p.id ? drop.mode : null}
            onPointerDown={(e) => onNodePointerDown(e, p.id)}
            onPointerMove={onNodePointerMove}
            onPointerUp={onNodePointerUp}
            onDoubleClick={() => startEdit(p.id)}
            onToggle={() => commit(updateNode(doc, p.id, { collapsed: p.node.collapsed ? undefined : true }))}
            onCommitText={(text, then) => {
              setEditing(null);
              wrap.current?.focus();
              const base = text !== p.node.text ? updateNode(docRef.current, p.id, { text }) : docRef.current;
              if (then) {
                const r = then === "child" || p.id === "root" ? addChild(base, p.id) : addSibling(base, p.id);
                commit(r.doc);
                startEdit(r.id);
              } else commit(base);
            }}
          />
        ))}
      </div>

      <div className="mm-toolbar" onPointerDown={(e) => e.stopPropagation()}>
        <button className="btn small" title={tl("Ajouter une idée enfant (Tab)")} onClick={() => {
          const r = addChild(doc, selected);
          commit(r.doc);
          startEdit(r.id);
        }}>
          {tl("+ Enfant")}
        </button>
        <button className="btn small" title={tl("Ajouter une idée sœur (Entrée)")} disabled={selected === "root"} onClick={() => {
          const r = addSibling(doc, selected);
          commit(r.doc);
          startEdit(r.id);
        }}>
          {tl("+ Sœur")}
        </button>
        <span className="mm-sep" />
        {selected !== "root" && (
          <div className="mm-colors" aria-label={tl("Couleur de la branche")}>
            {BRANCH_COLORS.map((c) => (
              <button
                key={c}
                className={`mm-swatch${sel?.color === c ? " on" : ""}`}
                style={{ background: c }}
                title={tl("Couleur de la branche")}
                onClick={() => setColor(c)}
              />
            ))}
            <button className="mm-swatch auto" title={tl("Couleur automatique")} onClick={() => setColor(undefined)} />
            <span className="mm-sep" />
          </div>
        )}
        <button className="btn small" title={tl("Annuler (Ctrl+Z)")} disabled={!past.current.length} onClick={undo}>
          {tl("Annuler")}
        </button>
        <button className="btn small" title={tl("Ajuster à l'écran")} onClick={fit}>
          {tl("Ajuster")}
        </button>
        <button className="btn small" onClick={() => zoomBy(1 / 1.2)} title={tl("Dézoomer")}>
          −
        </button>
        <span className="mm-zoom">{Math.round(view.k * 100)} %</span>
        <button className="btn small" onClick={() => zoomBy(1.2)} title={tl("Zoomer")}>
          +
        </button>
      </div>
      <div className="mm-hint">
        {tl("Tab : enfant · Entrée : sœur · F2 : renommer · Espace : replier · Suppr : effacer · glisser pour déplacer")}
      </div>
    </div>
  );
}

function NodeBox({
  p, color, placeholder, selected, editing, dragging, drop, onPointerDown, onPointerMove, onPointerUp, onDoubleClick, onToggle, onCommitText,
}: {
  p: Placed;
  color?: string;
  placeholder: string;
  selected: boolean;
  editing: boolean;
  dragging: { dx: number; dy: number } | null;
  drop: "child" | "before" | "after" | null;
  onPointerDown: (e: RPointerEvent) => void;
  onPointerMove: (e: RPointerEvent) => void;
  onPointerUp: () => void;
  onDoubleClick: () => void;
  onToggle: () => void;
  onCommitText: (text: string, then?: "child" | "sibling") => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(p.node.text);
  const closed = useRef(false);
  const finish = (then?: "child" | "sibling") => {
    if (closed.current) return;
    closed.current = true;
    onCommitText(draft.trim(), then);
  };
  useLayoutEffect(() => {
    if (editing) {
      closed.current = false;
      setDraft(p.node.text);
      const el = input.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const hidden = p.node.collapsed ? countDescendants(p.node) : 0;
  const cls = [
    "mm-node",
    `d${Math.min(p.depth, 2)}`,
    selected && "selected",
    dragging && "ghost",
    drop && `drop-${drop}`,
    !p.node.text && p.depth > 0 && "empty",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={cls}
      data-id={p.id}
      style={{
        left: p.x,
        top: p.y,
        width: p.w,
        height: p.h,
        ...(color ? { ["--branch" as string]: color } : {}),
        ...(dragging ? { transform: `translate(${dragging.dx}px, ${dragging.dy}px)` } : {}),
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={onDoubleClick}
    >
      {editing ? (
        <input
          ref={input}
          className="mm-input"
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onPointerDown={(e) => e.stopPropagation()}
          onBlur={() => finish()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              e.preventDefault();
              finish("sibling");
            } else if (e.key === "Tab") {
              e.preventDefault();
              finish("child");
            } else if (e.key === "Escape") {
              e.preventDefault();
              finish();
            }
          }}
        />
      ) : (
        <span className="mm-label">{p.node.text || placeholder}</span>
      )}
      {p.node.children.length > 0 && p.depth > 0 && (
        <button
          className={`mm-fold ${p.side}`}
          title={p.node.collapsed ? tl("Déplier") : tl("Replier")}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onToggle}
        >
          {p.node.collapsed ? hidden : "−"}
        </button>
      )}
    </div>
  );
}
