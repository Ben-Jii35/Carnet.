import { startOfDay } from "../agenda/dates";

/** « il y a 5 min », « hier », « 12 déc. »… */
export function relativeTime(ms: number, now = Date.now()): string {
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return "à l'instant";
  const m = Math.round(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  const d0 = startOfDay(new Date(now)).getTime();
  if (ms >= d0) return `il y a ${h} h`;
  if (ms >= d0 - 86_400_000) return "hier";
  const d = new Date(ms);
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: d.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" });
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  return h >= 5 && h < 18 ? "Bonjour" : "Bonsoir";
}
