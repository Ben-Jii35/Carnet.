import { describe, expect, it } from "vitest";
import { actionFor, assignShortcut, comboKeys, comboOf, comboProblem, normalizeShortcuts, resolveBindings, SHORTCUTS, toAccelerator } from "./shortcuts";

const press = (key: string, mods = "", extra: { code?: string; altGr?: boolean } = {}) => ({
  key,
  code: extra.code,
  ctrlKey: mods.includes("c"),
  metaKey: mods.includes("m"),
  altKey: mods.includes("a"),
  shiftKey: mods.includes("s"),
  getModifierState: (m: string) => m === "AltGraph" && !!extra.altGr,
});

describe("lecture des touches", () => {
  it("écrit la combinaison sous une forme unique", () => {
    expect(comboOf(press("k", "c"), "linux")).toBe("Mod+K");
    expect(comboOf(press("K", "c"), "linux")).toBe("Mod+K"); // Verr. Maj
    expect(comboOf(press("J", "cs"), "linux")).toBe("Mod+Shift+J");
    expect(comboOf(press("ArrowUp", "a"), "linux")).toBe("Alt+ArrowUp");
    expect(comboOf(press("+", "cs"), "linux")).toBe("Mod+Plus");
    expect(comboOf(press("Control", "c"), "linux")).toBeNull();
    expect(comboOf(press("Dead", "c"), "linux")).toBeNull();
  });

  it("suit le caractère tapé, quelle que soit la disposition du clavier", () => {
    expect(comboOf(press("/", "cs"), "linux")).toBe("Mod+/"); // AZERTY : Maj + :
    expect(comboOf(press("[", "c", { altGr: true }), "linux")).toBe("Mod+[");
    // Sous Windows, AltGr = Ctrl + Alt : taper « \ » n'est pas un raccourci.
    expect(comboOf(press("\\", "ca", { altGr: true }), "windows")).toBe("\\");
  });

  it("⌥ sur macOS : la touche plutôt que le caractère spécial", () => {
    expect(comboOf(press("˜", "ma", { code: "KeyN" }), "mac")).toBe("Mod+Alt+N");
    expect(comboOf(press("[", "mas", { code: "Digit5" }), "mac")).toBe("Mod+[");
  });
});

describe("raccourcis choisis", () => {
  it("les raccourcis par défaut sont tous différents et utilisables", () => {
    const defs = SHORTCUTS.filter((s) => s.def);
    expect(new Set(defs.map((s) => s.def)).size).toBe(defs.length);
    for (const s of defs) expect(comboProblem(s.def!, s.id), s.id).toBeNull();
  });

  it("prend la place d'un raccourci par défaut, et le rend ensuite", () => {
    const o = assignShortcut({}, "tasks", "Mod+N");
    expect(actionFor(resolveBindings(o), "Mod+N")).toBe("tasks");
    expect(resolveBindings(o).newPage).toBeNull();
    expect(resolveBindings(assignShortcut(o, "tasks", null)).newPage).toBe("Mod+N");
    // Reprendre le raccourci d'origine le retire à l'autre action.
    const back = assignShortcut(o, "newPage", "Mod+N");
    expect(resolveBindings(back)).toMatchObject({ newPage: "Mod+N", tasks: null });
  });

  it("une seule action par raccourci choisi", () => {
    const o = assignShortcut(assignShortcut({}, "home", "Alt+1"), "tasks", "Alt+1");
    expect(resolveBindings(o)).toMatchObject({ home: null, tasks: "Alt+1" });
  });

  it("refuse les raccourcis inutilisables", () => {
    expect(comboProblem("K", "home")).toBe("modifier");
    expect(comboProblem("Shift+K", "home")).toBe("modifier");
    expect(comboProblem("F2", "home")).toBeNull();
    expect(comboProblem("Mod+C", "home")).toBe("reserved");
    expect(comboProblem("Mod+Alt+[", "global")).toBe("global");
  });

  it("ignore ce qui n'est pas valide sur le disque", () => {
    expect(normalizeShortcuts("x")).toEqual({});
    expect(normalizeShortcuts({ search: "Mod+K", newPage: null, home: "Alt+H", tasks: "Alt+H", ai: "Mod+C", graph: 3, zzz: "Alt+Z" })).toEqual({ newPage: null, home: "Alt+H" });
  });

  it("affichage et notation du système", () => {
    expect(comboKeys("Mod+Shift+ArrowUp")).toEqual(["Ctrl", "Maj", "↑"]);
    expect(toAccelerator("Mod+Alt+N")).toBe("CommandOrControl+Alt+N");
  });
});
