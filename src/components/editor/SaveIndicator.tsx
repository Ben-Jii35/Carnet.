import { useEffect, useState } from "react";
import { onSavingChange } from "./autosave";
import { t } from "../../i18n";

export function SaveIndicator() {
  const [saving, setSaving] = useState(false);
  useEffect(() => onSavingChange(setSaving), []);
  return <span className={`save-indicator${saving ? " saving" : ""}`}>{saving ? t("Enregistrement…") : t("Enregistré")}</span>;
}
