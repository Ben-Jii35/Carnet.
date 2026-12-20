// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { useReadOnly } from "./readOnly";

describe("lecture seule", () => {
  it("bascule et persiste", () => {
    useReadOnly.getState().toggle("p1");
    expect(useReadOnly.getState().ids).toEqual(["p1"]);
    expect(JSON.parse(localStorage.getItem("carnet.readOnly")!)).toEqual(["p1"]);
    useReadOnly.getState().toggle("p1");
    expect(useReadOnly.getState().ids).toEqual([]);
  });
});
