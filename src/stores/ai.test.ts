// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageMeta } from "../api/types";

vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {} }));

const stored = new Map<string, object>();
const saves: string[] = [];
let answer: { resolve: (s: string) => void; reject: (e: unknown) => void };
const api = {
  pageGetContent: async (id: string) => {
    if (!stored.has(id)) throw "introuvable";
    return { data: structuredClone(stored.get(id)) };
  },
  pageSaveContent: async (id: string, doc: object) => {
    saves.push(id);
    stored.set(id, structuredClone(doc));
  },
  pageRename: async (id: string, title: string) => ({ ...page(id), title }),
  aiRun: vi.fn((..._: unknown[]) => new Promise<string>((resolve, reject) => (answer = { resolve, reject }))),
  aiCancel: vi.fn(async (_: string) => {}),
  aiChatSet: vi.fn(async (_id: string, _data: unknown) => {}),
  aiPages: vi.fn(async (..._: unknown[]): Promise<string[]> => []),
};
vi.mock("../api", () => ({ api, errorMessage: (e: unknown) => String(e), fileUrl: (id: string) => id }));

const { useApp } = await import("./app");
const { useAi } = await import("./ai");
const { useReadOnly } = await import("./readOnly");
const { buildExtensions } = await import("../components/editor/extensions");
const { docToMarkdown, markdownToDoc } = await import("../components/editor/markdown");
const { openContent, registerEditor } = await import("../components/editor/livePages");

const page = (id: string, extra: Partial<PageMeta> = {}) => ({ id, title: "Voyage", kind: "document", isLocked: false, trashedAt: null, parentId: null, ...extra }) as PageMeta;
const md = (id: string) => docToMarkdown(stored.get(id) as never).trim();
const chat = () => useAi.getState().chats.a ?? [];
const KEY = "a";
const cleanups: (() => void)[] = [];

/** Affiche la page `id`, comme le fait l'éditeur. */
function show(id: string) {
  const editor = new Editor({ extensions: buildExtensions(), content: stored.get(id) });
  const off = registerEditor(id, editor);
  useApp.setState({ view: { kind: "page", id } });
  const leave = () => {
    off();
    editor.destroy();
  };
  cleanups.push(leave);
  return { editor, leave };
}
/** Envoie une demande depuis la page « a » et attend que le modèle soit appelé. */
async function ask() {
  const live = show("a");
  api.aiRun.mockClear();
  const done = useAi.getState().send(page("a"), live.editor, "Fais-le");
  await vi.waitFor(() => expect(api.aiRun).toHaveBeenCalled());
  return { ...live, done };
}
const leaveTo = (live: { leave: () => void }) => {
  live.leave();
  useApp.setState({ view: { kind: "page", id: "b" } });
};

beforeEach(() => {
  stored.clear();
  saves.length = 0;
  stored.set("a", markdownToDoc("un\n\ndeux"));
  stored.set("b", markdownToDoc("autre page"));
  useApp.setState({ vault: { id: "v", path: "/v" } as never, pages: [page("a"), page("b", { title: "Autre" })], view: { kind: "home" } });
  useAi.setState({ jobs: {}, chats: {}, scopes: {}, open: { a: true }, undoable: {} });
  useReadOnly.setState({ ids: [] });
});
afterEach(() => cleanups.splice(0).forEach((f) => f()));

const EDIT = 'Fait.<edit op="replace" block="1">UN</edit>';

