// Pages que l'assistant peut modifier. Chacune est relevée avant l'envoi de la demande (ce que le
// modèle va voir), puis modifiée à l'arrivée de la réponse, affichée ou non.
import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { api } from "../../api";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { databaseChanged } from "../database/embedded";
import { historyOf } from "../database/history";
import type { DrawingScene } from "../drawing/DrawingView";
import { flush } from "../editor/autosave";
import { buildExtensions } from "../editor/extensions";
import { editCanvas, editPage, liveCanvas, liveEditor } from "../editor/livePages";
import { markdownToDoc } from "../editor/markdown";
import { normalize, outlineToMindmap, type MindDoc } from "../mindmap/model";
import { linkWikiRefs } from "../../stores/importLinks";
import { displayTitle } from "../../stores/tree";
import { t } from "../../i18n";
import { normalizeCode } from "../code/model";
import { withHint } from "../code/ops";
import { applyCodeEdits, readCodeEdit, readCodeFiles } from "./codeEdits";
import { applyDatabaseEdits, databaseContent, readDatabaseEdit } from "./databaseEdits";
import { applyDrawingEdits, readDrawingEdit, shapesOf, type Convert, type DrawingEdit, type Shape } from "./drawingEdits";
import { applyMapEdits, readMapEdit } from "./mapEdits";
import { applyEdits, readEdit, withoutRemote } from "./pageEdits";
import { readJson, readObjects, unfence, type ApplyResult, type Tag } from "./reply";

export interface Outcome extends ApplyResult {
  /** Rétablit la page ; `false` si elle a changé depuis. */
  undo?: () => Promise<boolean>;
}

export interface Target {
  page: PageMeta;
  /** `allowed` est revérifié juste avant d'écrire : page verrouillée, demande arrêtée… `null` si c'est non. */
  apply: (tags: Tag[], allowed: () => boolean) => Promise<Outcome | null>;
}

export const pageByTitle = (title: string) => {
  const p = useApp.getState().pages.find((p) => p.trashedAt === null && p.kind !== "folder" && p.title.toLowerCase() === title.toLowerCase());
  return p ? { id: p.id, title: p.title } : null;
};

/** Balises lisibles, et nombre de celles qui ne le sont pas. */
function readAll<E>(tags: Tag[], read: (tag: Tag) => E | null): { edits: E[]; invalid: number } {
  const edits = tags.map(read).filter((e): e is Awaited<E> & E => e !== null);
  return { edits, invalid: tags.length - edits.length };
}

// ---------- Pages de texte ----------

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

async function documentTarget(page: PageMeta): Promise<Target> {
  const live = liveEditor(page.id);
  let seen: PMNode;
  if (live) {
    seen = live.state.doc;
    await syncStored(page.id, seen.toJSON());
  } else {
    await flush(page.id);
    seen = getSchema(buildExtensions()).nodeFromJSON((await api.pageGetContent(page.id)).data);
  }
  return {
    page,
    apply: async (tags, allowed) => {
      const { edits, invalid } = readAll(tags, readEdit);
      let out: Outcome | null = null;
      await editPage(page.id, (editor) => {
        if (!allowed()) return false;
        const before = editor.state.doc;
        const res = applyEdits(editor, seen, edits, pageByTitle);
        out = { ...res, skipped: res.skipped + invalid };
        if (editor.state.doc.eq(before)) return false;
        const [was, now] = [before.toJSON() as JSONContent, editor.state.doc.toJSON() as JSONContent];
        const shown = liveEditor(page.id) === editor ? editor : null;
        out.undo = async () => {
          let ok = false;
          await editPage(page.id, (ed) => {
            const { schema, doc, tr } = ed.state;
            if (!doc.eq(schema.nodeFromJSON(now))) return false;
            ok = true;
            if (shown === ed) ed.commands.undo();
            // Modification faite pendant que la page était fermée : cet éditeur ne l'a pas dans son historique.
            else ed.view.dispatch(tr.replaceWith(0, doc.content.size, schema.nodeFromJSON(was).content));
            return true;
          });
          return ok;
        };
        return true;
      });
      return out;
    },
  };
}

