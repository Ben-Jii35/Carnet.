import { afterEach, describe, expect, it } from "vitest";
import { parseQuickTask } from "../components/agenda/dates";
import { dateSuggestions } from "../components/editor/dateQuery";
import { journalDateOf, journalTitle } from "../components/home/format";
import { EN } from "./en";
import { locale, plural, resolveLang, setLangForTests, t } from "./index";

afterEach(() => setLangForTests("fr"));

describe("i18n", () => {
  it("suit la langue du système, ou le choix de l'utilisateur", () => {
    expect(resolveLang("system", ["fr-FR"])).toBe("fr");
    expect(resolveLang("system", ["fr-CA", "en"])).toBe("fr");
    expect(resolveLang("system", ["en-US"])).toBe("en");
    expect(resolveLang("system", ["de-DE"])).toBe("en");
    expect(resolveLang("fr", ["en-US"])).toBe("fr");
    expect(resolveLang("en", ["fr-FR"])).toBe("en");
  });

  it("traduit et remplit les {0}", () => {
    expect(t("Nouvelle page")).toBe("Nouvelle page");
    setLangForTests("en");
    expect(t("Nouvelle page")).toBe("New page");
    expect(t("Page « {0} »", "Notes")).toBe("Page “Notes”");
    expect(t("Texte absent du dictionnaire")).toBe("Texte absent du dictionnaire");
    expect(locale()).toBe("en-GB");
    expect(plural(0, "{0} page", "{0} pages")).toBe("{0} pages".replace("{0}", "0"));
  });

  it("garde les mêmes {n} dans chaque traduction", () => {
    const ph = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();
    for (const [fr, en] of Object.entries(EN)) expect(ph(en), fr).toBe(ph(fr));
  });

  it("titres et reconnaissance des notes du jour dans les deux langues", () => {
    const d = new Date(2026, 11, 20);
    setLangForTests("en");
    expect(journalTitle(d, "en")).toMatch(/Sunday.*20.*December.*2026/);
    expect(journalDateOf(journalTitle(d, "fr"))?.getDate()).toBe(20);
    expect(journalDateOf(journalTitle(d, "en"))?.getDate()).toBe(20);
  });
});

describe("saisie en anglais", () => {
  // Samedi 19 décembre 2026, 10 h.
  const NOW = new Date(2026, 11, 19, 10, 0);
  it("tâche rapide", () => {
    expect(parseQuickTask("Call Lea tomorrow 2pm !!", NOW)).toEqual({ title: "Call Lea", due: "2026-12-20T14:00:00", priority: 2 });
    expect(parseQuickTask("Pay rent in 3 days", NOW).due).toBe("2026-12-22");
    expect(parseQuickTask("Review next week", NOW).due).toBe("2026-12-21");
    expect(parseQuickTask("Gym monday at 7:30am", NOW)).toEqual({ title: "Gym", due: "2026-12-21T07:30:00", priority: 0 });
    expect(parseQuickTask("Take out the trash every monday 8pm", NOW)).toEqual({ title: "Take out the trash", due: "2026-12-21T20:00:00", priority: 0, rrule: "FREQ=WEEKLY" });
    expect(parseQuickTask("Water plants every day", NOW).rrule).toBe("FREQ=DAILY");
    // Le français marche toujours.
    expect(parseQuickTask("Appeler Léa demain 14h !!", NOW)).toEqual({ title: "Appeler Léa", due: "2026-12-20T14:00:00", priority: 2 });
  });

  it("dates après @", () => {
    const iso = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    const s = (q: string) => dateSuggestions(q, NOW).map(iso);
    expect(s("tomorrow")).toEqual(["2026-12-20"]);
    expect(s("in 2 weeks")).toEqual(["2027-1-2"]);
    expect(s("next mon")).toEqual(["2026-12-21"]);
    expect(s("25 dec")).toEqual(["2026-12-25"]);
    expect(s("3 jan")).toEqual(["2027-1-3"]);
  });
});
