// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseGoal, useWordGoals } from "./wordGoals";

describe("wordGoals", () => {
  it("lit un nombre saisi librement", () => {
    expect(parseGoal("1 500")).toBe(1500);
    expect(parseGoal("800 mots")).toBe(800);
    expect(parseGoal("0")).toBeNull();
    expect(parseGoal("beaucoup")).toBeNull();
  });
  it("enregistre et retire un objectif", () => {
    useWordGoals.getState().setGoal("p1", 500);
    expect(JSON.parse(localStorage.getItem("carnet.wordGoals")!)).toEqual({ p1: 500 });
    useWordGoals.getState().setGoal("p1", null);
    expect(useWordGoals.getState().goals).toEqual({});
  });
});
