import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { useCode } from "../../stores/code";
import { plural, t } from "../../i18n";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon } from "../common/Icon";
import { acceptsCode, CodeTree, dropInCode, fileIcon } from "./CodeTree";
import { nameOf, parentOf, searchCode, treeRows, type CodeDoc } from "./model";
import { addItems, importLinked, replaceEverywhere, saveToDisk } from "./ops";

export type ExplorerMode = "files" | "search";

/** Colonne de gauche : l'arborescence du dossier, ou la recherche dans tous ses fichiers. */
export function Explorer({ pageId, doc, mode, onMode, focus, linked, onReload }: { pageId: string; doc: CodeDoc; mode: ExplorerMode; onMode: (m: ExplorerMode) => void; focus: number; linked: boolean; onReload: () => void }) {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [over, setOver] = useState(false);
  const active = useCode((s) => s.active[pageId]);
  const { edit, collapse } = useCode.getState();
  // Un nouveau fichier va à côté de celui qui est ouvert.
  const here = active ? parentOf(active) : "";
  const tree = useCode((s) => s.trees[pageId]);
  const folders = tree ? treeRows(tree, new Set()).filter((r) => r.folder).map((r) => r.path) : [];
  return (
    <nav className="code-files" aria-label={t("Explorateur")}>
      <header className="code-side-head">
        <span>{mode === "files" ? t("Explorateur") : t("Rechercher")}</span>
        {mode === "files" && (
          <>
            <button className="icon-btn small" title={t("Nouveau fichier")} aria-label={t("Nouveau fichier")} onClick={() => edit({ pageId, site: "explorer", kind: "file", path: here })}>
              <Icon name="filePlus" size={15} />
            </button>
            <button className="icon-btn small" title={t("Nouveau dossier")} aria-label={t("Nouveau dossier")} onClick={() => edit({ pageId, site: "explorer", kind: "folder", path: here })}>
              <Icon name="folderPlus" size={15} />
            </button>
          </>
        )}
        <button className={`icon-btn small${mode === "search" ? " on" : ""}`} title={t("Rechercher dans les fichiers (Ctrl Maj F)")} aria-label={t("Rechercher dans les fichiers")} aria-pressed={mode === "search"} onClick={() => onMode(mode === "search" ? "files" : "search")}>
          <Icon name="search" size={14} />
        </button>
        <button
          className="icon-btn small"
          title={t("Plus d'actions")}
          aria-label={t("Plus d'actions")}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({
              x: r.left,
              y: r.bottom + 4,
              items: [
                ...addItems(pageId, "", "explorer").slice(2),
                ...(folders.length ? [{ icon: "collapse" as const, label: t("Tout replier"), onClick: () => collapse(pageId, folders) }] : []),
                ...(linked
                  ? [
                      { icon: "external" as const, label: t("Montrer le dossier sur l'ordinateur"), onClick: () => void api.codeLinkShow(pageId).catch(useApp.getState().fail) },
                      { icon: "archive" as const, label: t("Copier dans le coffre, sans plus le suivre"), onClick: () => void importLinked(pageId).then((ok) => ok && onReload()) },
                    ]
                  : [{ icon: "upload" as const, label: t("Enregistrer le dossier sur l'ordinateur…"), onClick: () => void saveToDisk(pageId) }]),
              ],
            });
          }}
        >
          <Icon name="more" size={15} />
        </button>
      </header>
      {mode === "files" ? (
        <div
          className={`code-tree${over ? " drop" : ""}`}
          role="tree"
          aria-label={t("Fichiers")}
          onDragOver={(e) => {
            if (!acceptsCode(e)) return;
            e.preventDefault();
            setOver(e.target === e.currentTarget);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            setOver(false);
            if (acceptsCode(e)) dropInCode(e, pageId, "");
          }}
          onContextMenu={(e) => {
            if (e.target !== e.currentTarget) return;
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY, items: addItems(pageId, "", "explorer") });
          }}
        >
          <CodeTree pageId={pageId} site="explorer" />
        </div>
      ) : (
        <CodeSearch pageId={pageId} doc={doc} focus={focus} />
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </nav>
  );
}

const SHOWN = 300;

/** `focus` change quand le champ doit reprendre le clavier. */
function CodeSearch({ pageId, doc, focus }: { pageId: string; doc: CodeDoc; focus: number }) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const found = useMemo(() => searchCode(doc, query, { matchCase }), [doc, query, matchCase]);
  const open = useCode((s) => s.open);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), [focus]);
  let left = SHOWN;
  return (
    <div className="code-search">
      <div className="code-search-line">
        <input ref={field} className="input" autoFocus placeholder={t("Rechercher")} aria-label={t("Rechercher dans les fichiers")} value={query} spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
        <button className={`icon-btn small${matchCase ? " on" : ""}`} title={t("Respecter les majuscules")} aria-label={t("Respecter les majuscules")} aria-pressed={matchCase} onClick={() => setMatchCase(!matchCase)}>
          Aa
        </button>
      </div>
      <div className="code-search-line">
        <input className="input" placeholder={t("Remplacer par")} aria-label={t("Remplacer par")} value={replacement} spellCheck={false} onChange={(e) => setReplacement(e.target.value)} />
        <button className="btn small" disabled={!found.total || found.more} title={t("Remplacer dans tous les fichiers")} onClick={() => void replaceEverywhere(pageId, query, replacement, { matchCase })}>
          {t("Tout")}
        </button>
      </div>
      <p className="muted small" role="status">
        {!query ? t("Cherche dans tous les fichiers du dossier.") : !found.total ? t("Aucun résultat.") : found.more ? t("Plus de {0} résultats : précise la recherche.", found.total) : `${plural(found.total, "{0} résultat", "{0} résultats")} · ${plural(found.files.length, "{0} fichier", "{0} fichiers")}`}
      </p>
      <div className="code-results">
        {found.files.map((f) => {
          const shown = f.matches.slice(0, Math.max(0, left));
          left -= shown.length;
          if (!shown.length) return null;
          return (
            <section key={f.path}>
              <h4 title={f.path}>
                <Icon name={fileIcon(f.path)} size={13} /> {nameOf(f.path)} <span className="muted">{parentOf(f.path)}</span> <span className="count">{f.matches.length}</span>
              </h4>
              {shown.map((m) => {
                // Le passage trouvé reste visible, même loin dans une longue ligne.
                const start = Math.max(0, m.from - 24);
                return (
                  <button key={`${m.line}:${m.from}`} className="code-result" onClick={() => open(pageId, f.path, { line: m.line, from: m.from, to: m.to })}>
                    <span className="muted">{m.line}</span>
                    <span>
                      {start > 0 && "…"}
                      {m.text.slice(start, m.from).trimStart()}
                      <mark>{m.text.slice(m.from, m.to)}</mark>
                      {m.text.slice(m.to, m.to + 80)}
                    </span>
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
