// Demandes faites à l'assistant IA. Elles vivent ici, pas dans le panneau : changer de page, fermer
// le panneau ou réduire la fenêtre ne les interrompt pas. En mémoire seulement : rien n'est écrit
// dans le coffre, sauf les modifications demandées.
import type { Editor, JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { create } from "zustand";
import { api, errorMessage } from "../api";
import type { AiTask, PageMeta } from "../api/types";
import { applyEdits, parseReply, selectedBlocks, type PageEdit } from "../components/ai/pageEdits";
import { flush } from "../components/editor/autosave";
import { editPage, liveEditor, liveRename } from "../components/editor/livePages";
import { plural, t } from "../i18n";
import { useApp } from "./app";
import { useReadOnly } from "./readOnly";

/** Onglet du panneau d'où part la demande. */
export type AiTab = "chat" | "tools";
export type ToolAction = "summarize" | "rephrase" | "translate" | "continue" | "ask" | "askVault" | "mindmap";

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** Modifications faites dans la page. */
  applied?: number;
  note?: string;
  error?: string;
}

/** Dernier résultat des « Outils » pour une page. */
export interface ToolRun {
  action: ToolAction;
  question: string;
  language: string;
  /** Texte sélectionné au moment de la demande, et sa place. */
  selection: { from: number; to: number; text: string } | null;
  output: string;
  error: string | null;
}

export interface AiJob {
  id: string;
  pageId: string;
  tab: AiTab;
  /** `done` et `failed` : terminée sans avoir été vue. */
  status: "running" | "done" | "failed";
  stream: string;
}

interface AiStore {
  /** Une demande au plus par page et par onglet (voir [`jobKey`]). */
  jobs: Record<string, AiJob>;
  chats: Record<string, ChatMessage[]>;
  tools: Record<string, ToolRun>;
  /** Pages dont le panneau est ouvert, et sur quel onglet. */
  open: Record<string, AiTab>;
  /** Message dont les modifications peuvent encore être annulées, par page. */
  undoable: Record<string, number>;
  toggle: (pageId: string) => void;
  setTab: (pageId: string, tab: AiTab) => void;
  sendChat: (page: PageMeta, editor: Editor, text: string) => Promise<void>;
  runTool: (page: PageMeta, task: AiTask, run: Omit<ToolRun, "output" | "error">) => Promise<void>;
  stop: (key: string) => void;
  /** Ouvre la page et le panneau sur la demande. */
  show: (key: string) => void;
  dismiss: (key: string) => void;
  undo: (pageId: string) => void;
  clearChat: (pageId: string) => void;
}

export const jobKey = (pageId: string, tab: AiTab) => `${tab}:${pageId}`;

let seq = 0;
/** Demandes arrêtées : un morceau qui arrive encore veut dire que l'arrêt est passé trop tôt. */
const stopped = new Set<string>();
interface Undo {
  /** Éditeur où la modification a été faite, s'il était à l'écran. */
  editor: Editor | null;
  before: JSONContent;
  after: JSONContent;
  changed: boolean;
  title: { from: string; to: string } | null;
}
const undos = new Map<string, Undo>();

const omit = <T>(o: Record<string, T>, key: string): Record<string, T> => {
  if (!(key in o)) return o;
  const { [key]: _, ...rest } = o;
  return rest;
};

const findPage = (id: string) => useApp.getState().pages.find((p) => p.id === id);
const canChat = (p: PageMeta | undefined) => p?.kind === "document" && !p.isLocked;

const pageByTitle = (title: string) => {
  const p = useApp.getState().pages.find((p) => p.trashedAt === null && p.kind !== "folder" && p.title.toLowerCase() === title.toLowerCase());
  return p ? { id: p.id, title: p.title } : null;
};

/** La demande est-elle sous les yeux de l'utilisateur (page affichée, panneau ouvert, bon onglet) ? */
export function isShown(job: Pick<AiJob, "pageId" | "tab">, open = useAi.getState().open, view = useApp.getState().view): boolean {
  return view.kind === "page" && view.id === job.pageId && open[job.pageId] === job.tab;
}

