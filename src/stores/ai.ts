// Demandes faites à l'assistant IA. Elles vivent ici, pas dans le panneau : changer de page, fermer
// le panneau ou réduire la fenêtre ne les interrompt pas. Les conversations sont gardées dans le coffre
// (réglage `aiMemory`), sauf celles d'une page verrouillée.
import type { Editor } from "@tiptap/core";
import { create } from "zustand";
import { api, errorMessage } from "../api";
import type { AiScope, PageMeta } from "../api/types";
import { selectedBlocks } from "../components/ai/pageEdits";
import { parseReply, type Tag } from "../components/ai/reply";
import { createPage, openTarget, titleOf, type Target } from "../components/ai/targets";
import { flush } from "../components/editor/autosave";
import { liveRename } from "../components/editor/livePages";
import { plural, t } from "../i18n";
import { currentPage, onScreen, useApp } from "./app";
import { usePrefs } from "./prefs";
import { useReadOnly } from "./readOnly";

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** Portée de la demande, si ce n'est pas la page affichée. */
  scope?: AiScope;
  /** Modifications faites. */
  applied?: number;
  /** Autres pages que celle de la conversation, modifiées ou créées. */
  changed?: string[];
  created?: string[];
  note?: string;
  error?: string;
}

export interface AiJob {
  id: string;
  pageId: string;
  /** `done` et `failed` : terminée sans avoir été vue. */
  status: "running" | "done" | "failed";
  stream: string;
}

interface AiStore {
  /** Une demande au plus par page : celle où se tient la conversation. */
  jobs: Record<string, AiJob>;
  chats: Record<string, ChatMessage[]>;
  /** Portée choisie dans chaque conversation ; absente : la page. */
  scopes: Record<string, AiScope>;
  /** Pages dont le panneau est ouvert. */
  open: Record<string, true>;
  /** Message dont les modifications peuvent encore être annulées, par page. */
  undoable: Record<string, number>;
  toggle: (pageId: string) => void;
  setScope: (pageId: string, scope: AiScope) => void;
  send: (page: PageMeta, editor: Editor | null, text: string) => Promise<void>;
  stop: (pageId: string) => void;
  /** Ouvre la page et le panneau sur la demande. */
  show: (pageId: string) => void;
  dismiss: (pageId: string) => void;
  undo: (pageId: string) => Promise<void>;
  clearChat: (pageId: string) => void;
}

let seq = 0;
/** Demandes arrêtées : un morceau qui arrive encore veut dire que l'arrêt est passé trop tôt. */
const stopped = new Set<string>();
/** Une étape par page touchée ; `false` si la page a changé depuis. */
const undos = new Map<string, (() => Promise<boolean>)[]>();

const omit = <T>(o: Record<string, T>, key: string): Record<string, T> => {
  if (!(key in o)) return o;
  const { [key]: _, ...rest } = o;
  return rest;
};

const findPage = (id: string) => useApp.getState().pages.find((p) => p.id === id);
/** Une page verrouillée ou un dossier ne sont jamais donnés à l'IA : la conversation porte alors sur le carnet. */
export const canUsePage = (p: PageMeta | undefined) => !!p && p.kind !== "folder" && !p.isLocked;
export const scopeOf = (page: PageMeta, scopes = useAi.getState().scopes): AiScope => {
  const scope = scopes[page.id] ?? "page";
  return scope === "page" && !canUsePage(page) ? "vault" : scope;
};

/** La demande est-elle sous les yeux de l'utilisateur (page affichée, panneau ouvert) ? */
export function isShown(job: Pick<AiJob, "pageId">, open = useAi.getState().open, view = useApp.getState().view): boolean {
  return onScreen(job.pageId, { ...useApp.getState(), view }) && !!open[job.pageId];
}

async function rename(pageId: string, title: string) {
  const live = liveRename(pageId);
  if (live) return live(title);
  await flush(`title:${pageId}`);
  useApp.getState().upsertPage(await api.pageRename(pageId, title));
}

/** Bases affichées dans une page de texte : elles font partie de ce que l'utilisateur voit. */
function shownDatabases(editor: Editor | null): string[] {
  const ids = new Set<string>();
  if (editor && !editor.isDestroyed) editor.state.doc.descendants((n) => void (n.type.name === "databaseBlock" && ids.add(String(n.attrs.pageId))));
  return [...ids];
}

