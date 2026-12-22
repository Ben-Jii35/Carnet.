/** Fréquence des sauvegardes : stockée en minutes, affichée dans l'unité la plus lisible. */
export type BackupUnit = "minutes" | "heures" | "jours" | "semaines" | "mois";

/** Un mois compte pour 30 jours. */
export const UNIT_MINUTES: Record<BackupUnit, number> = {
  minutes: 1,
  heures: 60,
  jours: 1440,
  semaines: 7 * 1440,
  mois: 30 * 1440,
};

export const BACKUP_UNITS = Object.keys(UNIT_MINUTES) as BackupUnit[];

/** Plus grande unité qui donne un nombre entier. */
export function bestUnit(minutes: number): BackupUnit {
  if (minutes <= 0) return "minutes";
  return [...BACKUP_UNITS].reverse().find((u) => minutes % UNIT_MINUTES[u] === 0) ?? "minutes";
}
