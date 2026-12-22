import { iconText, parsePageIcon } from "../common/iconValue";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { useCategories } from "../../stores/categories";
import { displayTitle } from "../../stores/tree";
import { fold } from "../search/match";
import { Icon, type IconName } from "../common/Icon";
import { buildGraph, initNodes, neighbors, nodeRadius, step, type GNode } from "./layout";
import { t as tl } from "../../i18n";

const OPTS_KEY = "carnet.graph";

interface Opts {
  hierarchy: boolean;
  orphans: boolean;
  labels: boolean;
}

function loadOpts(): Opts {
  try {
    return { hierarchy: true, orphans: false, labels: true, ...JSON.parse(localStorage.getItem(OPTS_KEY) ?? "{}") };
  } catch {
    return { hierarchy: true, orphans: false, labels: true };
  }
}

interface Cam {
  x: number;
  y: number;
  k: number;
}

/** Taille de l'icône d'un titre et espace qui la suit, en pixels à l'écran. */
const ICON = 13;
const ICON_GAP = 4;

/** Titre d'un nœud, précédé de l'icône au trait de la page si elle en a une ; l'ensemble est centré sous le nœud. */
function NodeLabel({ text, icon, y, k }: { text: string; icon: { name: IconName; color: string | null } | null; y: number; k: number }) {
  const ref = useRef<SVGTextElement>(null);
  const [width, setWidth] = useState(0);
  const hasIcon = !!icon;
  // Largeur ramenée à l'écran : elle ne dépend pas du zoom, inutile de la remesurer à chaque image.
  useLayoutEffect(() => {
    if (hasIcon && ref.current) setWidth(ref.current.getComputedTextLength() * k);
  }, [text, hasIcon]); // eslint-disable-line react-hooks/exhaustive-deps
  const shift = hasIcon ? (ICON + ICON_GAP) / 2 : 0;
  return (
    <>
      {icon && (
        <g
          className="graph-icon"
          transform={`translate(${(-width / 2 - shift) / k} ${y - 11 / k}) scale(${1 / k})`}
          style={icon.color ? { ["--cat" as string]: icon.color } : undefined}
        >
          <rect x={-1} y={-1} width={ICON + 2} height={ICON + 2} rx={3} />
          <Icon name={icon.name} size={ICON} />
        </g>
      )}
      <text ref={ref} x={shift / k} y={y} fontSize={12 / k}>
        {text}
      </text>
    </>
  );
}