// ---------- Cartes mentales et dessins ----------

const readCanvas = async (pageId: string) => {
  await flush(pageId);
  return liveCanvas(pageId)?.get() ?? (await api.pageGetContent(pageId)).data;
};

async function mindmapTarget(page: PageMeta): Promise<Target> {
  const seen = normalize(await readCanvas(page.id));
  return {
    page,
    apply: async (tags, allowed) => {
      const { edits, invalid } = readAll(tags, readMapEdit);
      let out: Outcome | null = null;
      await editCanvas(page.id, (data) => {
        if (!allowed()) return null;
        const before = normalize(data);
        const { doc, ...res } = applyMapEdits(before, seen, edits);
        out = { ...res, skipped: res.skipped + invalid };
        if (!res.applied) return null;
        const after = JSON.stringify(normalize(doc));
        out.undo = async () => {
          let ok = false;
          await editCanvas(page.id, (d) => {
            ok = JSON.stringify(normalize(d)) === after;
            return ok ? before : null;
          });
          return ok;
        };
        return doc;
      });
      return out;
    },
  };
}

/** Excalidraw est lourd : chargé à la première modification d'un dessin. */
const converter = async (): Promise<Convert> => (await import("../drawing/convert")).converter();

/** Ce qui se voit d'un dessin : Excalidraw retouche les autres champs de lui-même. */
const look = (elements: readonly Shape[]) =>
  JSON.stringify(shapesOf(elements).map((e) => [e.id, Math.round(e.x), Math.round(e.y), Math.round(e.width), Math.round(e.height), e.text, e.backgroundColor, e.strokeColor]).sort());

async function drawingTarget(page: PageMeta): Promise<Target> {
  const seen = shapesOf(((await readCanvas(page.id)) as DrawingScene).elements ?? []).map((e) => e.id as string);
  return {
    page,
    apply: async (tags, allowed) => {
      const { edits, invalid } = readAll(tags, readDrawingEdit);
      const convert = await converter();
      let out: Outcome | null = null;
      await editCanvas(page.id, (data) => {
        if (!allowed()) return null;
        const scene = data as DrawingScene;
        const before = scene.elements as Shape[];
        const { elements, touched: _, ...res } = applyDrawingEdits(before, seen, edits, convert);
        out = { ...res, skipped: res.skipped + invalid };
        if (!res.applied) return null;
        const after = look(elements);
        out.undo = async () => {
          let ok = false;
          await editCanvas(page.id, (d) => {
            const now = d as DrawingScene;
            ok = look(now.elements as Shape[]) === after;
            if (!ok) return null;
            const version = new Map((now.elements as Shape[]).map((e) => [e.id, e.version as number]));
            return { ...now, files: { ...now.files, ...scene.files }, elements: before.map((e) => ({ ...e, version: Math.max(e.version ?? 0, version.get(e.id) ?? 0) + 1 })) };
          });
          return ok;
        };
        return { ...scene, elements: elements.filter((e) => !e.isDeleted) };
      });
      return out;
    },
  };
}

// ---------- Dossiers de code ----------

async function codeTarget(page: PageMeta): Promise<Target> {
  const seen = normalizeCode(await readCanvas(page.id));
  return {
    page,
    apply: async (tags, allowed) => {
      const { edits, invalid } = readAll(tags, readCodeEdit);
      let out: Outcome | null = null;
      await editCanvas(page.id, (data) => {
        if (!allowed()) return null;
        const before = normalizeCode(data);
        const { doc, renames, ...res } = applyCodeEdits(before, seen, edits);
        out = { ...res, skipped: res.skipped + invalid };
        if (!res.applied) return null;
        withHint(page.id, doc, { renames });
        const after = JSON.stringify(doc);
        out.undo = async () => {
          let ok = false;
          await editCanvas(page.id, (d) => {
            ok = JSON.stringify(normalizeCode(d)) === after;
            return ok ? withHint(page.id, before, { renames: new Map([...renames].map(([a, b]) => [b, a])) }) : null;
          });
          return ok;
        };
        return doc;
      });
      return out;
    },
  };
}

