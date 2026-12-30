import { useState } from "react";
import { t } from "../../i18n";
import { Icon } from "../common/Icon";
import { fileIcon } from "./CodeTree";
import { nameOf, parentOf, quickFiles } from "./model";

/** Ouvrir un fichier en tapant quelques lettres de son nom (Ctrl P). */
export function QuickOpen({ paths, onOpen, onClose }: { paths: string[]; onOpen: (path: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const found = quickFiles(paths, query).slice(0, 12);
  return (
    <div className="code-quick" role="dialog" aria-label={t("Ouvrir un fichier")}>
      <input
        className="input"
        autoFocus
        spellCheck={false}
        placeholder={t("Nom du fichier à ouvrir")}
        aria-label={t("Nom du fichier à ouvrir")}
        value={query}
        onBlur={onClose}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setAt(Math.min(found.length - 1, at + 1));
          else if (e.key === "ArrowUp") setAt(Math.max(0, at - 1));
          else if (e.key === "Escape") onClose();
          else if (e.key === "Enter") found[at] ? onOpen(found[at]) : onClose();
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
      {found.map((p, i) => (
        // `mousedown` : avant que le champ perde le focus et ferme la liste.
        <div key={p} className={`code-quick-row${i === at ? " on" : ""}`} onMouseDown={() => onOpen(p)} onMouseEnter={() => setAt(i)}>
          <Icon name={fileIcon(p)} size={14} />
          <span>{nameOf(p)}</span>
          <span className="muted">{parentOf(p)}</span>
        </div>
      ))}
      {found.length === 0 && <p className="muted small pad">{t("Aucun fichier de ce nom.")}</p>}
    </div>
  );
}