/** Pages données au modèle, dans l'ordre des numéros qu'il verra. */
async function pagesFor(scope: AiScope, page: PageMeta, editor: Editor | null, query: string): Promise<PageMeta[]> {
  const ids =
    scope === "vault"
      ? await api.aiPages(query, page.id)
      : canUsePage(page)
        ? [page.id, ...(scope === "page" ? shownDatabases(editor) : [])]
        : [];
  return ids.map(findPage).filter((p): p is PageMeta => canUsePage(p) && p!.trashedAt === null);
}

/** Où ranger une nouvelle page : sous la page de texte affichée, à côté d'une autre, à la racine pour le carnet. */
function parentFor(scope: AiScope, page: PageMeta): string | null {
  if (scope === "vault") return null;
  const parent = page.kind === "document" && !page.isLocked && !page.isTemplate && !page.trashedAt ? page.id : page.parentId;
  return parent && canUseParent(parent) ? parent : null;
}
const canUseParent = (id: string) => {
  const p = findPage(id);
  return !!p && !p.isLocked && p.kind !== "database" && p.trashedAt === null;
};

/** Applique les balises de la réponse aux pages d'où elles viennent, affichées ou non. */
async function applyReply(conversation: PageMeta, scope: AiScope, reply: ChatMessage, targets: { target: Target; title: string }[], tags: Tag[], current: () => boolean) {
  const steps: (() => Promise<boolean>)[] = [];
  const notes = new Set<string>();
  let applied = 0;
  let skipped = 0;
  const groups = new Map<number, Tag[]>();
  const creations: Tag[] = [];
  for (const tag of tags) {
    if (tag.attrs.op === "create") creations.push(tag);
    else {
      // Sans numéro, c'est la seule page possible, ou celle qui est affichée.
      const n = tag.attrs.page === undefined ? (scope === "vault" && targets.length > 1 ? 0 : 1) : Number(tag.attrs.page);
      // « Nouvelle page » : la page affichée n'est qu'une source.
      if (scope !== "new" && targets[n - 1]) groups.set(n, [...(groups.get(n) ?? []), tag]);
      else skipped++;
    }
  }
  for (const [n, list] of groups) {
    const { target, title } = targets[n - 1];
    const { id } = target.page;
    const readOnly = () => useReadOnly.getState().ids.includes(id);
    const page = findPage(id);
    if (!page || page.trashedAt !== null) {
      notes.add(`${t("La page est dans la corbeille ou supprimée.")} ${t("Rien n'a été modifié.")}`);
      continue;
    }
    // L'attente a pu durer : arrêt demandé, page verrouillée ou passée en lecture seule entre-temps.
    const allowed = () => current() && !findPage(id)?.isLocked && !readOnly();
    if (!current()) break;
    const renames = list.filter((x) => x.attrs.op === "title");
    const edits = list.filter((x) => x.attrs.op !== "title");
    let count = 0;
    if (edits.length || !allowed()) {
      const out = allowed() ? await target.apply(edits, allowed) : null;
      if (!out) {
        notes.add(t("Page en lecture seule : rien n'a été modifié."));
        continue;
      }
      count += out.applied;
      skipped += out.skipped;
      out.problems?.forEach((p) => notes.add(p));
      if (out.undo) steps.push(out.undo);
    }
    const wanted = renames.at(-1)?.body.replace(/\s+/g, " ").trim();
    if (wanted && allowed()) {
      // Titre changé par l'utilisateur pendant la réponse : le sien reste.
      if ((findPage(id)?.title ?? "") === title) {
        await rename(id, wanted);
        steps.push(async () => {
          if (findPage(id)?.title === wanted) await rename(id, title);
          return true;
        });
        count++;
      } else skipped++;
    } else if (renames.length) skipped++;
    applied += count;
    if (count && id !== conversation.id) reply.changed = [...(reply.changed ?? []), id];
  }
  for (const tag of creations) {
    if (!current()) break;
    try {
      const { page, problems } = await createPage(tag, parentFor(scope, findPage(conversation.id) ?? conversation));
      await useApp.getState().refreshPages();
      reply.created = [...(reply.created ?? []), page.id];
      problems.forEach((p) => notes.add(p));
      steps.push(async () => {
        await api.pageTrash(page.id);
        await useApp.getState().refreshPages();
        return true;
      });
    } catch (e) {
      notes.add(errorMessage(e));
    }
  }
  reply.applied = applied;
  if (skipped) notes.add(plural(skipped, "{0} modification n'a pas pu être appliquée.", "{0} modifications n'ont pas pu être appliquées."));
  if (notes.size) reply.note = [...notes].join("\n");
  if (steps.length) {
    undos.set(conversation.id, steps);
    useAi.setState((s) => ({ undoable: { ...s.undoable, [conversation.id]: reply.id } }));
  }
}

