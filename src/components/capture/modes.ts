import type { IconName } from "../common/Icon";
import { t } from "../../i18n";
import { dueLabel, type parseQuickTask } from "../agenda/dates";
import { repeatLabel } from "../agenda/repeat";

export type CaptureMode = "task" | "event" | "note";

export const CAPTURE: Record<CaptureMode, { label: string; icon: IconName; placeholder: string }> = {
  task: { label: t("Tâche"), icon: "tasks", placeholder: t("Appeler Léa demain 14h !!") },
  event: { label: t("Événement"), icon: "calendar", placeholder: t("Dîner chez Marie samedi 20h") },
  note: { label: t("Note"), icon: "pen", placeholder: t("Une idée à garder dans la note du jour") },
};
export const CAPTURE_MODES = Object.keys(CAPTURE) as CaptureMode[];
export const nextMode = (m: CaptureMode): CaptureMode => CAPTURE_MODES[(CAPTURE_MODES.indexOf(m) + 1) % CAPTURE_MODES.length];

const PRIORITY = ["", t("basse"), t("moyenne"), t("haute")];

/** Ce que Carnet a compris, montré pendant la frappe : « demain 14:00 · priorité haute ». */
export function captureHint(mode: CaptureMode, parsed: ReturnType<typeof parseQuickTask> | null): string {
  if (mode === "note") return t("note du jour");
  const when = parsed?.due ? dueLabel(parsed.due) : mode === "event" ? t("aujourd'hui, journée") : t("sans date");
  return when + (parsed && parsed.priority > 0 && mode === "task" ? t(" · priorité {0}", PRIORITY[parsed.priority]) : "") + (parsed?.rrule ? ` · ${repeatLabel(parsed.rrule).toLowerCase()}` : "");
}