/** Le document enregistré doit avoir les mêmes blocs que l'éditeur : c'est lui que Rust numérote. */
async function syncStored(pageId: string, doc: object) {
  await flush(pageId);
  const types = (d: unknown) => ((d as { content?: { type: string }[] })?.content ?? []).map((n) => n.type).join();
  const stored = await api.pageGetContent(pageId);
  if (types(stored.data) === types(doc)) return;
  // Page quittée entre-temps : le contenu enregistré est le plus récent, on ne l'écrase pas.
  if (!liveEditor(pageId)) throw new Error(t("La page vient de changer : renvoie ta demande."));
  await api.pageSaveContent(pageId, doc);
}

async function rename(pageId: string, title: string) {
  const live = liveRename(pageId);
  if (live) return live(title);
  await flush(`title:${pageId}`);
  useApp.getState().upsertPage(await api.pageRename(pageId, title));
}

/** Applique la réponse à la page d'où vient la demande, affichée ou non. */
async function applyReply(pageId: string, reply: ChatMessage, seen: PMNode, title: string, edits: PageEdit[], invalid: number, current: () => boolean) {
  const nothing = t("Rien n'a été modifié.");
  const page = findPage(pageId);
  if (!page || page.trashedAt !== null) return void (reply.note = `${t("La page est dans la corbeille ou supprimée.")} ${nothing}`);
  if (useReadOnly.getState().ids.includes(pageId)) return void (reply.note = t("Page en lecture seule : rien n'a été modifié."));
  let skipped = invalid;
  let applied = 0;
  let done = false;
  const undo: Undo = { editor: null, before: {}, after: {}, changed: false, title: null };
  await editPage(pageId, (editor) => {
    // L'attente a pu durer : arrêt demandé, page verrouillée ou passée en lecture seule entre-temps.
    if (!current() || findPage(pageId)?.isLocked || useReadOnly.getState().ids.includes(pageId)) return false;
    done = true;
    const before = editor.state.doc;
    const res = applyEdits(editor, seen, edits, pageByTitle);
    applied = res.applied;
    skipped += res.skipped;
    undo.editor = liveEditor(pageId) === editor ? editor : null;
    undo.before = before.toJSON() as JSONContent;
    undo.after = editor.state.doc.toJSON() as JSONContent;
    undo.changed = !editor.state.doc.eq(before);
    return undo.changed;
  });
  if (!done) return void (reply.note = t("Page en lecture seule : rien n'a été modifié."));
  const wanted = edits.filter((e) => e.op === "title").at(-1);
  if (wanted && current()) {
    // Titre changé par l'utilisateur pendant la réponse : le sien reste.
    if ((findPage(pageId)?.title ?? "") === title) {
      await rename(pageId, wanted.title);
      undo.title = { from: title, to: wanted.title };
      applied++;
    } else skipped++;
  }
  reply.applied = applied;
  if (skipped) reply.note = plural(skipped, "{0} modification n'a pas pu être appliquée.", "{0} modifications n'ont pas pu être appliquées.");
  if (applied) {
    undos.set(pageId, undo);
    useAi.setState((s) => ({ undoable: { ...s.undoable, [pageId]: reply.id } }));
  }
}

