// Changer la date ou la durée d'un événement, y compris une seule date d'une série.
import { api } from "../../api";
import type { AgendaEvent, EventInput, Occurrence } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { t } from "../../i18n";
import { parseLocal, toDateStr, toDateTimeStr } from "./dates";

/** Modifie une seule date d'une série, et propose d'annuler. */
export async function detachWithUndo(series: AgendaEvent, occurrence: string, input: EventInput): Promise<void> {
  const categories = (await api.categoriesAssignments("event"))[series.id] ?? [];
  const single = await api.eventDetach(series.id, occurrence, input);
  const undo = async () => {
    await api.eventDelete(single.id);
    await api.eventRestore(series, categories);
    useAgenda.getState().bumpEvents();
  };
  const { toast, fail } = useApp.getState();
  toast(t("Modifié pour cette date seulement"), "info", { label: t("Annuler"), run: () => void undo().catch(fail) });
}

/** Donne un nouveau début et une nouvelle fin à l'événement tel qu'affiché dans le calendrier. */
export async function reschedule(o: Occurrence, start: Date, end: Date): Promise<void> {
  if (parseLocal(o.start).getTime() === start.getTime() && parseLocal(o.end).getTime() === end.getTime()) return;
  const ev = await api.eventGet(o.eventId);
  const fmt = (d: Date) => (o.allDay ? toDateStr(d) : toDateTimeStr(d));
  const input: EventInput = {
    calendarId: ev.calendarId,
    title: ev.title,
    description: ev.description,
    location: ev.location,
    allDay: ev.allDay,
    rrule: ev.rrule,
    pageId: ev.pageId,
    reminder: ev.reminder,
    start: fmt(start),
    end: fmt(end),
  };
  if (o.recurring) await detachWithUndo(ev, o.start, input);
  else await api.eventUpdate(ev.id, input);
  useAgenda.getState().bumpEvents();
}