/** Messages gardés par conversation, au plus. */
const KEPT = 60;

/** Garde la conversation telle qu'elle est maintenant. Un échec n'est pas grave : elle reste en mémoire. */
function keepChat(pageId: string) {
  if (!usePrefs.getState().aiMemory || findPage(pageId)?.isLocked) return;
  const chat = useAi.getState().chats[pageId];
  void api.aiChatSet(pageId, chat?.length ? chat.slice(-KEPT) : null).catch((e) => console.warn("conversation non gardée", e));
}

const loaded = new Set<string>();
/** Relit la conversation gardée d'une page, une fois, si aucune n'est en cours. */
export async function recallChat(pageId: string) {
  if (loaded.has(pageId) || !usePrefs.getState().aiMemory) return;
  loaded.add(pageId);
  const vault = useApp.getState().vault?.id;
  const saved = await api.aiChatGet(pageId).catch(() => null);
  if (!Array.isArray(saved) || useApp.getState().vault?.id !== vault || useAi.getState().chats[pageId]?.length) return;
  const chat = (saved as ChatMessage[]).filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.text === "string");
  // Nouveaux numéros : ceux de la session en cours repartent de zéro.
  if (chat.length) useAi.setState((s) => ({ chats: { ...s.chats, [pageId]: chat.map((m) => ({ ...m, id: seq++ })) } }));
}

/** Ce que le modèle relit d'un échange passé : aussi ce qu'il a fait, et ce qui a échoué. */
function recall(m: ChatMessage): string {
  const did = [
    m.applied ? `(${t("Page modifiée")}${m.changed ? ` : ${m.changed.map(titleOf).join(", ")}` : ""})` : "",
    m.created ? `(${t("Page créée")} : ${m.created.map(titleOf).join(", ")})` : "",
    m.note ? `(${m.note})` : "",
  ];
  return [m.text, ...did].filter(Boolean).join("\n");
}

