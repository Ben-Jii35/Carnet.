import { useEffect, useState, useRef } from "react";
import { api } from "../../api";
import type { AgendaEvent, EventInput } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Modal } from "../common/Modal";
import { useCategories } from "../../stores/categories";
import { usePrefs } from "../../stores/prefs";
import { NO_REMINDER, reminderChoices } from "./eventReminder";
import { matchUntil } from "./repeat";
import { RepeatField } from "./RepeatField";
import { CategoryPicker } from "../categories/CategoryPicker";
import { addDays, parseLocal, toDateStr } from "./dates";
import { detachWithUndo } from "./reschedule";
import { t } from "../../i18n";

export type EventTarget =
  | { mode: "new"; start: string; end: string; allDay: boolean }
  | { mode: "edit"; eventId: string; occurrence: string };

interface Form {
  calendarId: string;
  title: string;
  location: string;
  description: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  rrule: string | null;
  pageId: string | null;
  reminder: number | null;
}

function toForm(e: Pick<EventInput, "start" | "end" | "allDay">): Pick<Form, "allDay" | "startDate" | "startTime" | "endDate" | "endTime"> {
  const end = e.end ?? e.start;
  // Journée entière : la fin stockée est exclusive, on affiche le dernier jour inclus.
  const endDate = e.allDay ? toDateStr(addDays(parseLocal(end), -1)) : end.slice(0, 10);
  return {
    allDay: e.allDay,
    startDate: e.start.slice(0, 10),
    startTime: e.allDay ? "09:00" : e.start.slice(11, 16),
    endDate: endDate < e.start.slice(0, 10) ? e.start.slice(0, 10) : endDate,
    endTime: e.allDay ? "10:00" : end.slice(11, 16),
  };
}

function fromForm(f: Form): EventInput {
  const start = f.allDay ? f.startDate : `${f.startDate}T${f.startTime}:00`;
  const end = f.allDay ? toDateStr(addDays(parseLocal(f.endDate || f.startDate), 1)) : `${f.endDate || f.startDate}T${f.endTime}:00`;
  return {
    calendarId: f.calendarId,
    title: f.title.trim(),
    location: f.location,
    description: f.description,
    allDay: f.allDay,
    start,
    end,
    rrule: matchUntil(f.rrule, !f.allDay),
    pageId: f.pageId,
    reminder: f.reminder,
  };
}

/** Même événement, décalé de N jours. */
const shifted = (f: Form, days: number): Form => ({
  ...f,
  startDate: toDateStr(addDays(parseLocal(f.startDate), days)),
  endDate: toDateStr(addDays(parseLocal(f.endDate), days)),
});

