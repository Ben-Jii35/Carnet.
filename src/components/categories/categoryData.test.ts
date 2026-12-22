import { describe, expect, it } from "vitest";
import type { AgendaEvent, Occurrence, Task } from "../../api/types";
import { sortTodo, splitEvents } from "./categoryData";

const NOW = new Date(2026, 11, 22, 10, 0);
const ev = (id: string, start: string, more: Partial<AgendaEvent> = {}) =>
  ({ id, calendarId: "c", start, end: null, allDay: !start.includes("T"), rrule: null, ...more }) as AgendaEvent;
const occ = (eventId: string, start: string, end: string) => ({ eventId, start, end }) as Occurrence;
const ids = (l: { event: AgendaEvent }[]) => l.map((x) => x.event.id);

describe("splitEvents", () => {
  it("sépare à venir et passés, chacun dans son ordre", () => {
    const r = splitEvents(
      [ev("loin", "2027-01-05"), ev("vieux", "2026-11-01"), ev("aujourdhui", "2026-12-22"), ev("hier", "2026-12-21"), ev("en-cours", "2026-12-22T09:00:00", { end: "2026-12-22T11:00:00" })],
      [],
      new Set(["c"]),
      NOW,
    );
    expect(ids(r.upcoming)).toEqual(["aujourdhui", "en-cours", "loin"]);
    expect(ids(r.past)).toEqual(["hier", "vieux"]);
  });

  it("montre la prochaine occurrence d'une série", () => {
    const serie = ev("serie", "2026-01-05T09:00:00", { rrule: "FREQ=WEEKLY" });
    const r = splitEvents([serie], [occ("serie", "2027-01-04T09:00:00", "2027-01-04T10:00:00"), occ("serie", "2026-12-28T09:00:00", "2026-12-28T10:00:00"), occ("serie", "2026-12-22T08:00:00", "2026-12-22T09:00:00")], new Set(["c"]), NOW);
    expect(r.upcoming).toEqual([{ event: serie, start: "2026-12-28T09:00:00" }]);
  });

  it("range une série finie dans les passés, sauf si son calendrier est masqué", () => {
    const serie = ev("serie", "2026-01-05", { rrule: "FREQ=DAILY;COUNT=2" });
    expect(ids(splitEvents([serie], [], new Set(["c"]), NOW).past)).toEqual(["serie"]);
    expect(ids(splitEvents([serie], [], new Set(), NOW).upcoming)).toEqual(["serie"]);
  });
});

it("sortTodo : échéance, puis priorité, puis ordre", () => {
  const t = (id: string, due: string | null, priority: number, position: number) => ({ id, due, priority, position }) as Task;
  expect(sortTodo([t("a", null, 0, 1), t("b", null, 3, 2), t("c", "2026-12-25", 0, 3), t("d", "2026-12-23", 0, 4)]).map((x) => x.id)).toEqual(["d", "c", "b", "a"]);
});