export const useAi = create<AiStore>((set, get) => {
  const addMessage = (pageId: string, m: ChatMessage) => set((s) => ({ chats: { ...s.chats, [pageId]: [...(s.chats[pageId] ?? []), m] } }));
  const start = (pageId: string, tab: AiTab): { key: string; id: string; current: () => boolean } | null => {
    const key = jobKey(pageId, tab);
    if (get().jobs[key]?.status === "running") return null;
    listenChunks();
    const id = `ai-${Date.now()}-${seq++}`;
    set((s) => ({ jobs: { ...s.jobs, [key]: { id, pageId, tab, status: "running", stream: "" } } }));
    return { key, id, current: () => get().jobs[key]?.id === id };
  };
  /** Fin d'une demande : elle disparaît si son résultat est à l'écran, sinon elle attend d'être vue. */
  const finish = (key: string, failed: boolean) =>
    set((s) => {
      const job = s.jobs[key];
      return { jobs: isShown(job, s.open) ? omit(s.jobs, key) : { ...s.jobs, [key]: { ...job, status: failed ? "failed" : "done", stream: "" } } };
    });

  return {
    jobs: {},
    chats: {},
    tools: {},
    open: {},
    undoable: {},

    toggle: (pageId) => set((s) => ({ open: s.open[pageId] ? omit(s.open, pageId) : { ...s.open, [pageId]: canChat(findPage(pageId)) ? "chat" : "tools" } })),
    setTab: (pageId, tab) => set((s) => ({ open: { ...s.open, [pageId]: tab } })),

    sendChat: async (page, editor, raw) => {
      const text = raw.trim();
      if (!text || editor.isDestroyed || !canChat(page)) return;
      const job = start(page.id, "chat");
      if (!job) return;
      const seen = editor.state.doc;
      const blocks = selectedBlocks(editor);
      const { from, to } = editor.state.selection;
      const selection = blocks ? seen.textBetween(from, to, "\n") : null;
      const title = findPage(page.id)?.title ?? "";
      const history = (get().chats[page.id] ?? [])
        .filter((m) => !m.error)
        .map((m) => ({ role: m.role, content: [m.text, m.applied ? `(${t("Page modifiée")})` : "", m.note ? `(${m.note})` : ""].filter(Boolean).join("\n") }));
      addMessage(page.id, { id: seq++, role: "user", text });
      const reply: ChatMessage = { id: seq++, role: "assistant", text: "" };
      try {
        await syncStored(page.id, seen.toJSON());
        if (!job.current()) return;
        const full = await api.aiRun(job.id, { task: { kind: "chat", messages: [...history, { role: "user", content: text }], blocks }, pageId: page.id, selection });
        if (!job.current()) return;
        const r = parseReply(full);
        reply.text = r.text;
        if (r.open) reply.note = t("La réponse a été coupée : rien n'a été modifié. Redemande en visant une partie de la page.");
        else if (r.edits.length || r.invalid) await applyReply(page.id, reply, seen, title, r.edits, r.invalid, job.current);
        if (!reply.text && !reply.applied && !reply.note) reply.error = t("Le modèle n'a rien répondu.");
      } catch (e) {
        reply.error = errorMessage(e);
      }
      // Arrêtée trop tard, une fois la page modifiée : on le dit quand même.
      if (reply.applied || job.current()) addMessage(page.id, reply);
      if (!job.current()) return;
      finish(job.key, !!reply.error);
    },

    runTool: async (page, task, run) => {
      const job = start(page.id, "tools");
      if (!job) return;
      const put = (r: Partial<ToolRun>) => set((s) => ({ tools: { ...s.tools, [page.id]: { ...run, output: "", error: null, ...r } } }));
      put({});
      let error: string | null = null;
      try {
        // Le texte de la page est relu depuis le coffre : enregistrer d'abord.
        await flush(page.id);
        if (!job.current()) return;
        const output = await api.aiRun(job.id, {
          task,
          pageId: task.kind === "askVault" ? null : page.id,
          selection: task.kind === "askVault" || task.kind === "mindmap" ? null : (run.selection?.text ?? null),
        });
        if (!job.current()) return;
        put({ output });
      } catch (e) {
        if (!job.current()) return;
        error = errorMessage(e);
        put({ output: get().jobs[job.key].stream, error });
      }
      finish(job.key, !!error);
    },

    stop: (key) => {
      const job = get().jobs[key];
      if (job?.status !== "running") return;
      stopped.add(job.id);
      void api.aiCancel(job.id).catch(() => {});
      set((s) => ({ jobs: omit(s.jobs, key) }));
      if (job.tab === "chat") addMessage(job.pageId, { id: seq++, role: "assistant", text: "", error: t("Réponse arrêtée.") });
      else set((s) => (s.tools[job.pageId] ? { tools: { ...s.tools, [job.pageId]: { ...s.tools[job.pageId], output: job.stream } } } : {}));
    },

    show: (key) => {
      const job = get().jobs[key];
      if (!job) return;
      get().setTab(job.pageId, job.tab);
      const { view, openPage } = useApp.getState();
      if (view.kind !== "page" || view.id !== job.pageId) openPage(job.pageId);
    },

    dismiss: (key) => set((s) => (s.jobs[key]?.status === "running" ? {} : { jobs: omit(s.jobs, key) })),

    undo: (pageId) => {
      const u = undos.get(pageId);
      const editor = liveEditor(pageId);
      const { toast } = useApp.getState();
      if (!u || !editor) return;
      if (!editor.isEditable || useReadOnly.getState().ids.includes(pageId)) return toast(t("Page en lecture seule : rien n'a été modifié."), "error");
      const { schema, doc } = editor.state;
      if (!doc.eq(schema.nodeFromJSON(u.after))) return toast(t("La page a changé depuis : utilise Ctrl Z ou l'historique des versions."), "error");
      if (u.changed) {
        if (u.editor === editor) editor.commands.undo();
        // Modification faite pendant que la page était fermée : cet éditeur ne l'a pas dans son historique.
        else editor.view.dispatch(editor.state.tr.replaceWith(0, doc.content.size, schema.nodeFromJSON(u.before).content));
      }
      if (u.title && findPage(pageId)?.title === u.title.to) void rename(pageId, u.title.from).catch(useApp.getState().fail);
      undos.delete(pageId);
      set((s) => {
        const target = s.undoable[pageId];
        const messages = (s.chats[pageId] ?? []).map((m) => (m.id === target ? { ...m, applied: 0, note: t("Modifications annulées.") } : m));
        return { chats: { ...s.chats, [pageId]: messages }, undoable: omit(s.undoable, pageId) };
      });
    },

    clearChat: (pageId) => {
      undos.delete(pageId);
      set((s) => ({ chats: omit(s.chats, pageId), undoable: omit(s.undoable, pageId) }));
    },
  };
});