/** `categoryId` : catégorie donnée d'office à un nouvel événement. */
export function EventDialog({ target, categoryId, onClose }: { target: EventTarget; categoryId?: string; onClose: () => void }) {
  const { calendars, bumpEvents } = useAgenda();
  const { pages, fail, toast, openPage, upsertPage } = useApp();
  const [event, setEvent] = useState<AgendaEvent | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  // Événement répété : on modifie la date ouverte, ou toute la série.
  /** Formulaire tel qu'il s'est ouvert : tout changement empêche un clic à côté de le fermer. */
  const opened = useRef<Form | null>(null);
  const [blocked, setBlocked] = useState(false);
  const general = usePrefs((s) => s.reminders);
  const [scope, setScope] = useState<"one" | "all">("all");
  // Catégories d'un événement pas encore enregistré.
  const [newCats, setNewCats] = useState<string[]>(categoryId ? [categoryId] : []);
  const writable = calendars.filter((c) => !c.readOnly);

  const formOf = (e: AgendaEvent): Form => ({ calendarId: e.calendarId, title: e.title, location: e.location, description: e.description, rrule: e.rrule, pageId: e.pageId, reminder: e.reminder, ...toForm(e) });
  /** Jours entre le début de la série et la date ouverte. */
  const offset = (e: AgendaEvent) =>
    target.mode === "edit" ? Math.round((parseLocal(target.occurrence.slice(0, 10)).getTime() - parseLocal(e.start.slice(0, 10)).getTime()) / 86_400_000) : 0;

  useEffect(() => {
    if (target.mode === "new") {
      const f: Form = {
        calendarId: writable.find((c) => c.visible)?.id ?? writable[0]?.id ?? "",
        title: "",
        location: "",
        description: "",
        rrule: null,
        pageId: null,
        reminder: null,
        ...toForm(target),
      };
      setForm(f);
      opened.current = f;
    } else {
      api
        .eventGet(target.eventId)
        .then((e) => {
          setEvent(e);
          const f = formOf(e);
          const shown = e.rrule ? shifted(f, offset(e)) : f;
          setForm(shown);
          opened.current = shown;
          setScope(e.rrule ? "one" : "all");
        })
        .catch((e) => {
          fail(e);
          onClose();
        });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!form) return null;
  const cal = calendars.find((c) => c.id === form.calendarId);
  const readOnly = !!cal?.readOnly;
  const recurring = !!event?.rrule;
  const onlyThis = recurring && scope === "one";
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const page = form.pageId ? pages.find((p) => p.id === form.pageId && p.trashedAt === null) : undefined;

  // La série et la date seule ne montrent pas les mêmes jours : seul le reste compte alors.
  const typed = (f: Form) => JSON.stringify(recurring ? { ...f, startDate: "", endDate: "" } : f);
  const dirty = !readOnly && !!opened.current && typed(form) !== typed(opened.current);

  const changeScope = (next: "one" | "all") => {
    if (!event || next === scope) return;
    setScope(next);
    setForm(shifted(form, next === "one" ? offset(event) : -offset(event)));
  };

  const save = async () => {
    if (!form.title.trim()) return;
    try {
      const input = fromForm(form);
      if (event && onlyThis && target.mode === "edit") {
        // Rien de changé : la date reste dans la série.
        if (JSON.stringify(input) !== JSON.stringify(fromForm(shifted(formOf(event), offset(event))))) await detachWithUndo(event, target.occurrence, input);
      } else if (event) await api.eventUpdate(event.id, input);
      else {
        const created = await api.eventCreate(input);
        if (newCats.length) await useCategories.getState().setItem("event", created.id, newCats);
      }
      bumpEvents();
      onClose();
    } catch (e) {
      fail(e);
    }
  };

  const remove = async () => {
    if (!event) return;
    try {
      const categories = (await api.categoriesAssignments("event"))[event.id] ?? [];
      if (onlyThis && target.mode === "edit") await api.eventSkipOccurrence(event.id, target.occurrence);
      else await api.eventDelete(event.id);
      bumpEvents();
      onClose();
      toast(onlyThis ? t("Occurrence supprimée") : recurring ? t("Série supprimée") : t("Événement supprimé"), "info", {
        label: t("Annuler"),
        run: () => void api.eventRestore(event, categories).then(bumpEvents).catch(fail),
      });
    } catch (e) {
      fail(e);
    }
  };

  const createNote = async () => {
    try {
      const p = await api.pageCreate(null, form.title.trim() || t("Note d'événement"));
      upsertPage(p);
      const next = { ...form, pageId: p.id };
      setForm(next);
      if (event) {
        if (onlyThis && target.mode === "edit") await detachWithUndo(event, target.occurrence, fromForm(next));
        else await api.eventUpdate(event.id, fromForm(next));
        bumpEvents();
      }
      return p.id;
    } catch (e) {
      fail(e);
    }
  };

  return (
    <Modal title={event ? (readOnly ? t("Événement") : t("Modifier l'événement")) : t("Nouvel événement")} onClose={() => (dirty ? setBlocked(true) : onClose())}>
      <form
        className="event-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <input
          className="input big"
          placeholder={t("Titre")}
          value={form.title}
          autoFocus={!readOnly}
          disabled={readOnly}
          onChange={(e) => set({ title: e.target.value })}
        />
        {readOnly && <p className="muted small">{t("Abonnement «")} {cal?.name} {t("» : lecture seule. Les changements viennent de la source.")}</p>}
        {recurring && !readOnly && (
          <div className="segmented" role="group" aria-label={t("Modifier")}>
            <button type="button" className={onlyThis ? "on" : ""} aria-pressed={onlyThis} onClick={() => changeScope("one")}>
              {t("Seulement cette date")}
            </button>
            <button type="button" className={onlyThis ? "" : "on"} aria-pressed={!onlyThis} onClick={() => changeScope("all")}>
              {t("Toute la série")}
            </button>
          </div>
        )}
        <div className="form-grid">
          <label htmlFor="ev-cal">{t("Calendrier")}</label>
          <select id="ev-cal" className="input" value={form.calendarId} disabled={readOnly} onChange={(e) => set({ calendarId: e.target.value })}>
            {(readOnly ? calendars.filter((c) => c.id === form.calendarId) : writable).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span />
          <label className="check">
            <input type="checkbox" checked={form.allDay} disabled={readOnly} onChange={(e) => set({ allDay: e.target.checked, reminder: form.reminder === NO_REMINDER ? NO_REMINDER : null })} />
            {t("Journée entière")}
          </label>
          <label htmlFor="ev-start">{t("Début")}</label>
          <div className="row">
            <input
              id="ev-start"
              type="date"
              className="input"
              value={form.startDate}
              disabled={readOnly}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                // Décale la fin avec le début, pour garder la durée.
                const shift = (parseLocal(v).getTime() - parseLocal(form.startDate).getTime()) / 86_400_000;
                set({ startDate: v, endDate: toDateStr(addDays(parseLocal(form.endDate), shift)) });
              }}
            />
            {!form.allDay && (
              <input type="time" className="input" aria-label={t("Heure de début")} value={form.startTime} disabled={readOnly} onChange={(e) => set({ startTime: e.target.value })} />
            )}
          </div>
          <label htmlFor="ev-end">{t("Fin")}</label>
          <div className="row">
            <input id="ev-end" type="date" className="input" value={form.endDate} min={form.startDate} disabled={readOnly} onChange={(e) => set({ endDate: e.target.value })} />
            {!form.allDay && (
              <input type="time" className="input" aria-label={t("Heure de fin")} value={form.endTime} disabled={readOnly} onChange={(e) => set({ endTime: e.target.value })} />
            )}
          </div>
          {!(onlyThis && !readOnly) && (
            <>
              <label htmlFor="ev-repeat">{t("Répétition")}</label>
              <RepeatField id="ev-repeat" rule={form.rrule} date={form.startDate} timed={!form.allDay} disabled={readOnly} onChange={(rrule) => set({ rrule })} />
            </>
          )}
          {!(onlyThis && !readOnly) && (
            <>
              <label>{t("Catégories")}</label>
              {event ? (
                <CategoryPicker itemType="event" itemId={event.id} label={t("Ajouter")} />
              ) : (
                <CategoryPicker itemType="event" value={newCats} onChange={setNewCats} label={t("Ajouter")} />
              )}
            </>
          )}
          <label htmlFor="ev-reminder">{t("Rappel")}</label>
          <select id="ev-reminder" className="input" value={form.reminder ?? ""} disabled={readOnly} onChange={(e) => set({ reminder: e.target.value === "" ? null : Number(e.target.value) })}>
            {reminderChoices(form.allDay, form.reminder, general).map(([v, l]) => (
              <option key={v ?? "default"} value={v ?? ""}>
                {l}
              </option>
            ))}
          </select>
          <label htmlFor="ev-loc">{t("Lieu")}</label>
          <input id="ev-loc" className="input" value={form.location} disabled={readOnly} onChange={(e) => set({ location: e.target.value })} />
          <label htmlFor="ev-page">{t("Note liée")}</label>
          <div className="row">
            {page ? (
              <button type="button" className="btn small" onClick={() => { onClose(); openPage(page.id); }}>
                {t("Ouvrir «")} {displayTitle(page)} »
              </button>
            ) : (
              !readOnly && (
                <button type="button" className="btn small" onClick={async () => { const id = await createNote(); if (id && event) { onClose(); openPage(id); } }}>
                  {t("Créer une note pour cet événement")}
                </button>
              )
            )}
          </div>
        </div>
        <textarea
          className="input notes"
          placeholder={t("Description")}
          rows={3}
          value={form.description}
          disabled={readOnly}
          onChange={(e) => set({ description: e.target.value })}
        />
        {blocked && dirty && (
          <p className="form-warning" role="alert">
            {t("Des changements ne sont pas enregistrés : enregistre, ou annule pour les abandonner.")}
          </p>
        )}
        <div className="row spread">
          <div className="row">
            {event && !readOnly && (
              <button type="button" className="btn ghost danger-text" onClick={remove}>
                {onlyThis ? t("Supprimer cette occurrence") : recurring ? t("Supprimer la série") : t("Supprimer")}
              </button>
            )}
          </div>
          <div className="row">
            <button type="button" className="btn ghost" onClick={onClose}>
              {readOnly ? t("Fermer") : t("Annuler")}
            </button>
            {!readOnly && (
              <button type="submit" className="btn primary" disabled={!form.title.trim() || !form.calendarId}>
                {t("Enregistrer")}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
