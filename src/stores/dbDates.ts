// Dates des bases de données dans le calendrier, l'accueil et les rappels. Coupé par défaut :
// l'interrupteur est à droite du calendrier. Le choix est propre à chaque coffre, sur cet ordinateur.
import { create } from "zustand";
import { api } from "../api";
import type { Occurrence, RowDate } from "../api/types";
import { databaseChanged } from "../components/database/embedded";
import { historyOf } from "../components/database/history";
import { t } from "../i18n";
import { useAgenda } from "./agenda";
import { useApp } from "./app";

interface Choice {
  on: boolean;
  /** Colonnes que l'utilisateur ne veut pas voir. Une nouvelle colonne s'affiche d'elle-même. */
  hidden: string[];
}

const OFF: Choice = { on: false, hidden: [] };
const keyOf = (vaultId: string) => `carnet.dbDates.${vaultId}`;

export function readChoice(raw: string | null): Choice {
  try {
    const c = JSON.parse(raw ?? "") as Partial<Choice>;
    return { on: c.on === true, hidden: Array.isArray(c.hidden) ? c.hidden.filter((x) => typeof x === "string") : [] };
  } catch {
    return OFF;
  }
}

export const useDbDates = create<{ vaultId: string | null; choice: Choice }>(() => ({ vaultId: null, choice: OFF }));

/** Choix du coffre ouvert. */
export function dbDatesChoice(): Choice {
  const id = useApp.getState().vault?.id ?? null;
  if (useDbDates.getState().vaultId !== id) {
    useDbDates.setState({ vaultId: id, choice: id ? readChoice(localStorage.getItem(keyOf(id))) : OFF });
  }
  return useDbDates.getState().choice;
}

export function setDbDates(patch: Partial<Choice>) {
  const choice = { ...dbDatesChoice(), ...patch };
  const id = useApp.getState().vault?.id;
  if (!id) return;
  localStorage.setItem(keyOf(id), JSON.stringify(choice));
  useDbDates.setState({ vaultId: id, choice });
  useAgenda.getState().bumpEvents();
}

const PALETTE = ["#0f8b8d", "#a4508b", "#5b7c2e", "#b0632b", "#4a66ac", "#8a5a44"];
/** Toujours la même couleur pour une base. */
const colorOf = (databaseId: string) => PALETTE[[...databaseId].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];

const nextDay = (day: string) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Une date de base, présentée comme un événement d'une journée. */
export const rowOccurrence = (r: RowDate): Occurrence => ({
  eventId: `base:${r.pageId}:${r.propertyId}`,
  calendarId: "",
  title: r.title.trim() || t("Sans titre"),
  location: `${r.databaseTitle.trim() || t("Sans titre")} · ${r.propertyName}`,
  start: r.date,
  end: nextDay(r.date),
  allDay: true,
  recurring: false,
  readOnly: false,
  color: colorOf(r.databaseId),
  pageId: r.pageId,
  reminder: null,
  row: { databaseId: r.databaseId, propertyId: r.propertyId },
});

/** Déplace la date d'une fiche depuis le calendrier. S'annule d'un clic, ou par Ctrl Z dans la base. */
export async function moveRowDate(o: Occurrence, day: string) {
  const { row, pageId, start } = o;
  if (!row || !pageId || day === start) return;
  const write = (value: string) => async () => {
    await api.dbSetValue(pageId, row.propertyId, value);
    databaseChanged(row.databaseId, () => {});
    useAgenda.getState().bumpEvents();
  };
  const change = { undo: write(start), redo: write(day) };
  await change.redo();
  const history = historyOf(row.databaseId);
  history.record(change);
  useApp.getState().toast(t("Date de « {0} » modifiée", o.title), "info", { label: t("Annuler"), run: () => void history.undoIfLast(change).catch(useApp.getState().fail) });
}

/** Événements d'une plage, avec les dates des bases quand elles sont demandées. */
export async function agendaRange(from: string, to: string): Promise<Occurrence[]> {
  const { on, hidden } = dbDatesChoice();
  if (!on) return api.agendaRange(from, to);
  const [events, rows] = await Promise.all([api.agendaRange(from, to), api.dbDates(from, to)]);
  return [...events, ...rows.filter((r) => !hidden.includes(r.propertyId)).map(rowOccurrence)];
}
