import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { parseQuickTask } from "../agenda/dates";
import { Icon } from "../common/Icon";
import { CAPTURE, CAPTURE_MODES, captureHint, nextMode, type CaptureMode } from "./modes";

/** Une ligne à saisir : tâche, événement en langage naturel, ou note du jour. `onSubmit` rend `true` si c'est enregistré. */
export function CaptureForm({ onSubmit, onEscape, autoFocus }: { onSubmit: (mode: CaptureMode, text: string) => Promise<boolean>; onEscape?: () => void; autoFocus?: boolean }) {
  const [mode, setMode] = useState<CaptureMode>("task");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const parsed = text.trim() && mode !== "note" ? parseQuickTask(text) : null;
  useEffect(() => {
    if (!autoFocus) return;
    const focus = () => ref.current?.focus();
    focus();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [autoFocus]);

  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      if (await onSubmit(mode, text)) setText("");
    } finally {
      setBusy(false);
      ref.current?.focus();
    }
  };

  return (
    <section className="capture" aria-label={t("Capture rapide")}>
      <div className="capture-modes" role="tablist">
        {CAPTURE_MODES.map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            className={mode === m ? "on" : ""}
            onClick={() => {
              setMode(m);
              ref.current?.focus();
            }}
          >
            <Icon name={CAPTURE[m].icon} size={14} /> {CAPTURE[m].label}
          </button>
        ))}
      </div>
      <div className="quick-task">
        <Icon name="plus" size={16} />
        <input
          ref={ref}
          value={text}
          placeholder={`${CAPTURE[mode].placeholder}…`}
          aria-label={t("Ajouter : {0}", CAPTURE[mode].label.toLowerCase())}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submit();
            if (e.key === "Escape") (onEscape ?? (() => setText("")))();
            if (e.key === "Tab" && !e.shiftKey && !text) {
              e.preventDefault();
              setMode(nextMode);
            }
          }}
        />
        {text.trim() && (
          <span className="quick-preview">
            {captureHint(mode, parsed)}
            <kbd>⏎</kbd>
          </span>
        )}
      </div>
    </section>
  );
}
