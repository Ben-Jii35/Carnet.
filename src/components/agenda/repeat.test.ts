import { describe, expect, it } from "vitest";
import { buildRepeat, dayCode, matchUntil, parseRepeat, repeatLabel } from "./repeat";

describe("repeat", () => {
  it("relit ce qu'il écrit", () => {
    for (const r of ["FREQ=DAILY;INTERVAL=3", "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270630", "FREQ=YEARLY"]) expect(buildRepeat(parseRepeat(r)!, false)).toBe(r);
    expect(buildRepeat(parseRepeat("FREQ=DAILY;UNTIL=20270630")!, true)).toBe("FREQ=DAILY;UNTIL=20270630T235959");
  });
  it("laisse intactes les règles qu'il ne sait pas régler", () => {
    for (const r of ["FREQ=MONTHLY;BYDAY=3TU", "FREQ=DAILY;COUNT=5", "FREQ=MONTHLY;BYMONTHDAY=-1", "FREQ=DAILY;BYDAY=MO"]) expect(parseRepeat(r)).toBeNull();
  });
  it("décrit la règle", () => {
    expect(repeatLabel("FREQ=WEEKLY")).toBe("Chaque semaine");
    expect(repeatLabel("FREQ=DAILY;INTERVAL=3")).toBe("Tous les 3 jours");
    expect(repeatLabel("FREQ=WEEKLY;INTERVAL=3;BYDAY=TU,TH;UNTIL=20270630")).toBe("Toutes les 3 semaines (mar., jeu.), jusqu'au 30 juin 2027");
    expect(repeatLabel("FREQ=DAILY;COUNT=5")).toBe("Répétition personnalisée");
  });
  it("accorde la limite à la journée entière", () => {
    expect(matchUntil("FREQ=DAILY;UNTIL=20270630", true)).toBe("FREQ=DAILY;UNTIL=20270630T235959");
    expect(matchUntil("FREQ=DAILY;UNTIL=20270630T120000Z", true)).toBe("FREQ=DAILY;UNTIL=20270630T120000Z");
    expect(matchUntil(null, true)).toBeNull();
  });
  it("connaît le jour d'une date", () => expect(dayCode("2027-01-05")).toBe("TU"));
});
