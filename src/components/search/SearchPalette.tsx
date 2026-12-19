import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { SearchHit } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";

/** Affiche l'extrait FTS5 en surlignant les termes trouvés (`[[…]]`). */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/(\[\[.*?\]\])/g);
  return (
    <span className="hit-snippet">
      {parts.map((p, i) => (p.startsWith("[[") ? <mark key={i}>{p.slice(2, -2)}</mark> : <span key={i}>{p}</span>))}
    </span>
  );
}

export function SearchPalette() {
  const { setSearchOpen, openPage, fail } = useApp();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [sel, setSel] = useState(0);
  const reqId = useRef(0);

  useEffect(() => {
    const id = ++reqId.current;
    const t = setTimeout(() => {
      api
        .search(q)
        .then((h) => {
          if (id === reqId.current) {
            setHits(h);
            setSel(0);
          }
        })
        .catch(fail);
    }, 120);
    return () => clearTimeout(t);
  }, [q, fail]);

  const go = (h?: SearchHit) => h && openPage(h.pageId);

  return (
    <div className="modal-backdrop top" onMouseDown={() => setSearchOpen(false)}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="palette-input"
          placeholder="Rechercher dans le coffre…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSearchOpen(false);
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, hits.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            }
            if (e.key === "Enter") go(hits[sel]);
          }}
        />
        <div className="palette-results">
          {q.trim() && hits.length === 0 && <p className="muted pad">Aucun résultat.</p>}
          {hits.map((h, i) => (
            <button
              key={h.pageId}
              className={`hit${i === sel ? " selected" : ""}`}
              onMouseEnter={() => setSel(i)}
              onClick={() => go(h)}
            >
              <span className="hit-title">
                {h.icon ? `${h.icon} ` : ""}{displayTitle(h)}
              </span>
              {h.snippet && <Snippet text={h.snippet} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
