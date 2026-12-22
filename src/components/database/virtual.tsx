// Grandes bases : seules les lignes proches de l'écran sont affichées.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";

/** Lignes par bloc. En dessous de `LARGE`, tout est affiché d'un coup. */
const CHUNK = 40;
export const LARGE = 120;
const MARGIN = "600px 0px";
/** Hauteur supposée d'une ligne jamais affichée. */
const ROW_PX = 35;

/** Zone qui défile autour de l'élément (la marge d'un observateur ne vaut que pour elle). */
function scrollerOf(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.classList.contains("db-table-wrap") || p.classList.contains("board")) continue;
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/** Avant une impression, tout est affiché : le PDF contient la base entière. */
function useBeforePrint(show: () => void) {
  const latest = useRef(show);
  latest.current = show;
  useEffect(() => {
    const on = () => flushSync(() => latest.current());
    window.addEventListener("beforeprint", on);
    return () => window.removeEventListener("beforeprint", on);
  }, []);
}

function Chunk({ count, columns, first, children }: { count: number; columns: number; first: boolean; children: () => ReactNode }) {
  const body = useRef<HTMLTableSectionElement>(null);
  const [near, setNear] = useState(first);
  const height = useRef<number | null>(null);
  useBeforePrint(() => setNear(true));
  useLayoutEffect(() => {
    if (near && body.current) height.current = body.current.getBoundingClientRect().height;
  });
  useEffect(() => {
    const el = body.current!;
    const io = new IntersectionObserver(
      ([e]) => {
        // Une cellule en cours de saisie reste affichée, même loin de l'écran.
        if (e.isIntersecting || !el.contains(document.activeElement)) setNear(e.isIntersecting);
      },
      { root: scrollerOf(el), rootMargin: MARGIN },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <tbody ref={body}>
      {near ? (
        children()
      ) : (
        <tr className="rows-away" aria-hidden="true">
          <td colSpan={columns} style={{ height: height.current ?? count * ROW_PX }} />
        </tr>
      )}
    </tbody>
  );
}

/** Lignes d'un tableau, par blocs qui n'existent dans la page que près de l'écran. */
export function VirtualRows<T>({ rows, large, columns, render }: { rows: T[]; large: boolean; columns: number; render: (r: T) => ReactNode }) {
  if (!large) return <tbody>{rows.map(render)}</tbody>;
  const chunks: ReactNode[] = [];
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    chunks.push(
      <Chunk key={i} count={part.length} columns={columns} first={i === 0}>
        {() => part.map(render)}
      </Chunk>,
    );
  }
  return <>{chunks}</>;
}

/**
 * Pour les cartes et les listes : `shown` éléments affichés, davantage quand le repère `end`
 * (à poser après le dernier) approche de l'écran.
 */
export function useGrowing(count: number): { shown: number; end: RefObject<HTMLSpanElement | null> } {
  const [limit, setLimit] = useState(LARGE);
  const end = useRef<HTMLSpanElement>(null);
  const shown = Math.min(limit, count);
  const more = shown < count;
  useBeforePrint(() => setLimit(count));
  useEffect(() => {
    const el = end.current;
    if (!el || !more) return;
    // Observé de nouveau après chaque ajout : si le repère est encore proche, on continue.
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setLimit((l) => l + LARGE), { root: scrollerOf(el), rootMargin: MARGIN });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, more]);
  return { shown, end };
}

/** Pour chaque colonne, la ligne au texte le plus long : elles fixent la largeur des colonnes. */
export function useWidest<T>(rows: T[], texts: ((r: T) => string)[], deps: unknown[]): T[] {
  return useMemo(() => {
    if (rows.length <= LARGE) return [];
    const widest = new Set<T>();
    for (const text of texts) {
      let best = rows[0];
      let max = -1;
      for (const r of rows) {
        const n = text(r).length;
        if (n > max) [best, max] = [r, n];
      }
      widest.add(best);
    }
    return [...widest];
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
