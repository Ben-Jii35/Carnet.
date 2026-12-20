import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { Icon } from "../common/Icon";
import { COLORS, COLOR_LABEL, selectionRects, sortAnnotations, type HighlightColor, type PdfAnnotation } from "./annotations";
import { openPdf, pdfText, pdfjs } from "./pdfjs";
import { t as tl } from "../../i18n";

export interface PdfViewerProps {
  fileId: string;
  name: string;
  annotations: PdfAnnotation[];
  /** Texte déjà extrait (recherche) ; vide tant que rien n'a été lu. */
  text: string;
  readOnly?: boolean;
  onAnnotations: (list: PdfAnnotation[]) => void;
  onText: (text: string, ocr: boolean) => void;
  onOpenExternal: () => void;
  onCopyAnnotations: () => void;
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/** Afficheur de PDF : pages rendues à la demande, texte sélectionnable, surlignages et notes. */
export function PdfViewer(p: PdfViewerProps) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ratio, setRatio] = useState(1.414);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [showList, setShowList] = useState(false);
  const [current, setCurrent] = useState(1);
  const [pending, setPending] = useState<{ page: number; rects: PdfAnnotation["rects"]; text: string; x: number; y: number } | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [ocr, setOcr] = useState<{ done: number; total: number } | null>(null);
  const [noText, setNoText] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const textRef = useRef(p.text);
  textRef.current = p.text;

  useEffect(() => {
    let alive = true;
    let loaded: PDFDocumentProxy | null = null;
    setDoc(null);
    setError(null);
    openPdf(p.fileId)
      .then(async (d) => {
        loaded = d;
        if (!alive) return void d.loadingTask.destroy();
        const first = await d.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        setRatio(vp.height / vp.width);
        setDoc(d);
        // Texte pour la recherche, extrait une fois puis gardé dans le document.
        if (!textRef.current) {
          const t = await pdfText(d);
          if (!alive) return;
          if (t) p.onText(t, false);
          else setNoText(true);
        }
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
      void loaded?.loadingTask.destroy();
    };
  }, [p.fileId]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth - 24));
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, showList]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const pageWidth = Math.max(200, width * zoom);
  const sorted = useMemo(() => sortAnnotations(p.annotations), [p.annotations]);
  const byPage = useMemo(() => {
    const m = new Map<number, PdfAnnotation[]>();
    for (const a of p.annotations) m.set(a.page, [...(m.get(a.page) ?? []), a]);
    return m;
  }, [p.annotations]);

  const goTo = (page: number, id?: string) => {
    scroller.current?.querySelector(`[data-page="${page}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (id) setActive(id);
  };

  // Sélection de texte dans une page : propose de la surligner.
  const onMouseUp = () => {
    if (p.readOnly) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return setPending(null);
    const range = sel.getRangeAt(0);
    const pageEl = (range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest<HTMLElement>(".pdf-page");
    const host = shell.current;
    if (!pageEl || !host) return setPending(null);
    const rects = selectionRects(Array.from(range.getClientRects()), pageEl.getBoundingClientRect());
    if (!rects.length) return setPending(null);
    const last = range.getBoundingClientRect();
    const hb = host.getBoundingClientRect();
    setActive(null);
    setPending({ page: Number(pageEl.dataset.page), rects, text: sel.toString().replace(/\s+/g, " ").trim(), x: last.left - hb.left + last.width / 2, y: last.bottom - hb.top + 6 });
  };

  const addHighlight = (color: HighlightColor, withNote = false) => {
    if (!pending) return;
    const a: PdfAnnotation = { id: crypto.randomUUID(), page: pending.page, rects: pending.rects, color, text: pending.text, note: "", createdAt: Date.now() };
    p.onAnnotations([...p.annotations, a]);
    window.getSelection()?.removeAllRanges();
    setPending(null);
    if (withNote) setActive(a.id);
  };

  const update = (id: string, patch: Partial<PdfAnnotation>) => p.onAnnotations(p.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const remove = (id: string) => {
    p.onAnnotations(p.annotations.filter((a) => a.id !== id));
    setActive(null);
  };

  const runOcr = async () => {
    if (!doc || ocr) return;
    const { recognize } = await import("./ocr");
    const parts: string[] = [];
    setOcr({ done: 0, total: doc.numPages });
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const vp = page.getViewport({ scale: 2 });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width;
        canvas.height = vp.height;
        await page.render({ canvas, viewport: vp }).promise;
        const t = await recognize(canvas);
        if (t) parts.push(t);
        setOcr({ done: i, total: doc.numPages });
      }
      const text = parts.join("\n\n");
      p.onText(text, true);
      setNoText(!text);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcr(null);
    }
  };

  const activeAnn = active ? p.annotations.find((a) => a.id === active) : undefined;

  return (
    <div ref={shell} className={`pdf-viewer${expanded ? " expanded" : ""}${showList ? " list-open" : ""}`} onMouseUp={onMouseUp}>
      <div className="pdf-toolbar" data-drag-handle>
        <Icon name="file" size={16} />
        <span className="pdf-name" title={p.name}>
          {p.name || tl("Document PDF")}
        </span>
        {doc && (
          <span className="muted small" aria-live="polite">
            {current} / {doc.numPages}
          </span>
        )}
        <span className="pdf-spacer" />
        <button type="button" className="icon-btn" aria-label={tl("Réduire")} title={tl("Réduire")} disabled={zoom <= ZOOMS[0]} onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])}>
          −
        </button>
        <button type="button" className="pdf-zoom muted small" title={tl("Ajuster à la largeur")} onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)} %
        </button>
        <button type="button" className="icon-btn" aria-label={tl("Agrandir le zoom")} title={tl("Agrandir le zoom")} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])}>
          +
        </button>
        <button type="button" className={`btn small ghost${showList ? " on" : ""}`} aria-pressed={showList} onClick={() => setShowList((v) => !v)}>
          {tl("Annotations")}{p.annotations.length ? ` (${p.annotations.length})` : ""}
        </button>
        <button type="button" className="icon-btn" aria-label={expanded ? tl("Quitter le plein écran") : tl("Plein écran")} title={expanded ? tl("Quitter le plein écran (Échap)") : tl("Plein écran")} onClick={() => setExpanded((v) => !v)}>
          <Icon name={expanded ? "close" : "eye"} size={15} />
        </button>
        <button type="button" className="icon-btn" aria-label={tl("Ouvrir avec une autre application")} title={tl("Ouvrir avec une autre application")} onClick={p.onOpenExternal}>
          <Icon name="download" size={15} />
        </button>
      </div>
      {(noText || ocr) && !p.readOnly && (
        <div className="pdf-notice small">
          {ocr ? (
            <span aria-live="polite">
              {tl("Reconnaissance du texte… page")} {ocr.done} / {ocr.total}
            </span>
          ) : (
            <>
              <span className="muted">{tl("Ce PDF ne contient pas de texte (document scanné ?).")}</span>
              <button type="button" className="btn small" onClick={() => void runOcr()}>
                {tl("Reconnaître le texte")}
              </button>
            </>
          )}
        </div>
      )}
      <div className="pdf-body">
        <div ref={scroller} className="pdf-scroll" onScroll={(e) => setCurrent(visiblePage(e.currentTarget))}>
          {error && <p className="pdf-error">{tl("Impossible d'afficher ce PDF :")} {error}</p>}
          {!doc && !error && <p className="muted small pdf-loading">{tl("Chargement…")}</p>}
          {doc &&
            width > 0 &&
            Array.from({ length: doc.numPages }, (_, i) => (
              <PdfPage
                key={i + 1}
                doc={doc}
                n={i + 1}
                width={pageWidth}
                ratio={ratio}
                root={scroller.current}
                annotations={byPage.get(i + 1) ?? []}
                active={active}
                onPick={(id) => {
                  setPending(null);
                  setActive(id);
                }}
              />
            ))}
        </div>
        {showList && (
          <aside className="pdf-list" aria-label={tl("Annotations")}>
            {sorted.length === 0 ? (
              <p className="muted small">{tl("Sélectionne du texte dans le PDF pour le surligner et y ajouter une note.")}</p>
            ) : (
              <>
                <ul>
                  {sorted.map((a) => (
                    <li key={a.id}>
                      <button type="button" className={`pdf-list-item${a.id === active ? " on" : ""}`} onClick={() => goTo(a.page, a.id)}>
                        <span className={`pdf-dot c-${a.color}`} aria-hidden />
                        <span>
                          <span className="pdf-quote">{a.text || tl("Zone surlignée")}</span>
                          {a.note && <span className="pdf-note-preview">{a.note}</span>}
                          <span className="muted small">p. {a.page}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button type="button" className="btn small" onClick={p.onCopyAnnotations}>
                  {tl("Copier dans la page")}
                </button>
              </>
            )}
          </aside>
        )}
      </div>
      {pending && (
        <div className="pdf-pop" style={{ left: pending.x, top: pending.y }} role="toolbar" aria-label={tl("Surligner")} onMouseUp={(e) => e.stopPropagation()}>
          {COLORS.map((c) => (
            <button key={c} type="button" className={`pdf-dot c-${c}`} aria-label={tl("Surligner en {0}", COLOR_LABEL[c].toLowerCase())} title={COLOR_LABEL[c]} onClick={() => addHighlight(c)} />
          ))}
          <button type="button" className="btn small ghost" onClick={() => addHighlight("yellow", true)}>
            {tl("Note")}
          </button>
        </div>
      )}
      {activeAnn && !p.readOnly && <AnnotationCard key={activeAnn.id} a={activeAnn} onChange={(patch) => update(activeAnn.id, patch)} onDelete={() => remove(activeAnn.id)} onClose={() => setActive(null)} />}
    </div>
  );
}

function visiblePage(el: HTMLElement): number {
  const top = el.scrollTop + el.clientHeight / 3;
  let n = 1;
  for (const c of Array.from(el.querySelectorAll<HTMLElement>(".pdf-page"))) {
    if (c.offsetTop <= top) n = Number(c.dataset.page);
    else break;
  }
  return n;
}

function AnnotationCard({ a, onChange, onDelete, onClose }: { a: PdfAnnotation; onChange: (p: Partial<PdfAnnotation>) => void; onDelete: () => void; onClose: () => void }) {
  const [note, setNote] = useState(a.note);
  const save = () => note !== a.note && onChange({ note });
  return (
    <div className="pdf-card" role="dialog" aria-label={tl("Annotation")} onMouseUp={(e) => e.stopPropagation()}>
      <div className="row">
        {COLORS.map((c) => (
          <button key={c} type="button" className={`pdf-dot c-${c}${a.color === c ? " on" : ""}`} aria-label={COLOR_LABEL[c]} aria-pressed={a.color === c} onClick={() => onChange({ color: c })} />
        ))}
        <span className="pdf-spacer" />
        <span className="muted small">p. {a.page}</span>
        <button type="button" className="icon-btn" aria-label={tl("Fermer")} onClick={() => (save(), onClose())}>
          <Icon name="close" size={14} />
        </button>
      </div>
      {a.text && <blockquote className="pdf-quote">{a.text}</blockquote>}
      <textarea
        className="input"
        rows={3}
        placeholder={tl("Ajouter une note…")}
        value={note}
        autoFocus={!a.note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            save();
            onClose();
          }
        }}
      />
      <div className="row end">
        <button type="button" className="btn small danger-text ghost" onClick={onDelete}>
          {tl("Supprimer")}
        </button>
      </div>
    </div>
  );
}

/** Une page : rendue quand elle approche de l'écran, avec sa couche de texte et ses surlignages. */
function PdfPage(props: { doc: PDFDocumentProxy; n: number; width: number; ratio: number; root: HTMLElement | null; annotations: PdfAnnotation[]; active: string | null; onPick: (id: string) => void }) {
  const { doc, n, width, root } = props;
  const box = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(props.ratio);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root, rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  const render = useCallback(
    async (signal: { cancelled: boolean }) => {
      const page: PDFPageProxy = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      setRatio(base.height / base.width);
      const scale = width / base.width;
      const vp = page.getViewport({ scale });
      const canvas = canvasRef.current;
      const text = textRef.current;
      if (!canvas || !text || signal.cancelled) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      const task = page.render({ canvas, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await task.promise.catch(() => {});
      if (signal.cancelled) return;
      const { TextLayer } = await pdfjs();
      text.replaceChildren();
      text.style.setProperty("--scale-factor", String(scale));
      text.style.setProperty("--total-scale-factor", String(scale));
      await new TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: vp }).render().catch(() => {});
    },
    [doc, n, width],
  );

  useEffect(() => {
    if (!near) return;
    const signal = { cancelled: false };
    void render(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [near, render]);

  const onClick = (e: ReactMouseEvent) => {
    if (!window.getSelection()?.isCollapsed) return;
    const b = box.current!.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width;
    const y = (e.clientY - b.top) / b.height;
    const hit = props.annotations.find((a) => a.rects.some(([rx, ry, rw, rh]) => x >= rx && x <= rx + rw && y >= ry && y <= ry + rh));
    if (hit) props.onPick(hit.id);
  };

  return (
    <div ref={box} className="pdf-page" data-page={n} style={{ width, height: width * ratio }} onClick={onClick}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%" }} aria-label={tl("Page {0}", n)} role="img" />
      <div className="pdf-marks" aria-hidden>
        {props.annotations.flatMap((a) =>
          a.rects.map(([x, y, w, h], i) => (
            <span key={`${a.id}-${i}`} className={`pdf-mark c-${a.color}${a.id === props.active ? " on" : ""}${a.note ? " has-note" : ""}`} style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }} />
          )),
        )}
      </div>
      <div ref={textRef} className="textLayer" />
    </div>
  );
}
