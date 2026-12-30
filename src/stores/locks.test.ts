import { describe, expect, it } from "vitest";
import type { PageMeta } from "../api/types";
import { inLockedBox, isOpen, NOTES_LOCK } from "./locks";

const page = (id: string, parentId: string | null, more: Partial<PageMeta> = {}) => ({ id, parentId, kind: "document", isLocked: false, sharedLock: false, ...more }) as PageMeta;

describe("mot de passe commun", () => {
  it("ouvre d'un coup les pages qu'il protège, pas celles qui ont le leur", () => {
    const shared = page("a", null, { isLocked: true, sharedLock: true });
    const own = page("b", null, { isLocked: true });
    expect([shared, own, page("c", null)].map((p) => isOpen(p, new Set()))).toEqual([false, false, true]);
    expect([shared, own].map((p) => isOpen(p, new Set([NOTES_LOCK])))).toEqual([true, false]);
    expect([shared, own].map((p) => isOpen(p, new Set(["a", "b"])))).toEqual([false, true]);
  });

  it("reconnaît ce qui se trouve dans un dossier ou une base verrouillés", () => {
    const box = { isLocked: true, sharedLock: true };
    const pages = [page("f", null, { ...box, kind: "folder" }), page("s", "f", { ...box, kind: "folder" }), page("p", "s", box), page("seule", null, box), page("sous", "seule")];
    expect(["f", "p", "seule", "sous", null, "absente"].map((id) => inLockedBox(pages, id))).toEqual([true, true, false, false, false, false]);
  });
});
