import { describe, expect, it } from "vitest";
import {
  addChild,
  addSibling,
  find,
  fromTiptapDoc,
  layout,
  moveNode,
  normalize,
  parentOf,
  parseOutline,
  removeNode,
  toMarkdownList,
  toSvg,
  toTiptapDoc,
  updateNode,
  type MindDoc,
} from "./model";

const sample = (): MindDoc =>
  normalize({
    root: {
      id: "root",
      text: "Projet",
      children: [
        { id: "a", text: "Budget", children: [{ id: "a1", text: "Devis", children: [] }] },
        { id: "b", text: "Équipe", children: [] },
        { id: "c", text: "Planning", children: [] },
      ],
    },
  });

describe("carte mentale : opérations", () => {
  it("normalise un contenu vide ou abîmé", () => {
    const d = normalize(null);
    expect(d.root.id).toBe("root");
    expect(d.root.children).toEqual([]);
    expect(normalize({ root: { text: 3, children: [{}] } }).root.children[0].id).toBeTruthy();
  });

  it("ajoute enfant et sœur sans muter l'original", () => {
    const d = sample();
    const r = addChild(d, "a", "Factures");
    expect(find(r.doc.root, "a")!.children.map((c) => c.text)).toEqual(["Devis", "Factures"]);
    expect(find(d.root, "a")!.children).toHaveLength(1);
    const s = addSibling(r.doc, "a");
    expect(s.doc.root.children.map((c) => c.id)[1]).toBe(s.id);
  });

  it("supprime une branche et sélectionne la voisine", () => {
    const r = removeNode(sample(), "b");
    expect(r.doc.root.children.map((c) => c.id)).toEqual(["a", "c"]);
    expect(r.select).toBe("c");
    expect(removeNode(sample(), "root").doc.root.children).toHaveLength(3);
  });

  it("déplace un nœud, refuse de le mettre dans sa propre branche", () => {
    const d = sample();
    const m = moveNode(d, "c", "a", 0);
    expect(find(m.root, "a")!.children.map((c) => c.id)).toEqual(["c", "a1"]);
    expect(parentOf(m.root, "c")!.id).toBe("a");
    expect(moveNode(d, "a", "a1")).toBe(d);
    // Réordonner chez le même parent.
    expect(moveNode(d, "a", "root", 3).root.children.map((c) => c.id)).toEqual(["b", "c", "a"]);
  });

  it("replie une branche : ses enfants ne sont plus placés", () => {
    const d = updateNode(sample(), "a", { collapsed: true });
    const l = layout(d.root);
    expect(l.nodes.has("a1")).toBe(false);
    expect(l.nodes.has("a")).toBe(true);
    expect(updateNode(d, "a", { collapsed: undefined }).root.children[0].collapsed).toBeUndefined();
  });
});

describe("carte mentale : mise en page", () => {
  it("équilibre les branches à droite et à gauche sans chevauchement", () => {
    const l = layout(sample().root);
    expect(l.nodes.get("a")!.side).toBe("right");
    expect(l.nodes.get("b")!.side).toBe("right");
    expect(l.nodes.get("c")!.side).toBe("left");
    expect(l.nodes.get("c")!.x + l.nodes.get("c")!.w).toBeLessThan(l.nodes.get("root")!.x);
    const right = [...l.nodes.values()].filter((n) => n.depth === 1 && n.side === "right").sort((x, y) => x.y - y.y);
    expect(right[0].y + right[0].h).toBeLessThanOrEqual(right[1].y);
    expect(l.edges).toHaveLength(4);
  });
});

describe("carte mentale : conversions", () => {
  it("lit un plan à puces ou indenté", () => {
    const t = parseOutline("- Un\n  - Un.1\n  - Un.2\n- Deux\n\tDeux.1\n1. Trois");
    expect(t.map((n) => n.text)).toEqual(["Un", "Deux", "Trois"]);
    expect(t[0].children.map((n) => n.text)).toEqual(["Un.1", "Un.2"]);
    expect(t[1].children[0].text).toBe("Deux.1");
  });

  it("aller-retour liste à puces ↔ carte", () => {
    const d = sample();
    const doc = toTiptapDoc(d.root);
    const back = fromTiptapDoc(doc, "Projet");
    expect(toMarkdownList(back.root)).toBe(toMarkdownList(d.root));
    expect(toMarkdownList(d.root)).toBe("- Budget\n  - Devis\n- Équipe\n- Planning");
  });

  it("les titres structurent la carte", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Objectifs" }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Lancer" }] }] }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Détails" }] },
        { type: "paragraph", content: [{ type: "text", text: "Note" }] },
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Risques" }] },
      ],
    };
    const m = fromTiptapDoc(doc, "Plan");
    expect(toMarkdownList(m.root)).toBe("- Objectifs\n  - Lancer\n  - Détails\n    - Note\n- Risques");
  });

  it("export SVG échappe le texte", () => {
    const d = updateNode(sample(), "b", { text: "R&D <x>" });
    const svg = toSvg(d, layout(d.root));
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("R&amp;D &lt;x&gt;");
  });
});
