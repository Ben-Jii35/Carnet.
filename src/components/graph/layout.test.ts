import { describe, expect, it } from "vitest";
import { buildGraph, initNodes, neighbors, step } from "./layout";

const pages = [
  { id: "a", parentId: null },
  { id: "b", parentId: "a" },
  { id: "c", parentId: null },
  { id: "d", parentId: null },
];

describe("graphe", () => {
  it("dédoublonne les liens et ignore les pages inconnues", () => {
    const g = buildGraph({ pages, links: [["a", "c"], ["c", "a"], ["a", "zz"], ["a", "a"]], hierarchy: false, orphans: false });
    expect(g.edges).toHaveLength(1);
    expect(g.ids).toEqual(["a", "c"]);
  });

  it("ajoute la hiérarchie et les orphelines sur demande", () => {
    const g = buildGraph({ pages, links: [["a", "c"]], hierarchy: true, orphans: true });
    expect(g.edges.map((e) => e.kind)).toEqual(["link", "child"]);
    expect(g.ids).toHaveLength(4);
    expect(neighbors("a", g.edges)).toEqual(new Set(["a", "b", "c"]));
  });

  it("la simulation converge et reste déterministe", () => {
    const g = buildGraph({ pages, links: [["a", "c"], ["c", "d"]], hierarchy: true, orphans: true });
    const run = () => {
      const n = initNodes(g.ids, g.edges);
      let e = Infinity;
      let alpha = 1;
      for (let i = 0; i < 600; i++) {
        e = step(n, g.edges, alpha);
        alpha = Math.max(0.05, alpha * 0.985);
      }
      return { n, e };
    };
    const r1 = run();
    const r2 = run();
    expect(r1.e).toBeLessThan(0.01);
    expect(r1.n.get("a")!.x).toBeCloseTo(r2.n.get("a")!.x);
    expect(r1.n.get("a")!.degree).toBe(2);
  });
});

describe("répulsion approchée (gros graphes)", () => {
  it("Barnes-Hut reste proche du calcul exact", async () => {
    const { initNodes, repulseExact, repulseBarnesHut } = await import("./layout");
    const ids = Array.from({ length: 600 }, (_, i) => `p${i}`);
    const a = [...initNodes(ids, []).values()];
    const b = a.map((n) => ({ ...n }));
    repulseExact(a, 7000);
    repulseBarnesHut(b, 7000);
    let err = 0;
    let norm = 0;
    a.forEach((n, i) => {
      err += Math.hypot(n.vx - b[i].vx, n.vy - b[i].vy);
      norm += Math.hypot(n.vx, n.vy);
    });
    expect(err / norm).toBeLessThan(0.15);
  });
  it("5 000 pages : un pas en moins de 300 ms", async () => {
    const { initNodes, step } = await import("./layout");
    const ids = Array.from({ length: 5000 }, (_, i) => `p${i}`);
    const edges = ids.slice(1).map((id, i) => ({ source: ids[Math.floor(i / 3)], target: id, kind: "link" as const }));
    const nodes = initNodes(ids, edges);
    const t = performance.now();
    for (let i = 0; i < 3; i++) step(nodes, edges);
    expect((performance.now() - t) / 3).toBeLessThan(300);
    expect([...nodes.values()].every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
  });
});
