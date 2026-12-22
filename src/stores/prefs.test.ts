import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, SIDEBAR_MODULES, moveModule, normalizePrefs, toggleModule, zoneModules } from "./prefs";

describe("dictionnaires du correcteur", () => {
  it("laisse le correcteur du système par défaut et écarte les langues inconnues", () => {
    expect(normalizePrefs({ spellcheck: true }).spellLangs).toEqual([]);
    expect(normalizePrefs({ spellLangs: "fr" }).spellLangs).toEqual([]);
    expect(normalizePrefs({ spellLangs: ["fr", "xx", "fr", "en-US", "es"] }).spellLangs).toEqual(["fr", "en-US"]);
  });
});

describe("préférences de la barre latérale", () => {
  it("donne la disposition par défaut sans données", () => {
    expect(normalizePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(normalizePrefs("n'importe quoi")).toEqual(DEFAULT_PREFS);
  });

  it("ignore les modules inconnus et ajoute les nouveaux", () => {
    const p = normalizePrefs({ sidebar: { order: ["pages", "zzz", "pages", "tasks"], hidden: ["trash", "zzz"] } });
    expect(p.sidebar.order.slice(0, 2)).toEqual(["pages", "tasks"]);
    expect(p.sidebar.order).toHaveLength(SIDEBAR_MODULES.length);
    expect(new Set(p.sidebar.order).size).toBe(SIDEBAR_MODULES.length);
    expect(p.sidebar.hidden).toEqual(["trash", "recent"]);
    expect(p.startView).toBe("home");
  });

  it("déplace un module à l'intérieur de sa zone seulement", () => {
    const l = DEFAULT_PREFS.sidebar;
    expect(zoneModules(l, "top")).toEqual(["search", "new", "home", "journal", "tasks", "calendar", "graph"]);
    const up = moveModule(l, "calendar", -1);
    expect(zoneModules(up, "top")).toEqual(["search", "new", "home", "journal", "calendar", "tasks", "graph"]);
    // Premier de sa zone : rien ne bouge, même si un module d'une autre zone le précède.
    expect(moveModule(l, "favorites", -1)).toBe(l);
    expect(moveModule(l, "trash", 1)).toBe(l);
    const down = moveModule(l, "favorites", 1);
    expect(zoneModules(down, "middle")).toEqual(["recent", "favorites", "categories", "pages"]);
  });

  it("masque et réaffiche un module", () => {
    const h = toggleModule(DEFAULT_PREFS.sidebar, "calendar", false);
    expect(h.hidden).toEqual(["recent", "calendar"]);
    expect(toggleModule(h, "calendar", true).hidden).toEqual(["recent"]);
    expect(toggleModule(h, "calendar", false).hidden).toEqual(["recent", "calendar"]);
    // Un module masqué par défaut reste visible si l'utilisateur l'a déjà activé.
    expect(normalizePrefs({ sidebar: { order: SIDEBAR_MODULES.map((m) => m.id), hidden: [] } }).sidebar.hidden).toEqual([]);
  });
});

describe("apparence", () => {
  it("garde les valeurs connues et remplace les autres par défaut", () => {
    const p = normalizePrefs({ appearance: { accent: "blue", textSize: "énorme", pageWidth: "wide" } });
    expect(p.appearance).toEqual({ accent: "blue", textSize: "normal", pageWidth: "wide", editorFont: "sans" });
  });
});
