import { describe, expect, it } from "vitest";
import type { Occurrence, Task } from "../api/types";
import { dueReminders, summarize } from "./reminders";

const task = (id: string, due: string | null, done = false) => ({ id, title: `T${id}`, due, done }) as unknown as Task;
const ev = (id: string, start: string, allDay = false) => ({ eventId: id, title: `E${id}`, start, allDay, location: "" }) as unknown as Occurrence;
const t = (h: number, m: number) => new Date(2026, 11, 20, h, m).getTime();
const opts = { tasks: true, eventsBefore: 10 };

describe("rappels", () => {
  it("tâche à son heure, une seule fois", () => {
    const tasks = [task("1", "2026-12-20T14:00:00"), task("2", "2026-12-20"), task("3", "2026-12-20T14:00:00", true)];
    expect(dueReminders(tasks, [], t(13, 59), t(14, 0), opts).map((r) => r.title)).toEqual(["T1"]);
    expect(dueReminders(tasks, [], t(14, 0), t(14, 1), opts)).toEqual([]);
  });
  it("événement N minutes avant, jamais pour la journée entière", () => {
    const events = [ev("a", "2026-12-20T10:00:00"), ev("b", "2026-12-20T00:00:00", true)];
    const r = dueReminders([], events, t(9, 49), t(9, 50), opts);
    expect(r.map((x) => x.title)).toEqual(["Ea"]);
    expect(r[0].body).toContain("10:00");
    expect(dueReminders([], events, t(9, 49), t(9, 50), { tasks: true, eventsBefore: 0 })).toEqual([]);
  });
  it("journée entière : le matin par défaut, sauf un abonnement", () => {
    const day = { ...opts, dayTasksAt: "09:00" };
    const party = ev("a", "2026-12-20", true);
    expect(dueReminders([], [party], t(8, 59), t(9, 0), day)).toMatchObject([{ title: "Ea", body: "Journée entière, aujourd'hui" }]);
    expect(dueReminders([], [{ ...party, readOnly: true }], t(8, 59), t(9, 0), day)).toEqual([]);
  });
  it("le rappel choisi pour un événement passe avant le réglage général", () => {
    const day = { ...opts, dayTasksAt: "09:00" };
    const eve = { ...ev("a", "2026-12-21", true), reminder: 15 * 60 };
    expect(dueReminders([], [eve], t(8, 59), t(9, 0), day)).toMatchObject([{ body: "Journée entière, demain" }]);
    const early = { ...ev("b", "2026-12-20T14:00:00"), reminder: 120 };
    expect(dueReminders([], [early], t(11, 59), t(12, 0), { ...opts, eventsBefore: 0 })).toMatchObject([{ body: "Prévu aujourd'hui 14:00" }]);
    expect(dueReminders([], [early], t(13, 49), t(13, 50), opts)).toEqual([]);
    const none = { ...ev("c", "2026-12-20T14:00:00"), reminder: -1 };
    expect(dueReminders([], [none], t(13, 0), t(15, 0), opts)).toEqual([]);
  });
  it("désactivé pour les tâches", () => {
    expect(dueReminders([task("1", "2026-12-20T14:00:00")], [], t(13, 0), t(15, 0), { tasks: false, eventsBefore: 0 })).toEqual([]);
  });
});

describe("rappel de la note du jour", () => {
  it("sort une fois à l'heure choisie si la note n'existe pas", () => {
    const at = new Date(2026, 11, 20, 20, 0).getTime();
    const opts = { tasks: false, eventsBefore: 0, journalAt: "20:00" };
    expect(dueReminders([], [], at - 30_000, at, opts, false).map((r) => r.title)).toEqual(["Note du jour"]);
    expect(dueReminders([], [], at - 30_000, at, opts, true)).toEqual([]);
    expect(dueReminders([], [], at, at + 30_000, opts, false)).toEqual([]);
  });
});

describe("rappels manqués", () => {
  it("disent quand c'était prévu", () => {
    const r = dueReminders([task("1", "2026-12-19T14:00:00")], [ev("a", "2026-12-20T08:00:00"), ev("b", "2026-12-20T09:20:00")], t(0, 0) - 86_400_000, t(9, 15), opts);
    expect(r.map((x) => x.title)).toEqual(["T1", "Ea", "Eb"]);
    expect(r[0].body).toBe("Rappel manqué : prévu hier 14:00");
    expect(r[1].body).toContain("manqué");
    // Pas encore commencé : le temps qui reste vraiment, pas celui du réglage.
    expect(r[2].body).toBe("À 09:20 (dans 5 min)");
  });
  it("une longue liste devient une seule notification", () => {
    const list = ["A", "B", "C", "D", "E"].map((title) => ({ key: title, title, body: "" }));
    expect(summarize(list.slice(0, 3))).toHaveLength(3);
    const [one, ...rest] = summarize(list);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ title: "5 rappels pendant ton absence", body: "A, B, C et 2 autres" });
  });
});

describe("tâches du jour sans heure", () => {
  const morning = { tasks: false, eventsBefore: 0, dayTasksAt: "09:00" };
  const today = [task("1", "2026-12-20"), task("2", "2026-12-20T14:00:00"), task("3", "2026-12-19"), task("4", "2026-12-20", true)];
  it("une seule notification, à l'heure choisie", () => {
    expect(dueReminders(today, [], t(8, 59), t(9, 0), morning)).toMatchObject([{ title: "T1", body: "À faire aujourd'hui" }]);
    expect(dueReminders(today, [], t(9, 0), t(9, 1), morning)).toEqual([]);
    const many = ["a", "b", "c", "d"].map((id) => task(id, "2026-12-20"));
    expect(dueReminders(many, [], t(8, 0), t(11, 0), morning)).toMatchObject([{ title: "4 tâches pour aujourd'hui", body: "Ta, Tb, Tc et 1 autre" }]);
  });
  it("rien si aucune tâche ou si le rappel est coupé", () => {
    expect(dueReminders([task("3", "2026-12-19")], [], t(8, 0), t(11, 0), morning)).toEqual([]);
    expect(dueReminders(today, [], t(8, 0), t(11, 0), { ...morning, dayTasksAt: "" })).toEqual([]);
  });
});