export const useAi = create<AiStore>((set, get) => {
  const addMessage = (pageId: string, m: ChatMessage) => {
    set((s) => ({ chats: { ...s.chats, [pageId]: [...(s.chats[pageId] ?? []), m] } }));
    keepChat(pageId);
  };

  return {
    jobs: {},
    chats: {},
    scopes: {},
    open: {},
    undoable: {},

    toggle: (pageId) => set((s) => ({ open: s.open[pageId] ? omit(s.open, pageId) : { ...s.open, [pageId]: true } })),
    setScope: (pageId, scope) => set((s) => ({ scopes: { ...s.scopes, [pageId]: scope } })),

    send: async (page, editor, raw) => {
      const text = raw.trim();
      if (!text || get().jobs[page.id]?.status === "running") return;
      listenChunks();
      const id = `ai-${Date.now()}-${seq++}`;
      const current = () => get().jobs[page.id]?.id === id;
      set((s) => ({ jobs: { ...s.jobs, [page.id]: { id, pageId: page.id, status: "running", stream: "" } } }));

      const scope = scopeOf(page);
      const shown = editor && !editor.isDestroyed && canUsePage(page) ? editor : null;
      const blocks = shown && scope !== "vault" ? selectedBlocks(shown) : null;
      const selection = blocks && shown ? shown.state.doc.textBetween(shown.state.selection.from, shown.state.selection.to, "\n") : null;
      const past = (get().chats[page.id] ?? []).filter((m) => !m.error);
      const history = past.map((m) => ({ role: m.role, content: recall(m) }));
      addMessage(page.id, { id: seq++, role: "user", text, ...(scope !== "page" && { scope }) });
      const reply: ChatMessage = { id: seq++, role: "assistant", text: "" };
      try {
        // « Et le mois dernier ? » : la question précédente aide à retrouver les mêmes pages.
        const before = past.filter((m) => m.role === "user").at(-1)?.text ?? "";
        const targets: { target: Target; title: string }[] = [];
        for (const p of await pagesFor(scope, page, shown, `${text} ${before}`)) targets.push({ title: p.title, target: await openTarget(p) });
        if (!current()) return;
        const request = { messages: [...history, { role: "user" as const, content: text }], scope, pages: targets.map((x) => x.target.page.id), blocks, selection, agenda: usePrefs.getState().aiAgenda };
        const r = parseReply(await api.aiRun(id, request));
        if (!current()) return;
        reply.text = r.text;
        if (r.open) reply.note = t("La réponse a été coupée : rien n'a été modifié. Redemande en visant une partie de la page.");
        else if (r.tags.length) await applyReply(page, scope, reply, targets, r.tags, current);
        if (!reply.text && !reply.applied && !reply.created && !reply.note) reply.error = t("Le modèle n'a rien répondu.");
      } catch (e) {
        reply.error = errorMessage(e);
      }
      // Arrêtée trop tard, une fois la page modifiée : on le dit quand même.
      if (reply.applied || reply.created || current()) addMessage(page.id, reply);
      if (!current()) return;
      // La demande disparaît si son résultat est à l'écran, sinon elle attend d'être vue.
      set((s) => {
        const job = s.jobs[page.id];
        return { jobs: isShown(job, s.open) ? omit(s.jobs, page.id) : { ...s.jobs, [page.id]: { ...job, status: reply.error ? "failed" : "done", stream: "" } } };
      });
    },

    stop: (pageId) => {
      const job = get().jobs[pageId];
      if (job?.status !== "running") return;
      stopped.add(job.id);
      void api.aiCancel(job.id).catch(() => {});
      set((s) => ({ jobs: omit(s.jobs, pageId) }));
      addMessage(pageId, { id: seq++, role: "assistant", text: "", error: t("Réponse arrêtée.") });
    },

    show: (pageId) => {
      if (!get().jobs[pageId]) return;
      set((s) => ({ open: { ...s.open, [pageId]: true } }));
      if (currentPage() !== pageId) useApp.getState().openPage(pageId);
    },

    dismiss: (pageId) => set((s) => (s.jobs[pageId]?.status === "running" ? {} : { jobs: omit(s.jobs, pageId) })),

    undo: async (pageId) => {
      const steps = undos.get(pageId);
      const { toast, fail } = useApp.getState();
      if (!steps) return;
      if (useReadOnly.getState().ids.includes(pageId)) return toast(t("Page en lecture seule : rien n'a été modifié."), "error");
      undos.delete(pageId);
      const left: typeof steps = [];
      // Du dernier au premier ; ce qui ne peut pas être annulé reste proposé.
      for (const step of [...steps].reverse()) {
        try {
          if (!(await step())) left.unshift(step);
        } catch (e) {
          left.unshift(step);
          fail(e);
        }
      }
      if (left.length) {
        undos.set(pageId, left);
        toast(t("La page a changé depuis : utilise Ctrl Z ou l'historique des versions."), "error");
        if (left.length === steps.length) return;
      }
      set((s) => {
        const target = s.undoable[pageId];
        const note = left.length ? t("Une partie des modifications est annulée.") : t("Modifications annulées.");
        const messages = (s.chats[pageId] ?? []).map((m) => (m.id === target ? { ...m, applied: left.length ? m.applied : 0, ...(!left.length && { changed: undefined, created: undefined }), note } : m));
        return { chats: { ...s.chats, [pageId]: messages }, undoable: left.length ? s.undoable : omit(s.undoable, pageId) };
      });
    },

    clearChat: (pageId) => {
      undos.delete(pageId);
      set((s) => ({ chats: omit(s.chats, pageId), undoable: omit(s.undoable, pageId) }));
      keepChat(pageId);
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
  stop(pageId);
  clearChat(pageId);
  useAi.setState((s) => ({ jobs: omit(s.jobs, pageId) }));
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
    loaded.clear();
    useAi.setState({ jobs: {}, chats: {}, scopes: {}, open: {}, undoable: {} });
    return;
  }
  if (s.pages !== prev.pages) {
    // Page verrouillée : ni réponse appliquée, ni extrait gardé en clair.
    const known = new Set([...Object.keys(ai.chats), ...Object.keys(ai.jobs)]);
    if (known.size) for (const p of s.pages) if (p.isLocked && known.has(p.id) && prev.pages.some((o) => o.id === p.id && !o.isLocked)) forget(p.id);
  }
  if (s.view !== prev.view || s.side !== prev.side) {
    // Le panneau se referme avec la page, sauf s'il a encore quelque chose à montrer.
    const left = [prev.view.kind === "page" ? prev.view.id : null, prev.side?.id ?? null].find((id) => id && !onScreen(id, s) && s.side?.id !== id);
    const busy = left && ai.jobs[left];
    if (left && !busy) useAi.setState((a) => ({ open: omit(a.open, left) }));
    // Réévalue ce qui vient d'être affiché.
    else useAi.setState((a) => ({ jobs: a.jobs }));
  }
});
