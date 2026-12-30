import { describe, expect, it } from "vitest";
import type { Task } from "../api/types";
import { postpone, readLater, SNOOZES, takeLater, targetOf } from "./snooze";

const at = (h: number, m = 0) => new Date(2026, 11, 20, h, m).getTime();
const later = (key: string, when: number) => ({ key, title: "Titre", body: "Corps", at: when });
const task = (id: string, due: string, done = false) => ({ id, due, done }) as unknown as Task;

describe("rappels reportés", () => {
  it("trois choix, demain tombe le matin", () => {
    expect(SNOOZES.map((s) => s.at(at(14)))).toEqual([at(14, 10), at(15), new Date(2026, 11, 21, 9).getTime()]);
  });
  it("retrouve ce que désigne un rappel", () => {
    expect(targetOf("t:abc:2026-12-20T14:00:00")).toEqual({ kind: "t", id: "abc", when: "2026-12-20T14:00:00" });
    expect(targetOf("e:base:p1:c1:2026-12-20")).toEqual({ kind: "e", id: "base:p1:c1", when: "2026-12-20" });
    expect(targetOf("d:2026-12-20")).toEqual({ kind: "d", id: "", when: "2026-12-20" });
    // Résumé de plusieurs rappels : il ressort tel quel.
    const many = "t:1:2026-12-20T14:00:00|e:2:2026-12-20T15:00:00";
    expect(takeLater([later(many, at(14))], [], at(14)).due).toEqual([{ key: many, title: "Titre", body: "Corps" }]);
  });
  it("sort à l'heure dite, sauf si la tâche est faite ou déplacée", () => {
    const list = [later("t:1:2026-12-20T14:00:00", at(14, 10)), later("t:2:2026-12-20T14:00:00", at(14, 10)), later("e:3:2026-12-20T15:00:00", at(16))];
    const tasks = [task("1", "2026-12-20T14:00:00"), task("2", "2026-12-20T14:00:00", true)];
    expect(takeLater(list, tasks, at(14, 9))).toEqual({ due: [], rest: list });
    const { due, rest } = takeLater(list, tasks, at(14, 10));
    expect(due).toEqual([{ key: list[0].key, title: "Titre", body: "Rappel reporté : prévu aujourd'hui 14:00" }]);
    expect(rest).toEqual([list[2]]);
    expect(takeLater(list, [task("1", "2026-12-22")], at(15)).due).toEqual([]);
  });
  it("reporter deux fois garde le dernier choix ; un réglage illisible repart à vide", () => {
    expect(postpone([later("a", 1), later("b", 2)], later("a", 9)).map((x) => [x.key, x.at])).toEqual([["b", 2], ["a", 9]]);
    expect(readLater("{oups")).toEqual([]);
    expect(readLater(null)).toEqual([]);
  });
});