// ---------- Bases de données ----------

/** Recharge les vues ouvertes de la base, et la liste des pages (ses fiches). */
async function refreshDatabase(id: string) {
  await useApp.getState().refreshPages();
  databaseChanged(id, () => {});
}

async function databaseTarget(page: PageMeta): Promise<Target> {
  const seen = await api.dbGet(page.id);
  return {
    page,
    apply: async (tags, allowed) => {
      const { edits, invalid } = readAll(tags, readDatabaseEdit);
      if (!allowed()) return null;
      const { change, ...res } = await applyDatabaseEdits(seen, edits, useApp.getState().pages);
      const out: Outcome = { ...res, skipped: res.skipped + invalid };
      if (!change) return out;
      const history = historyOf(page.id);
      history.record(change);
      await refreshDatabase(page.id);
      out.undo = async () => {
        const ok = await history.undoIfLast(change);
        if (ok) await refreshDatabase(page.id);
        return ok;
      };
      return out;
    },
  };
}

/** Relève une page avant de l'envoyer. Ses dernières frappes sont d'abord enregistrées. */
export async function openTarget(page: PageMeta): Promise<Target> {
  // Titre en cours de frappe : Rust le lit dans le coffre.
  await flush(`title:${page.id}`);
  switch (page.kind) {
    case "database":
      return databaseTarget(page);
    case "mindmap":
      return mindmapTarget(page);
    case "drawing":
      return drawingTarget(page);
    case "code":
      return codeTarget(page);
    default:
      return documentTarget(page);
  }
}

// ---------- Nouvelles pages ----------

/** Crée la page décrite par une balise `op="create"`. Lève une erreur, sans rien laisser, si son contenu est illisible. */
export async function createPage({ attrs, body }: Tag, parentId: string | null): Promise<{ page: PageMeta; problems: string[] }> {
  const unreadable = () => new Error(t("Le contenu de la nouvelle page est illisible."));
  const title = (attrs.title ?? "").replace(/\s+/g, " ").trim();
  const make = async (kind: PageMeta["kind"], doc: object) => {
    const page = await api.pageCreate(parentId, title, kind);
    try {
      await api.pageSaveContent(page.id, doc);
    } catch (e) {
      await api.pageTrash(page.id).catch(() => {});
      throw e;
    }
    return { page, problems: [] as string[] };
  };
  switch (attrs.kind ?? "document") {
    case "document": {
      const json = linkWikiRefs(markdownToDoc(unfence(body).trim()), pageByTitle);
      const content = (json.content ?? []).flatMap(withoutRemote);
      if (!content.length) throw unreadable();
      return make("document", { ...json, content });
    }
    case "mindmap": {
      if (!body.trim()) throw unreadable();
      const doc: MindDoc = outlineToMindmap(unfence(body), title);
      return make("mindmap", doc);
    }
    case "code": {
      const files = readCodeFiles(body);
      if (!files.length) throw unreadable();
      return make("code", { files });
    }
    case "drawing": {
      const items = readObjects(body);
      if (!items) throw unreadable();
      const edits: DrawingEdit[] = [{ op: "add", items }];
      const res = applyDrawingEdits([], [], edits, await converter());
      if (!res.applied) throw unreadable();
      return make("drawing", { elements: res.elements, appState: {}, files: {} });
    }
    case "database": {
      const edits = databaseContent(readJson(body));
      if (!edits) throw unreadable();
      const db = await api.dbCreate(parentId, title);
      // La base arrive avec « Statut » et « Date » : la demande dicte les colonnes.
      if (edits.some((e) => e.op === "add-column")) for (const p of db.properties) await api.dbDeleteProperty(p.id);
      const { problems } = await applyDatabaseEdits(await api.dbGet(db.page.id), edits, useApp.getState().pages);
      return { page: db.page, problems: problems ?? [] };
    }
    default:
      throw unreadable();
  }
}

export const titleOf = (id: string) => displayTitle(useApp.getState().pages.find((p) => p.id === id) ?? { title: "" });
