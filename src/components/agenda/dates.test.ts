import { describe, expect, it } from "vitest";
import { dueLabel, layoutDay, nextMonday, rescheduleDue, monthGrid, parseLocal, parseQuickTask, startOfWeek, taskGroup, toDateStr, toDateTimeStr } from "./dates";

// Samedi 19 décembre 2026, 10 h.
const NOW = new Date(2026, 11, 19, 10, 0);

describe("dates", () => {
  it("convertit et revient", () => {
    expect(toDateStr(parseLocal("2026-03-05"))).toBe("2026-03-05");
    expect(toDateTimeStr(parseLocal("2026-03-05T07:45:00"))).toBe("2026-03-05T07:45:00");
  });

  it("grille du mois commençant le lundi", () => {
    const g = monthGrid(2026, 11);
    expect(g).toHaveLength(42);
    expect(toDateStr(g[0])).toBe("2026-11-30");
    expect(g.every((d, i) => (d.getDay() + 6) % 7 === i % 7)).toBe(true);
    expect(toDateStr(startOfWeek(NOW))).toBe("2026-12-14");
  });

  it("groupe les tâches par échéance", () => {
    expect(taskGroup(null, NOW)).toBe("none");
    expect(taskGroup("2026-12-18", NOW)).toBe("overdue");
    expect(taskGroup("2026-12-19T09:00:00", NOW)).toBe("overdue");
    expect(taskGroup("2026-12-19T18:00:00", NOW)).toBe("today");
    expect(taskGroup("2026-12-19", NOW)).toBe("today");
    expect(taskGroup("2026-12-20", NOW)).toBe("tomorrow");
    expect(taskGroup("2026-12-24", NOW)).toBe("week");
    expect(taskGroup("2027-01-10", NOW)).toBe("later");
  });

  it("libellés d'échéance", () => {
    expect(dueLabel("2026-12-19T14:00:00", NOW)).toBe("aujourd'hui 14:00");
    expect(dueLabel("2026-12-20", NOW)).toBe("demain");
    expect(dueLabel("2026-12-22", NOW)).toBe("mardi");
    expect(dueLabel("2026-12-30", NOW)).toBe("mer. 30 déc.");
    expect(dueLabel("2027-01-04", NOW)).toMatch(/^lun\. 4 janv\. 2027$/);
  });

  it("saisie rapide", () => {
    expect(parseQuickTask("Appeler Léa demain 14h !!", NOW)).toEqual({ title: "Appeler Léa", due: "2026-12-20T14:00:00", priority: 2 });
    expect(parseQuickTask("Rendre le rapport lundi", NOW)).toEqual({ title: "Rendre le rapport", due: "2026-12-21", priority: 0 });
    expect(parseQuickTask("Sport samedi 18h30", NOW).due).toBe("2026-12-26T18:30:00");
    expect(parseQuickTask("Relancer dans 3 jours", NOW)).toEqual({ title: "Relancer", due: "2026-12-22", priority: 0 });
    expect(parseQuickTask("Bilan dans 2 semaines", NOW).due).toBe("2027-01-02");
    expect(parseQuickTask("Ranger la semaine prochaine", NOW)).toEqual({ title: "Ranger", due: "2026-12-21", priority: 0 });
    expect(parseQuickTask("Cadeau le 24/12 18h", NOW).due).toBe("2026-12-24T18:00:00");
    expect(parseQuickTask("Impôts 15/05", NOW).due).toBe("2027-05-15");
    expect(parseQuickTask("Lire 2 chapitres", NOW)).toEqual({ title: "Lire 2 chapitres", due: null, priority: 0 });
    expect(parseQuickTask("Payer ! aujourd'hui", NOW)).toEqual({ title: "Payer", due: "2026-12-19", priority: 1 });
  });

  it("place côte à côte les événements qui se chevauchent", () => {
    const h = (a: number, b: number) => ({ start: new Date(2026, 0, 1, a), end: new Date(2026, 0, 1, b) });
    const out = layoutDay([h(9, 11), h(10, 12), h(13, 14)]);
    expect(out.map((o) => [o.col, o.cols])).toEqual([[0, 2], [1, 2], [0, 1]]);
  });
});

describe("report d'une tâche", () => {
  it("garde l'heure et trouve le lundi suivant", () => {
    expect(rescheduleDue("2026-12-01T18:00", new Date(2026, 11, 21))).toBe("2026-12-21T18:00");
    expect(rescheduleDue(null, new Date(2026, 11, 21))).toBe("2026-12-21");
    expect(nextMonday(new Date(2026, 11, 20)).getDate()).toBe(21); // dimanche → lundi
    expect(nextMonday(new Date(2026, 11, 21)).getDate()).toBe(28); // lundi → lundi suivant
  });
});

describe("parseQuickTask répétitions", () => {
  it("comprend chaque jour / tous les lundis / chaque mois", () => {
    expect(parseQuickTask("Méditer chaque jour 7h", NOW)).toEqual({ title: "Méditer", due: "2026-12-19T07:00:00", priority: 0, rrule: "FREQ=DAILY" });
    expect(parseQuickTask("Sortir les poubelles tous les lundis", NOW)).toEqual({ title: "Sortir les poubelles", due: "2026-12-21", priority: 0, rrule: "FREQ=WEEKLY" });
    expect(parseQuickTask("Payer le loyer chaque mois", NOW)).toEqual({ title: "Payer le loyer", due: "2026-12-19", priority: 0, rrule: "FREQ=MONTHLY" });
    expect(parseQuickTask("Courses toutes les semaines", NOW).rrule).toBe("FREQ=WEEKLY");
  });
  it("le jour même pour « tous les samedis » un samedi", () => {
    expect(parseQuickTask("Marché tous les samedis", NOW).due).toBe("2026-12-19");
  });
});
