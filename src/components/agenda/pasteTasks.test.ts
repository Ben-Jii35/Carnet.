// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { pastedTaskLines } from "./TasksView";

describe("liste collée dans les tâches", () => {
  it("retire puces et cases", () => {
    expect(pastedTaskLines("- [ ] Lait\n- [x] Pain demain\n* Œufs\n1. Café !!\n\n• Thé")).toEqual(["Lait", "Pain demain", "Œufs", "Café !!", "Thé"]);
    expect(pastedTaskLines("Une seule")).toEqual(["Une seule"]);
  });
});