describe("IA en arrière-plan", () => {
  it("page quittée : la réponse modifie la page d'origine, et elle seule", async () => {
    const live = await ask();
    leaveTo(live);
    expect(useAi.getState().jobs[KEY].status).toBe("running");
    answer.resolve(EDIT + '<edit op="title">Voyage à Rome</edit>');
    await live.done;
    expect(api.aiCancel).not.toHaveBeenCalled();
    expect(md("a")).toBe("UN\n\ndeux");
    expect(md("b")).toBe("autre page");
    expect(useApp.getState().pages[0].title).toBe("Voyage à Rome");
    expect(chat().at(-1)).toMatchObject({ text: "Fait.", applied: 2 });
    // Signalée jusqu'à ce que la réponse soit affichée.
    expect(useAi.getState().jobs[KEY].status).toBe("done");
    useAi.getState().show(KEY);
    expect(useApp.getState().view).toEqual({ kind: "page", id: "a" });
    expect(useAi.getState().jobs[KEY]).toBeUndefined();
  });

  it("garde ce qui a été écrit entre-temps", async () => {
    const live = await ask();
    leaveTo(live);
    stored.set("a", markdownToDoc("un, revu\n\nnouveau\n\ndeux"));
    useApp.getState().upsertPage(page("a", { title: "Mon titre" }));
    answer.resolve(EDIT + '<edit op="replace" block="2">DEUX</edit><edit op="title">Autre titre</edit>');
    await live.done;
    expect(md("a")).toBe("un, revu\n\nnouveau\n\nDEUX");
    expect(useApp.getState().pages[0].title).toBe("Mon titre");
    expect(chat().at(-1)).toMatchObject({ applied: 1, note: "2 modifications n'ont pas pu être appliquées." });
  });

  it("page rouverte pendant la réponse : modifie l'éditeur affiché, Annuler rétablit", async () => {
    const live = await ask();
    leaveTo(live);
    const again = show("a");
    answer.resolve(EDIT);
    await live.done;
    expect(again.editor.state.doc.firstChild!.textContent).toBe("UN");
    expect(saves).toEqual([]);
    await useAi.getState().undo("a");
    expect(again.editor.state.doc.firstChild!.textContent).toBe("un");
  });

  it("Annuler marche aussi quand la page était fermée", async () => {
    const live = await ask();
    leaveTo(live);
    answer.resolve(EDIT);
    await live.done;
    const again = show("a");
    await useAi.getState().undo("a");
    expect(docToMarkdown(again.editor.getJSON()).trim()).toBe("un\n\ndeux");
    expect(chat().at(-1)?.note).toBe("Modifications annulées.");
  });

  it("page en train de s'ouvrir : attend l'éditeur au lieu d'écrire dessous", async () => {
    const live = await ask();
    leaveTo(live);
    const o = openContent("a", () => api.pageGetContent("a"));
    await o.content;
    answer.resolve(EDIT);
    await new Promise((r) => setTimeout(r, 10));
    expect(saves).toEqual([]);
    const again = show("a");
    await live.done;
    expect(again.editor.state.doc.firstChild!.textContent).toBe("UN");
  });

  it("arrêtée : rien n'est appliqué, même si la réponse arrive", async () => {
    const live = await ask();
    leaveTo(live);
    useAi.getState().stop(KEY);
    expect(api.aiCancel).toHaveBeenCalledTimes(1);
    answer.resolve(EDIT);
    await live.done;
    expect(md("a")).toBe("un\n\ndeux");
    expect(chat().map((m) => m.error)).toEqual([undefined, "Réponse arrêtée."]);
    api.aiCancel.mockClear();
  });

  it("page verrouillée entre-temps : demande arrêtée, conversation oubliée", async () => {
    const live = await ask();
    leaveTo(live);
    api.aiChatSet.mockClear();
    useApp.getState().upsertPage(page("a", { isLocked: true }));
    expect(api.aiCancel).toHaveBeenCalledTimes(1);
    answer.resolve(EDIT);
    await live.done;
    // Rien de la conversation ne s'écrit à côté d'une page désormais verrouillée.
    expect(api.aiChatSet).not.toHaveBeenCalled();
    expect(saves).toEqual([]);
    expect(useAi.getState().chats.a).toBeUndefined();
    expect(useAi.getState().jobs).toEqual({});
    api.aiCancel.mockClear();
  });

  it("lecture seule, corbeille ou autre coffre : la page ne bouge pas", async () => {
    let live = await ask();
    leaveTo(live);
    useReadOnly.setState({ ids: ["a"] });
    answer.resolve(EDIT);
    await live.done;
    expect(chat().at(-1)?.note).toContain("lecture seule");
    useReadOnly.setState({ ids: [] });

    live = await ask();
    leaveTo(live);
    useApp.getState().upsertPage(page("a", { trashedAt: 1 }));
    answer.resolve(EDIT);
    await live.done;
    expect(chat().at(-1)?.note).toContain("corbeille");
    useApp.getState().upsertPage(page("a"));

    live = await ask();
    live.leave();
    useApp.setState({ vault: { id: "w", path: "/w" } as never, pages: [], view: { kind: "home" } });
    answer.resolve(EDIT);
    await live.done;
    expect(useAi.getState().jobs).toEqual({});
    expect(saves).toEqual([]);
    api.aiCancel.mockClear();
  });

  it("échec : signalé, et une erreur n'arrête pas les autres demandes", async () => {
    const live = await ask();
    leaveTo(live);
    answer.reject("Ollama ne répond pas");
    await live.done;
    expect(useAi.getState().jobs[KEY].status).toBe("failed");
    expect(chat().at(-1)?.error).toBe("Ollama ne répond pas");
  });

  it("tout le carnet : modifie la page visée par son numéro, et Annuler la rétablit même fermée", async () => {
    api.aiRun.mockClear();
    api.aiPages.mockResolvedValueOnce(["a", "b", "disparue"]);
    const { editor } = show("a");
    useAi.getState().setScope("a", "vault");
    const done = useAi.getState().send(page("a"), editor, "Corrige l'autre page");
    await vi.waitFor(() => expect(api.aiRun).toHaveBeenCalled());
    expect(api.aiRun.mock.calls[0][1]).toMatchObject({ scope: "vault", pages: ["a", "b"], blocks: null, selection: null });
    answer.resolve('Fait.<edit op="replace" page="2" block="1">AUTRE</edit><edit op="replace" block="1">sans numéro</edit><edit op="replace" page="9" block="1">x</edit>');
    await done;
    expect(md("b")).toBe("AUTRE");
    expect(md("a")).toBe("un\n\ndeux");
    expect(chat().at(-1)).toMatchObject({ applied: 1, changed: ["b"], note: "2 modifications n'ont pas pu être appliquées." });
    await useAi.getState().undo("a");
    expect(md("b")).toBe("autre page");
    expect(chat().at(-1)).toMatchObject({ applied: 0, note: "Modifications annulées." });
  });

  it("page verrouillée : seul le reste du carnet est utilisable", async () => {
    api.aiRun.mockClear();
    api.aiPages.mockResolvedValueOnce(["a", "b"]);
    useApp.setState({ pages: [page("a", { isLocked: true }), page("b")] });
    const done = useAi.getState().send(page("a", { isLocked: true }), null, "Une question");
    await vi.waitFor(() => expect(api.aiRun).toHaveBeenCalled());
    expect(api.aiRun.mock.calls[0][1]).toMatchObject({ scope: "vault", pages: ["b"] });
    answer.resolve("Réponse.");
    await done;
  });
});
