import { useState } from "react";
import { create } from "zustand";
import { Modal } from "./Modal";
import { t } from "../../i18n";

/** Boîte de saisie maison (pas de window.prompt, bloquant dans la WebView). */
interface PromptReq {
  title: string;
  label?: string;
  initial?: string;
  placeholder?: string;
  multiline?: boolean;
  confirmLabel?: string;
  resolve: (v: string | null) => void;
}

const usePromptStore = create<{ req: PromptReq | null }>(() => ({ req: null }));

export function askText(opts: Omit<PromptReq, "resolve">): Promise<string | null> {
  return new Promise((resolve) => usePromptStore.setState({ req: { ...opts, resolve } }));
}

export function PromptHost() {
  const req = usePromptStore((s) => s.req);
  if (!req) return null;
  return <PromptDialog key={req.title + (req.initial ?? "")} req={req} />;
}

function PromptDialog({ req }: { req: PromptReq }) {
  const [value, setValue] = useState(req.initial ?? "");
  const close = (v: string | null) => {
    usePromptStore.setState({ req: null });
    req.resolve(v);
  };
  return (
    <Modal title={req.title} onClose={() => close(null)}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          close(value);
        }}
      >
        <label className="field">
          {req.label && <span>{req.label}</span>}
          {req.multiline ? (
            <textarea
              className="textarea mono"
              rows={4}
              autoFocus
              value={value}
              placeholder={req.placeholder}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) close(value);
              }}
            />
          ) : (
            <input autoFocus value={value} placeholder={req.placeholder} onChange={(e) => setValue(e.target.value)} />
          )}
        </label>
        <div className="row end">
          <button type="button" className="btn ghost" onClick={() => close(null)}>
            {t("Annuler")}
          </button>
          <button type="submit" className="btn primary">
            {req.confirmLabel ?? t("Valider")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
