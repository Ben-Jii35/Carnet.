import { useEffect, useState } from "react";
import { onSavingChange, saveState, type SaveState } from "./autosave";
import { t } from "../../i18n";

export function useSaveState(): SaveState {
  const [state, setState] = useState(saveState);
  useEffect(() => {
    setState(saveState());
    return onSavingChange(setState);
  }, []);
  return state;
}

export function SaveIndicator() {
  const state = useSaveState();
  return (
    <span className={`save-indicator ${state}`}>
      {state === "failed" ? t("Non enregistré") : state === "saving" ? t("Enregistrement…") : t("Enregistré")}
    </span>
  );
}
