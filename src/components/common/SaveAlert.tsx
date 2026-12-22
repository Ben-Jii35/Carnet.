import { useState } from "react";
import { create } from "zustand";
import { errorMessage } from "../../api";
import { useApp } from "../../stores/app";
import { dropUnsaved, flushAll, saveFailure } from "../editor/autosave";
import { useSaveState } from "../editor/SaveIndicator";
import { t } from "../../i18n";
import { Confirm } from "./Modal";

/** `then` : ce qui était demandé (quitter, fermer) et attend la réponse. */
const useAsk = create<{ then: (() => void) | null }>(() => ({ then: null }));

/** Des modifications ne sont pas écrites : demande avant de les perdre. */
export const askToAbandon = (then: () => void) => useAsk.setState({ then });

/** Alerte qui reste affichée tant que des modifications n'ont pas pu être écrites. */
export function SaveAlert() {
  const failing = useSaveState() === "failed";
  const then = useAsk((s) => s.then);
  const [busy, setBusy] = useState(false);
  if (!failing) return null;

  const retry = async () => {
    setBusy(true);
    try {
      await flushAll();
      useApp.getState().toast(t("Tout est enregistré"));
    } catch {
      /* l'alerte reste, avec la raison */
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="toast backup-alert" role="alert">
        <div className="backup-alert-text">
          <strong>{t("Tes dernières modifications ne sont pas enregistrées")}</strong>
          <span>{errorMessage(saveFailure())}</span>
          <span>{t("Carnet réessaie tout seul. Garde-le ouvert en attendant.")}</span>
        </div>
        <button type="button" className="toast-action" disabled={busy} onClick={() => void retry()}>
          {t("Réessayer")}
        </button>
        <button type="button" className="toast-action" onClick={() => askToAbandon(() => {})}>
          {t("Abandonner…")}
        </button>
      </div>
      {then && (
        <Confirm
          title={t("Abandonner les modifications ?")}
          message={<p>{t("Tes dernières modifications n'ont pas pu être enregistrées. Si tu continues, elles seront perdues.")}</p>}
          confirmLabel={t("Abandonner")}
          danger
          onCancel={() => useAsk.setState({ then: null })}
          onConfirm={() => {
            useAsk.setState({ then: null });
            dropUnsaved();
            then();
          }}
        />
      )}
    </>
  );
}
