import { afterEach, describe, expect, it, vi } from "vitest";
import { flushAll, schedule } from "./autosave";

afterEach(() => vi.useRealTimers());

describe("autosave", () => {
  it("regroupe les modifications rapprochées en un seul envoi", async () => {
    vi.useFakeTimers();
    const run = vi.fn(async () => {});
    schedule("p", run, 500);
    schedule("p", run, 500);
    schedule("p", run, 500);
    await vi.advanceTimersByTimeAsync(600);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("flushAll envoie immédiatement la dernière version", async () => {
    const calls: string[] = [];
    schedule("a", async () => void calls.push("v1"), 10_000);
    schedule("a", async () => void calls.push("v2"), 10_000);
    await flushAll();
    expect(calls).toEqual(["v2"]);
  });
});
