import { describe, expect, it } from "vitest";
import { applyFrench } from "./FrenchTypography";

describe("typographie française", () => {
  it("guillemets ouvrants et fermants", () => {
    expect(applyFrench('Il dit "')).toBe("Il dit «\u00A0");
    expect(applyFrench('"')).toBe("«\u00A0");
    expect(applyFrench("«\u00A0bonjour\"")).toBe("«\u00A0bonjour\u00A0»");
  });
  it("tirets, points de suspension, chevrons", () => {
    expect(applyFrench("a --")).toBe("a —");
    expect(applyFrench("Alors...")).toBe("Alors…");
    expect(applyFrench("<<")).toBe("«\u00A0");
  });
  it("espaces avant la ponctuation double", () => {
    expect(applyFrench("Vraiment ?")).toBe("Vraiment\u202F?");
    expect(applyFrench("Note :")).toBe("Note\u00A0:");
    expect(applyFrench("Vraiment?")).toBeNull();
    expect(applyFrench("texte")).toBeNull();
  });
});
