// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { PageMeta } from "../api/types";
import { useApp } from "./app";
import { moveTab, neighbour, newTab, readTabs, saveTabs } from "./tabs";

const page = (id: string, trashedAt: number | null = null) => ({ id, title: id, kind: "document", parentId: null, trashedAt }) as unknown as PageMeta;
const home = { kind: "home" } as const;
const at = (id: string) => ({ kind: "page", id }) as const;
const app = () => useApp.getState();

beforeEach(() => {
  localStorage.clear();
  const first = newTab(home);
  useApp.setState({ pages: ["a", "b", "c"].map((x) => page(x)), view: home, back: [], forward: [], tabs: [first], tab: first.id, side: null, pane: "main", narrow: false, focusMode: false });
});

describe("onglets", () => {
  it("chaque onglet garde sa page et son historique", () => {
    app().openPage("a");
    app().openTab(at("b"));
    expect(app().tabs).toHaveLength(2);
    expect(app().view).toEqual(at("b"));
    expect(app().back).toEqual([]);
    const [one, two] = app().tabs;
    app().selectTab(one.id);
    expect(app().view).toEqual(at("a"));
    app().goBack();
    expect(app().view).toEqual(home);
    app().selectTab(two.id);
    expect(app().view).toEqual(at("b"));
  });
  it("en arrière-plan, la page affichée ne bouge pas", () => {
    app().openPage("a");
    app().openTab(at("b"), true);
    expect(app().view).toEqual(at("a"));
    expect(app().tabs).toHaveLength(2);
  });
  it("fermer montre le voisin ; le dernier onglet reste", () => {
    app().openPage("a");
    app().openTab(at("b"));
    app().closeTab(app().tab);
    expect(app().view).toEqual(at("a"));
    app().closeTab(app().tab);
    expect(app().tabs).toHaveLength(1);
    expect(app().view).toEqual(at("a"));
  });
  it("rouvrir une page déjà dans un onglet y ramène", () => {
    app().openPage("a");
    app().openTab(at("b"));
    app().openTab(at("a"));
    expect(app().tabs).toHaveLength(2);
    expect(app().view).toEqual(at("a"));
  });
  it("ordre et voisin", () => {
    const [x, y, z] = [newTab(home), newTab(home), newTab(home)];
    expect(moveTab([x, y, z], z.id, x.id)).toEqual([z, x, y]);
    expect(moveTab([x, y, z], x.id, null)).toEqual([y, z, x]);
    expect(neighbour([x, y, z], y.id)).toBe(z);
    expect(neighbour([x, y], y.id)).toBe(x);
  });
  it("retrouvés au prochain lancement, sans les pages jetées", () => {
    const tabs = [newTab(at("a")), newTab(home), newTab(at("b")), newTab(at("c"))];
    saveTabs("v", tabs, tabs[2].id);
    const back = readTabs("v", [page("a"), page("b"), page("c", 1)])!;
    expect(back.tabs.map((x) => x.view)).toEqual([at("a"), at("b")]);
    expect(back.active).toBe(back.tabs[1].id);
    expect(readTabs("v", [page("a")])).toBeNull();
    saveTabs("v", tabs.slice(0, 2), tabs[0].id);
    expect(readTabs("v", [page("a"), page("b")])).toBeNull();
  });
});

describe("page à côté", () => {
  it("une page n'est jamais ouverte deux fois", () => {
    app().openPage("a");
    app().openSide("a");
    expect(app().side).toBeNull();
    app().openSide("b");
    expect(app()).toMatchObject({ side: { id: "b" }, pane: "side" });
    // Depuis la gauche, ouvrir la page de droite y amène le clavier.
    app().focusPane("main");
    app().openPage("b");
    expect(app()).toMatchObject({ view: at("a"), side: { id: "b" }, pane: "side" });
    // Et depuis la droite, celle de gauche.
    app().openPage("a");
    expect(app()).toMatchObject({ view: at("a"), side: { id: "b" }, pane: "main" });
  });
  it("un lien s'ouvre dans le volet où il est cliqué, avec son « Précédent »", () => {
    app().openPage("a");
    app().openSide("b");
    app().openPage("c");
    expect(app()).toMatchObject({ view: at("a"), side: { id: "c", back: ["b"] } });
    app().goBack();
    expect(app().side).toEqual({ id: "b", back: [] });
  });
  it("les autres écrans s'ouvrent à gauche", () => {
    app().openPage("a");
    app().openSide("b");
    app().setView({ kind: "tasks" });
    expect(app()).toMatchObject({ view: { kind: "tasks" }, side: { id: "b" }, pane: "main" });
  });
  it("fenêtre étroite : la page de droite s'efface, et s'ouvre à gauche si on la demande", () => {
    app().openPage("a");
    app().openSide("b");
    app().setNarrow(true);
    expect(app().pane).toBe("main");
    app().openPage("b");
    expect(app()).toMatchObject({ view: at("b"), side: null });
  });
  it("un onglet qui montre la page de droite la reprend", () => {
    app().openPage("a");
    app().openTab(at("b"), true);
    app().openSide("b");
    app().selectTab(app().tabs[1].id);
    expect(app()).toMatchObject({ view: at("b"), side: null });
  });
});
