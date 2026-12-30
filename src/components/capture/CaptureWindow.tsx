// Petite fenêtre de capture, ouverte par le raccourci global au-dessus de n'importe quelle application.
// Elle n'écrit rien elle-même : la fenêtre principale enregistre, cachée ou non, puis répond.
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { Icon } from "../common/Icon";
import { CaptureForm } from "./CaptureForm";
import { applyLook } from "./look";
import type { CaptureMode } from "./modes";

/** Sans réponse au bout de ce délai, on le dit : le texte reste dans le champ. */
const TIMEOUT = 6000;
/** Le temps de lire « Tâche ajoutée ». */
const SHOWN = 900;

const hide = () => void invoke("capture_hide").catch(() => {});

export function CaptureWindow() {
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const reply = useRef<((r: { ok: boolean; message: string }) => void) | null>(null);
  useEffect(() => {
    const done = listen<{ ok: boolean; message: string }>("capture-done", (e) => reply.current?.(e.payload));
    const shown = listen<string>("capture-show", (e) => {
      setNote(null);
      applyLook(e.payload);
    });
    // Cliquer ailleurs la referme. Ce qui était tapé est encore là la fois suivante.
    window.addEventListener("blur", hide);
    return () => {
      void done.then((f) => f());
      void shown.then((f) => f());
      window.removeEventListener("blur", hide);
    };
  }, []);

  const submit = async (mode: CaptureMode, text: string) => {
    setNote(null);
    const answer = new Promise<{ ok: boolean; message: string }>((resolve) => {
      reply.current = resolve;
      setTimeout(() => resolve({ ok: false, message: t("Carnet ne répond pas : ouvre sa fenêtre et réessaie.") }), TIMEOUT);
    });
    await emit("capture-submit", { mode, text });
    const { ok, message } = await answer;
    setNote({ ok, text: message });
    if (ok) setTimeout(hide, SHOWN);
    return ok;
  };

  return (
    <div className="capture-window" data-tauri-drag-region>
      <CaptureForm autoFocus onSubmit={submit} onEscape={hide} />
      <p className={`capture-note${note && !note.ok ? " error" : ""}`} role="status">
        {note ? (
          <>
            <Icon name={note.ok ? "check" : "alert"} size={13} /> {note.text}
          </>
        ) : (
          t("Entrée pour ajouter · Tab pour changer de type · Échap pour fermer")
        )}
      </p>
    </div>
  );
}
