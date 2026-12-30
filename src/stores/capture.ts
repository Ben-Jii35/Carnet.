// Capture rapide : une ligne de texte devient une tâche, un événement ou une ligne de la note du jour.
// Sert à l'accueil et à la petite fenêtre de capture, qui envoie son texte ici : une seule fenêtre écrit.
import { api } from "../api";
import { addDays, dueLabel, parseLocal, parseQuickTask, toDateStr, toDateTimeStr } from "../components/agenda/dates";
import type { CaptureMode } from "../components/capture/modes";
import { t } from "../i18n";
import { useAgenda } from "./agenda";
import { useApp } from "./app";
import { appendToJournal } from "./journal";

/** Enregistre et renvoie le message à montrer, ou `null` si rien n'a été ajouté (l'erreur est déjà affichée). */
export async function capture(mode: CaptureMode, text: string): Promise<string | null> {
  if (!text.trim()) return null;
  if (mode === "note") return (await appendToJournal(text.trim())) ? t("Ajouté à la note du jour") : null;
  const parsed = parseQuickTask(text);
  if (!parsed.title) return null;
  if (mode === "task") {
    const done = await useAgenda.getState().createTask({ title: parsed.title, notes: "", done: false, priority: parsed.priority, due: parsed.due, pageId: null, rrule: parsed.rrule ?? null });
    return done ? t("Tâche ajoutée{0}", parsed.due ? ` · ${dueLabel(parsed.due)}` : "") : null;
  }
  if (!useAgenda.getState().calendars.length) await useAgenda.getState().loadCalendars();
  const { calendars, bumpEvents } = useAgenda.getState();
  const calendar = calendars.find((c) => !c.readOnly && c.visible) ?? calendars.find((c) => !c.readOnly);
  if (!calendar) throw new Error(t("Aucun calendrier modifiable. Crée-en un dans le calendrier."));
  const due = parsed.due ?? toDateStr(new Date());
  const allDay = !due.includes("T");
  const start = parseLocal(due);
  const end = allDay ? toDateStr(addDays(start, 1)) : toDateTimeStr(new Date(start.getTime() + 3600_000));
  await api.eventCreate({ calendarId: calendar.id, title: parsed.title, description: "", location: "", start: due, end, allDay, rrule: parsed.rrule ?? null, pageId: null, reminder: null });
  bumpEvents();
  return t("Événement ajouté · {0}", dueLabel(due));
}

/** Demandes de la petite fenêtre. Renvoie la fonction d'arrêt. */
export function startCapture(): () => void {
  if (!("__TAURI_INTERNALS__" in window)) return () => {};
  const listening = import("@tauri-apps/api/event").then(({ listen, emit }) =>
    listen<{ mode: CaptureMode; text: string }>("capture-submit", async ({ payload }) => {
      try {
        if (!useApp.getState().vault) throw new Error(t("Ouvre d'abord un coffre dans Carnet."));
        const message = await capture(payload.mode, payload.text);
        await emit("capture-done", { ok: message !== null, message: message ?? t("Rien n'a été ajouté.") });
      } catch (e) {
        await emit("capture-done", { ok: false, message: e instanceof Error ? e.message : String(e) });
      }
    }),
  );
  return () => void listening.then((f) => f());
}