/** Vue graphe : les pages et leurs liens, disposés par forces. Clic = ouvrir, glisser = déplacer. */
export function GraphView({ focus }: { focus?: string }) {
  const allPages = useApp((s) => s.pages);
  const catAssign = useCategories((s) => s.byType.page);
  const categories = useCategories((s) => s.categories);
  const catColor = useMemo(() => new Map(categories.map((c) => [c.id, c.color])), [categories]);
  useEffect(() => {
    if (!useCategories.getState().categories.length) void useCategories.getState().load();
  }, []);
  const openPage = useApp((s) => s.openPage);
  const fail = useApp((s) => s.fail);
  const [links, setLinks] = useState<[string, string][] | null>(null);
  const [opts, setOpts] = useState<Opts>(loadOpts);
  const [query, setQuery] = useState("");
  const [hover, setHover] = useState<string | null>(null);
  const [cam, setCam] = useState<Cam>({ x: 0, y: 0, k: 1 });
  const [, setTick] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const nodesRef = useRef<Map<string, GNode>>(new Map());
  const drag = useRef<null | { id: string | null; sx: number; sy: number; cx: number; cy: number; moved: boolean }>(null);
  const alpha = useRef(1);
  const raf = useRef(0);
  const fitted = useRef(false);

  useEffect(() => {
    api.pageLinksAll().then(setLinks).catch(fail);
  }, [fail, allPages]);

  useEffect(() => localStorage.setItem(OPTS_KEY, JSON.stringify(opts)), [opts]);

  const pages = useMemo(() => allPages.filter((p) => p.trashedAt === null && !p.isTemplate), [allPages]);
  const byId = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);
  const graph = useMemo(
    () => buildGraph({ pages, links: links ?? [], hierarchy: opts.hierarchy, orphans: opts.orphans || !!focus }),
    [pages, links, opts.hierarchy, opts.orphans, focus],
  );

  // (Ré)initialise les positions en gardant celles déjà calculées, puis relance la simulation.
  useEffect(() => {
    if (!links) return;
    nodesRef.current = initNodes(graph.ids, graph.edges, nodesRef.current);
    alpha.current = 1;
    kick();
  }, [graph, links]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const kick = () => {
    cancelAnimationFrame(raf.current);
    const loop = () => {
      const pinned = drag.current?.id ?? null;
      let e = 0;
      // Gros graphe : un seul pas par image pour garder l'interface fluide.
      const steps = nodesRef.current.size > 1500 ? 1 : 3;
      for (let i = 0; i < steps; i++) e = step(nodesRef.current, graph.edges, alpha.current, pinned);
      alpha.current = Math.max(0.05, alpha.current * 0.985);
      setTick((t) => t + 1);
      if (e > 0.02 || drag.current) raf.current = requestAnimationFrame(loop);
      else if (!fitted.current && !focus) {
        fitted.current = true;
        fit();
      }
    };
    raf.current = requestAnimationFrame(loop);
  };

  const size = () => {
    const r = wrap.current?.getBoundingClientRect();
    return { w: r?.width ?? 800, h: r?.height ?? 600, left: r?.left ?? 0, top: r?.top ?? 0 };
  };
  const toWorld = (clientX: number, clientY: number) => {
    const { w, h, left, top } = size();
    return { x: (clientX - left - w / 2) / cam.k + cam.x, y: (clientY - top - h / 2) / cam.k + cam.y };
  };

  const matches = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return null;
    return new Set(graph.ids.filter((id) => fold(displayTitle(byId.get(id))).includes(q)));
  }, [query, graph.ids, byId]);

  const active = hover ?? focus ?? null;
  const near = useMemo(() => (active ? neighbors(active, graph.edges) : null), [active, graph.edges]);

  // Centre la caméra sur la page de départ une fois la disposition posée.
  const centered = useRef(false);
  useEffect(() => {
    if (!focus || centered.current) return;
    const n = nodesRef.current.get(focus);
    if (n && alpha.current < 0.3) {
      centered.current = true;
      setCam({ x: n.x, y: n.y, k: 1.3 });
    }
  });

  const onWheel = (e: React.WheelEvent) => {
    const k = Math.min(4, Math.max(0.2, cam.k * Math.exp(-e.deltaY * 0.0015)));
    const p = toWorld(e.clientX, e.clientY);
    setCam({ k, x: p.x - (p.x - cam.x) * (cam.k / k), y: p.y - (p.y - cam.y) * (cam.k / k) });
  };

  const onDown = (e: React.PointerEvent, id: string | null) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { id, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false };
    if (id) {
      alpha.current = Math.max(alpha.current, 0.3);
      kick();
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) d.moved = true;
    if (d.id) {
      const n = nodesRef.current.get(d.id);
      const p = toWorld(e.clientX, e.clientY);
      if (n) {
        n.x = p.x;
        n.y = p.y;
      }
    } else {
      setCam((c) => ({ ...c, x: d.cx - (e.clientX - d.sx) / c.k, y: d.cy - (e.clientY - d.sy) / c.k }));
    }
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.id && !d.moved) openPage(d.id);
  };

  const fit = () => {
    const ns = [...nodesRef.current.values()];
    if (!ns.length) return;
    const xs = ns.map((n) => n.x);
    const ys = ns.map((n) => n.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const { w, h } = size();
    const k = Math.min(2, Math.max(0.2, Math.min(w / (x1 - x0 + 160), h / (y1 - y0 + 120))));
    setCam({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, k });
  };

  const { w, h } = size();
  const vb = `${cam.x - w / 2 / cam.k} ${cam.y - h / 2 / cam.k} ${w / cam.k} ${h / cam.k}`;
  const nodes = graph.ids.map((id) => nodesRef.current.get(id)).filter((n): n is GNode => !!n);
  const dim = (id: string) => (near ? !near.has(id) : matches ? !matches.has(id) : false);
  const colorOf = (id: string) => {
    const c = catAssign[id]?.[0];
    return c ? catColor.get(c) : undefined;
  };
  const forced = (n: GNode) => n.id === active || (matches?.has(n.id) ?? false) || (near?.has(n.id) ?? false);
  const lineIcon = (n: GNode) => {
    const p = parsePageIcon(byId.get(n.id)?.icon);
    return p && "name" in p ? p : null;
  };
  const labelText = (n: GNode) => {
    const p = byId.get(n.id);
    const t = displayTitle(p);
    return iconText(p?.icon) + (t.length > 32 ? `${t.slice(0, 31)}…` : t);
  };
  // Titres sans chevauchement : les plus importants d'abord, les autres
  // seulement s'il reste de la place (en coordonnées écran).
  const labeled = new Set<string>();
  {
    const boxes: [number, number, number, number][] = [];
    const cands = nodes
      .filter((n) => forced(n) || opts.labels)
      .sort((a, b) => Number(forced(b)) - Number(forced(a)) || b.degree - a.degree);
    for (const n of cands) {
      const r = nodeRadius(n.degree) / Math.sqrt(cam.k);
      const cx = (n.x - cam.x) * cam.k;
      const top = (n.y + r - cam.y) * cam.k + 2;
      // Hors de l'écran : pas de titre (et pas de calcul de chevauchement).
      if (!forced(n) && (Math.abs(cx) > w / 2 + 120 || Math.abs(top) > h / 2 + 40)) continue;
      const half = (labelText(n).length * 6.6 + (lineIcon(n) ? ICON + ICON_GAP : 0)) / 2 + 3;
      const box: [number, number, number, number] = [cx - half, top, cx + half, top + 15];
      const hit = boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
      if (hit && !forced(n)) continue;
      boxes.push(box);
      labeled.add(n.id);
    }
  }
  const showLabel = (n: GNode) => labeled.has(n.id);
  const toggle = (k: keyof Opts) => setOpts((o) => ({ ...o, [k]: !o[k] }));

  return (
    <div className="graph-page">
      <header className="page-topbar">
        <nav className="crumbs">
          <span className="crumb current">{tl("Graphe")}</span>
        </nav>
        <div className="graph-tools">
          <label className="graph-search">
            <Icon name="search" size={14} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tl("Filtrer…")} />
          </label>
          <button className={`chip${opts.hierarchy ? " on" : ""}`} onClick={() => toggle("hierarchy")} title={tl("Relier chaque page à sa page parente")}>
            {tl("Hiérarchie")}
          </button>
          <button className={`chip${opts.orphans ? " on" : ""}`} onClick={() => toggle("orphans")} title={tl("Afficher les pages sans aucun lien")}>
            {tl("Pages isolées")}
          </button>
          <button className={`chip${opts.labels ? " on" : ""}`} onClick={() => toggle("labels")}>
            {tl("Titres")}
          </button>
          <button className="icon-btn" onClick={fit} title={tl("Tout afficher")}>
            <Icon name="eye" />
          </button>
        </div>
      </header>
      <div className="graph-canvas" ref={wrap} onWheel={onWheel} onPointerDown={(e) => onDown(e, null)} onPointerMove={onMove} onPointerUp={onUp}>
        {links && nodes.length === 0 && (
          <div className="graph-empty muted">
            {tl("Aucun lien pour l'instant. Tapez")} <kbd>@</kbd> ou <kbd>[[</kbd> {tl("dans une page pour en relier une autre.")}
          </div>
        )}
        <svg width="100%" height="100%" viewBox={vb}>
          <g className="graph-edges">
            {graph.edges.map((e) => {
              const s = nodesRef.current.get(e.source);
              const t = nodesRef.current.get(e.target);
              if (!s || !t) return null;
              const lit = !!active && (e.source === active || e.target === active);
              return (
                <line
                  key={e.source + e.target}
                  x1={s.x}
                  y1={s.y}
                  x2={t.x}
                  y2={t.y}
                  className={`${e.kind}${lit ? " lit" : ""}${near && !lit ? " dim" : ""}`}
                  strokeWidth={1.2 / Math.sqrt(cam.k)}
                />
              );
            })}
          </g>
          <g>
            {nodes.map((n) => {
              const r = nodeRadius(n.degree) / Math.sqrt(cam.k);
              return (
                <g
                  key={n.id}
                  className={`graph-node${n.id === active ? " active" : ""}${n.id === focus ? " focus" : ""}${dim(n.id) ? " dim" : ""}`}
                  transform={`translate(${n.x} ${n.y})`}
                  onPointerDown={(e) => onDown(e, n.id)}
                  onPointerEnter={() => setHover(n.id)}
                  onPointerLeave={() => setHover((x) => (x === n.id ? null : x))}
                >
                  <title>{displayTitle(byId.get(n.id))}</title>
                  <circle r={r} style={colorOf(n.id) && n.id !== active && n.id !== focus ? { fill: colorOf(n.id) } : undefined} />
                  {showLabel(n) && <NodeLabel text={labelText(n)} icon={lineIcon(n)} y={r + 13 / cam.k} k={cam.k} />}
                </g>
              );
            })}
          </g>
        </svg>
        <div className="graph-legend muted">
          {nodes.length} {tl(nodes.length > 1 ? "pages" : "page")} · {graph.edges.length} {tl(graph.edges.length > 1 ? "liens" : "lien")}
        </div>
      </div>
    </div>
  );
}
