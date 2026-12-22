import { afterEach, describe, expect, it, vi } from "vitest";
import { dropUnsaved, flush, flushAll, saveState, schedule, scheduleDoc, unsavedDoc } from "./autosave";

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
  it("flush attend un envoi déjà parti", async () => {
    let end = () => {};
    let done = false;
    schedule("b", () => new Promise<void>((r) => (end = r)).then(() => void (done = true)), 10_000);
    void flush("b");
    const again = flush("b");
    end();
    await again;
    expect(done).toBe(true);
  });
});

describe("enregistrement qui échoue", () => {
  it("garde le contenu, le dit, et réessaie tout seul", async () => {
    vi.useFakeTimers();
    let broken = true;
    const saved: unknown[] = [];
    const read = vi.fn(() => "texte");
    scheduleDoc("e", read, async (d) => {
      if (broken) throw "disque plein";
      saved.push(d);
    });
    await vi.advanceTimersByTimeAsync(600);
    expect(saveState()).toBe("failed");
    expect(unsavedDoc("e")).toBe("texte");
    await expect(flush("e")).rejects.toBe("disque plein");
    broken = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(saved).toEqual(["texte"]);
    expect(saveState()).toBe("saved");
    expect(unsavedDoc("e")).toBeUndefined();
    // Lu une seule fois : l'éditeur peut avoir été fermé entre-temps.
    expect(read).toHaveBeenCalledTimes(1);
  });
  it("un vieil envoi qui échoue ne revient pas après un plus récent", async () => {
    vi.useFakeTimers();
    let reject = (_: unknown) => {};
    const saved: string[] = [];
    schedule("f", () => new Promise((_, r) => (reject = r)));
    await vi.advanceTimersByTimeAsync(600);
    schedule("f", async () => void saved.push("v2"));
    await vi.advanceTimersByTimeAsync(600);
    reject("trop tard");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(saved).toEqual(["v2"]);
    expect(saveState()).toBe("saved");
  });
  it("abandonner n'essaie plus", async () => {
    vi.useFakeTimers();
    const run = vi.fn(async () => Promise.reject("non"));
    schedule("g", run);
    await vi.advanceTimersByTimeAsync(600);
    dropUnsaved();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(run).toHaveBeenCalledTimes(1);
    expect(saveState()).toBe("saved");
  });
});
