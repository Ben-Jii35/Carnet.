import { useEffect, useState } from "react";
import { api } from "../../api";
import type { AgendaEvent, EventInput } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Modal } from "../common/Modal";
import { CategoryPicker } from "../categories/CategoryPicker";
import { addDays, parseLocal, toDateStr } from "./dates";
import { t } from "../../i18n";

const REPEATS: { label: string; rule: string | null }[] = [
  { label: t("Ne se répète pas"), rule: null },
  { label: t("Chaque jour"), rule: "FREQ=DAILY" },
  { label: t("Chaque semaine"), rule: "FREQ=WEEKLY" },
  { label: t("Chaque mois"), rule: "FREQ=MONTHLY" },
  { label: t("Chaque année"), rule: "FREQ=YEARLY" },
  { label: t("Du lundi au vendredi"), rule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR" },
];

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
    rrule: f.rrule,
    pageId: f.pageId,
  };
}

/** `categoryId` : catégorie donnée d'office à un nouvel événement. */
export function EventDialog({ target, categoryId, onClose }: { target: EventTarget; categoryId?: string; onClose: () => void }) {
  const { calendars, bumpEvents } = useAgenda();
  const { pages, fail, toast, openPage, upsertPage } = useApp();
  const [event, setEvent] = useState<AgendaEvent | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const writable = calendars.filter((c) => !c.readOnly);

  useEffect(() => {
    if (target.mode === "new") {
      setForm({
        calendarId: writable.find((c) => c.visible)?.id ?? writable[0]?.id ?? "",
        title: "",
        location: "",
        description: "",
        rrule: null,
        pageId: null,
        ...toForm(target),
      });
    } else {
      api
        .eventGet(target.eventId)
        .then((e) => {
          setEvent(e);
          setForm({ calendarId: e.calendarId, title: e.title, location: e.location, description: e.description, rrule: e.rrule, pageId: e.pageId, ...toForm(e) });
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
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const page = form.pageId ? pages.find((p) => p.id === form.pageId && p.trashedAt === null) : undefined;
  const knownRepeat = REPEATS.some((r) => r.rule === form.rrule);

  const save = async () => {
    if (!form.title.trim()) return;
    try {
      const input = fromForm(form);
      if (event) await api.eventUpdate(event.id, input);
      else {
        const created = await api.eventCreate(input);
        if (categoryId) await api.itemCategoriesSet("event", created.id, [categoryId]);
      }
      bumpEvents();
      onClose();
    } catch (e) {
      fail(e);
    }
  };

  const remove = async (onlyThis: boolean) => {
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
        await api.eventUpdate(event.id, fromForm(next));
        bumpEvents();
      }
      return p.id;
    } catch (e) {
      fail(e);
    }
  };

  return (
    <Modal title={event ? (readOnly ? t("Événement") : t("Modifier l'événement")) : t("Nouvel événement")} onClose={onClose}>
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
            <input type="checkbox" checked={form.allDay} disabled={readOnly} onChange={(e) => set({ allDay: e.target.checked })} />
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
          <label htmlFor="ev-repeat">{t("Répétition")}</label>
          <select
            id="ev-repeat"
            className="input"
            value={knownRepeat ? (form.rrule ?? "") : "custom"}
            disabled={readOnly}
            onChange={(e) => e.target.value !== "custom" && set({ rrule: e.target.value || null })}
          >
            {REPEATS.map((r) => (
              <option key={r.label} value={r.rule ?? ""}>
                {r.label}
              </option>
            ))}
            {!knownRepeat && <option value="custom">{t("Personnalisée (")}{form.rrule})</option>}
          </select>
          {event && (
            <>
              <label>{t("Catégories")}</label>
              <CategoryPicker itemType="event" itemId={event.id} label={t("Ajouter")} />
            </>
          )}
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
        <div className="row spread">
          <div className="row">
            {event && !readOnly && recurring && (
              <button type="button" className="btn ghost danger-text" onClick={() => remove(true)}>
                {t("Supprimer cette occurrence")}
              </button>
            )}
            {event && !readOnly && (
              <button type="button" className="btn ghost danger-text" onClick={() => remove(false)}>
                {recurring ? t("Supprimer la série") : t("Supprimer")}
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
        {recurring && !readOnly && <p className="muted small">{t("Les modifications s'appliquent à toute la série.")}</p>}
      </form>
    </Modal>
  );
}
