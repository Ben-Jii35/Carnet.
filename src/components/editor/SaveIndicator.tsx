import { useEffect, useState } from "react";
import { onSavingChange } from "./autosave";

export function SaveIndicator() {
  const [saving, setSaving] = useState(false);
  useEffect(() => onSavingChange(setSaving), []);
  return <span className={`save-indicator${saving ? " saving" : ""}`}>{saving ? "Enregistrement…" : "Enregistré"}</span>;
}