let listening = false;
/** Texte reçu au fil de l'eau : une seule écoute pour toutes les demandes. */
function listenChunks() {
  if (listening || !("__TAURI_INTERNALS__" in window)) return;
  listening = true;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<{ requestId: string; delta: string }>("ai-chunk", ({ payload }) => {
      if (stopped.delete(payload.requestId)) void api.aiCancel(payload.requestId).catch(() => {});
      useAi.setState((s) => {
        const hit = Object.entries(s.jobs).find(([, j]) => j.id === payload.requestId && j.status === "running");
        return hit ? { jobs: { ...s.jobs, [hit[0]]: { ...hit[1], stream: hit[1].stream + payload.delta } } } : {};
      });
    }),
  );
}

/** Oublie tout ce qui concerne une page, après avoir arrêté ses demandes. */
function forget(pageId: string) {
  const { stop, clearChat } = useAi.getState();
  for (const tab of ["chat", "tools"] as const) stop(jobKey(pageId, tab));
  clearChat(pageId);
  useAi.setState((s) => ({ tools: omit(s.tools, pageId), jobs: omit(omit(s.jobs, jobKey(pageId, "chat")), jobKey(pageId, "tools")) }));
}

// Un résultat affiché est vu : sa demande n'a plus à être signalée.
useAi.subscribe((s) => {
  const seen = Object.keys(s.jobs).filter((k) => s.jobs[k].status !== "running" && isShown(s.jobs[k], s.open));
  if (seen.length) useAi.setState({ jobs: seen.reduce(omit, s.jobs) });
});

useApp.subscribe((s, prev) => {
  const ai = useAi.getState();
  // Autre coffre : les pages d'origine ne sont plus là pour recevoir les réponses.
  if (s.vault?.id !== prev.vault?.id || s.vault?.path !== prev.vault?.path) {
    Object.keys(ai.jobs).forEach(ai.stop);
    undos.clear();
    useAi.setState({ jobs: {}, chats: {}, tools: {}, open: {}, undoable: {} });
    return;
  }
  if (s.pages !== prev.pages) {
    // Page verrouillée : ni réponse appliquée, ni extrait gardé en clair.
    const known = new Set([...Object.keys(ai.chats), ...Object.keys(ai.tools), ...Object.values(ai.jobs).map((j) => j.pageId)]);
    if (known.size) for (const p of s.pages) if (p.isLocked && known.has(p.id) && prev.pages.some((o) => o.id === p.id && !o.isLocked)) forget(p.id);
  }
  if (s.view !== prev.view) {
    // Le panneau se referme avec la page, sauf s'il a encore quelque chose à montrer.
    const left = prev.view.kind === "page" ? prev.view.id : null;
    const busy = left && Object.values(ai.jobs).some((j) => j.pageId === left);
    if (left && !busy && !(s.view.kind === "page" && s.view.id === left)) useAi.setState((a) => ({ open: omit(a.open, left) }));
    // Réévalue ce qui vient d'être affiché.
    else useAi.setState((a) => ({ jobs: a.jobs }));
  }
});
