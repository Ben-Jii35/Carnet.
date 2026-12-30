// Rappels reportés (« Dans 10 minutes »). Gardés sur cet ordinateur jusqu'à leur nouvelle heure :
// l'échéance de la tâche ou l'heure de l'événement ne change pas.
import type { Task } from "../api/types";
import { dueLabel } from "../components/agenda/dates";
import { t } from "../i18n";

export interface Later {
  key: string;
  title: string;
  body: string;
  /** Nouvelle heure du rappel. */
  at: number;
}

const MINUTE = 60_000;

export const SNOOZES: { id: string; label: string; at: (now: number) => number }[] = [
  { id: "10", label: t("Dans 10 minutes"), at: (now) => now + 10 * MINUTE },
  { id: "60", label: t("Dans 1 heure"), at: (now) => now + 60 * MINUTE },
  {
    id: "tomorrow",
    label: t("Demain à 9 h"),
    at: (now) => {
      const d = new Date(now);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 9).getTime();
    },
  },
];

export function readLater(raw: string | null): Later[] {
  try {
    const list = JSON.parse(raw ?? "[]") as Later[];
    return Array.isArray(list) ? list.filter((x) => x && typeof x.key === "string" && typeof x.at === "number") : [];
  } catch {
    return [];
  }
}

/** Reporte un rappel ; le reporter deux fois ne garde que le dernier choix. */
export const postpone = (list: Later[], item: Later): Later[] => [...list.filter((x) => x.key !== item.key), item];

/** Ce que désigne un rappel : `t:<tâche>:<échéance>`, `e:<événement>:<début>`, `d:<jour>` ou `j:<jour>`. */
export function targetOf(key: string): { kind: string; id: string; when: string } {
  // Plusieurs rappels résumés en un seul : leurs clés sont jointes par « | ».
  if (key.includes("|")) return { kind: "", id: "", when: "" };
  const m = /^([a-z]):(?:(.+):)?(\d{4}-\d{2}-\d{2}(?:T[\d:]+)?)$/.exec(key);
  return m ? { kind: m[1], id: m[2] ?? "", when: m[3] } : { kind: key.slice(0, 1), id: "", when: "" };
}

/** Inutile de rappeler une tâche faite, supprimée ou déplacée depuis. */
const stillUseful = (key: string, tasks: Task[]) => {
  const { kind, id, when } = targetOf(key);
  return kind !== "t" || tasks.some((x) => x.id === id && !x.done && x.due === when);
};

/** Rappels reportés dont l'heure est venue, et ceux qui attendent encore. */
export function takeLater(list: Later[], tasks: Task[], now: number): { due: Omit<Later, "at">[]; rest: Later[] } {
  const ripe = list.filter((x) => x.at <= now);
  return {
    due: ripe
      .filter((x) => stillUseful(x.key, tasks))
      .map(({ key, title, body }) => {
        const { kind, when } = targetOf(key);
        return { key, title, body: kind === "t" || kind === "e" ? t("Rappel reporté : prévu {0}", dueLabel(when, new Date(now))) : body };
      }),
    rest: list.filter((x) => x.at > now),
  };
}
