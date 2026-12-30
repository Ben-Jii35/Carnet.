import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { Icon } from "../common/Icon";

export type EntryKind = "error" | "blocked" | "logged" | "warn" | "log" | "result" | "input";
export interface ConsoleEntry {
  id: number;
  kind: EntryKind;
  text: string;
  /** Fichier du dossier et ligne, si on les connaît. */
  file: string;
  line: number;
  /** Fois de suite. */
  count: number;
}
export const isProblem = (e: ConsoleEntry) => e.kind === "error" || e.kind === "blocked" || e.kind === "logged";

/** Console de l'aperçu : erreurs, `console.log`, et une ligne pour essayer du JavaScript dans la page. */
export function Console({ entries, onRun, onClear, onClose, onGo }: { entries: ConsoleEntry[]; onRun: ((code: string) => void) | null; onClear: () => void; onClose: () => void; onGo: (e: ConsoleEntry) => void }) {
  const [code, setCode] = useState("");
  const past = useRef<string[]>([]);
  const at = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo(0, list.current.scrollHeight);
  }, [entries]);
  const recall = (step: number) => {
    at.current = Math.max(0, Math.min(past.current.length, at.current + step));
    setCode(past.current[at.current] ?? "");
  };
  return (
    <section className="code-console" aria-label={t("Console")}>
      <header className="code-side-head">
        <span>{t("Console")}</span>
        <button className="icon-btn small" title={t("Vider la console")} aria-label={t("Vider la console")} onClick={onClear}>
          <Icon name="trash" size={14} />
        </button>
        <button className="icon-btn small" title={t("Fermer la console")} aria-label={t("Fermer la console")} onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </header>
      <div className="code-entries" ref={list} role="log" tabIndex={0} aria-label={t("Messages de la console")}>
        {entries.length === 0 && <p className="muted small">{t("Les messages de console.log et les erreurs de la page s'affichent ici.")}</p>}
        {entries.map((e) => (
          <div key={e.id} className={`code-entry ${e.kind}`}>
            <span className="code-entry-mark" aria-hidden="true">
              {isProblem(e) ? <Icon name="alert" size={13} /> : e.kind === "input" ? "›" : e.kind === "result" ? "‹" : ""}
            </span>
            <pre>{e.kind === "blocked" ? t("Bloqué, l'aperçu n'a pas accès à internet : {0}", e.text) : e.text}</pre>
            {e.count > 1 && <span className="count">×{e.count}</span>}
            {e.file && (
              <button className="link-btn mono" onClick={() => onGo(e)}>
                {e.line ? `${e.file}:${e.line}` : e.file}
              </button>
            )}
          </div>
        ))}
      </div>
      <form
        className="code-run"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!code.trim() || !onRun) return;
          past.current = [...past.current.filter((c) => c !== code), code];
          at.current = past.current.length;
          onRun(code);
          setCode("");
        }}
      >
        <span aria-hidden="true">›</span>
        <input
          value={code}
          disabled={!onRun}
          spellCheck={false}
          aria-label={t("Exécuter du JavaScript dans la page")}
          placeholder={t("Exécuter du JavaScript dans la page")}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            recall(e.key === "ArrowUp" ? -1 : 1);
          }}
        />
      </form>
    </section>
  );
}
