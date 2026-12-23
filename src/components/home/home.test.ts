import { describe, expect, it } from "vitest";
import { agendaDays, greeting, journalTitle, relativeTime } from "./format";

describe("accueil", () => {
  const now = new Date(2026, 11, 19, 15, 0).getTime();
  it("formate les dates relatives", () => {
    expect(relativeTime(now - 20_000, now)).toBe("à l'instant");
    expect(relativeTime(now - 5 * 60_000, now)).toBe("il y a 5 min");
    expect(relativeTime(now - 3 * 3600_000, now)).toBe("il y a 3 h");
    expect(relativeTime(new Date(2026, 11, 18, 22, 0).getTime(), now)).toBe("hier");
    expect(relativeTime(new Date(2026, 11, 2).getTime(), now)).toMatch(/^2 déc/);
  });
  it("salue selon l'heure", () => {
    expect(greeting(new Date(2026, 0, 1, 9))).toBe("Bonjour");
    expect(greeting(new Date(2026, 0, 1, 21))).toBe("Bonsoir");
  });
});

describe("agenda de l'accueil", () => {
  const now = new Date(2026, 11, 19, 15, 0);
  const task = (id: string, due: string | null, done = false) => ({
    id, uid: id, title: id, notes: "", done, priority: 0, due, pageId: null, position: 0, createdAt: 0, updatedAt: 0, completedAt: null, parentId: null, rrule: null,
  });
  const ev = (id: string, start: string, end: string, allDay = false) => ({
    eventId: id, calendarId: "c", title: id, location: "", start, end, allDay, recurring: false, readOnly: false, color: "#000", pageId: null, reminder: null,
  });
  it("regroupe par jour, sépare le retard et omet les jours vides", () => {
    const r = agendaDays(
      [task("hier", "2026-12-18"), task("ce matin", "2026-12-19T09:00:00"), task("ce soir", "2026-12-19T20:00:00"), task("lundi", "2026-12-21"), task("fait", "2026-12-19", true), task("loin", "2027-01-10"), task("sans", null)],
      [ev("réunion", "2026-12-22T10:00:00", "2026-12-22T11:00:00"), ev("congé", "2026-12-23", "2026-12-24", true)],
      now,
    );
    expect(r.overdue.map((t) => t.id)).toEqual(["hier", "ce matin"]);
    expect(r.days.map((d) => d.label)).toEqual(["Aujourd'hui", "Lundi 21 décembre", "Mardi 22 décembre", "Mercredi 23 décembre"]);
    expect(r.days[0].tasks.map((t) => t.id)).toEqual(["ce soir"]);
    expect(r.days[3].events.map((e) => e.title)).toEqual(["congé"]);
  });
  it("titre de la note du jour", () => {
    expect(journalTitle(now)).toBe("Samedi 19 décembre 2026");
  });
});

describe("note du jour", () => {
  it("retrouve la date d'une note d'après son titre", async () => {
    const { journalDateOf, journalTitle } = await import("./format");
    const now = new Date(2026, 11, 20);
    const d = new Date(2026, 10, 3);
    expect(journalDateOf(journalTitle(d), now)?.getDate()).toBe(3);
    expect(journalDateOf(journalTitle(new Date(2027, 0, 1)), now)?.getFullYear()).toBe(2027);
    expect(journalDateOf("Courses", now)).toBeNull();
  });
});

describe("aperçu de la note du jour", () => {
  it("garde les dernières lignes non vides, cases comprises", async () => {
    const { previewLines } = await import("./format");
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Matin" }] },
        { type: "paragraph" },
        { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [{ type: "text", text: "Courir" }] }] }] },
        { type: "paragraph", content: [{ type: "text", text: "Voir " }, { type: "pageLink", attrs: { label: "Dune" } }] },
      ],
    };
    expect(previewLines(doc)).toEqual([
      { text: "Matin", kind: "h" },
      { text: "Courir", kind: "done" },
      { text: "Voir Dune", kind: "p" },
    ]);
    expect(previewLines(doc, 1)).toHaveLength(1);
    expect(previewLines(null)).toEqual([]);
  });
});

describe("lookbackDays", () => {
  it("une semaine, un mois, un an", async () => {
    const { lookbackDays } = await import("./format");
    const r = lookbackDays(new Date(2026, 11, 20));
    expect(r.map((x) => x.date.toDateString())).toEqual([
      new Date(2026, 11, 13).toDateString(),
      new Date(2026, 10, 20).toDateString(),
      new Date(2025, 11, 20).toDateString(),
    ]);
    expect(lookbackDays(new Date(2026, 2, 31)).map((x) => x.label)).toEqual(["Il y a une semaine", "Il y a un an"]);
  });
});

describe("journalStreak", () => {
  it("compte les jours d'affilée", async () => {
    const { journalStreak, journalTitle } = await import("./format");
    const now = new Date(2026, 11, 20);
    const t = (n: number) => journalTitle(new Date(2026, 11, 20 - n));
    const set = new Set([t(0), t(1), t(2), t(4)]);
    expect(journalStreak((x) => set.has(x), now)).toBe(3);
    const noToday = new Set([t(1), t(2)]);
    expect(journalStreak((x) => noToday.has(x), now)).toBe(2);
    expect(journalStreak(() => false, now)).toBe(0);
  });
});
