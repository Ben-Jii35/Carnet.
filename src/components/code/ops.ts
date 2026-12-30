// Actions sur les fichiers d'un dossier de code, depuis la barre latérale ou l'explorateur, page ouverte ou non.
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { useCode, type CodeSite } from "../../stores/code";
import { displayTitle } from "../../stores/tree";
import { plural, t } from "../../i18n";
import type { MenuItem } from "../common/ContextMenu";
import { flush } from "../editor/autosave";
import { editCanvas, liveCanvas } from "../editor/livePages";
import { addFile, addFiles, addFolder, adoptCase, clashes, cleanPath, createProblem, duplicatePath, findFile, isHtml, isInside, isSkipped, joinPath, moveProblem, movePath, nameOf, normalizeCode, parentOf, pathTooLong, removePath, replaceCode, type CodeDoc, type SearchOptions } from "./model";

/** Ce que l'interface ouverte doit savoir d'un changement : fichiers renommés, fichier à montrer. */
export interface CodeHint {
  renames?: ReadonlyMap<string, string>;
  /** Fichier ou dossier déplacé : un dossier replié le reste. */
  moved?: { from: string; to: string };
  open?: string | null;
}
const hints = new WeakMap<object, CodeHint>();
export const hintOf = (doc: unknown): CodeHint => (doc && typeof doc === "object" ? hints.get(doc) : undefined) ?? {};

/** Accompagne `doc` de ce que l'interface doit suivre. Page fermée : l'arborescence et les onglets sont mis à jour ici. */
export function withHint(pageId: string, doc: CodeDoc, hint: CodeHint): CodeDoc {
  hints.set(doc, hint);
  if (!liveCanvas(pageId)) useCode.getState().sync(pageId, doc, hint);
  return doc;
}

/** Refus à montrer tel quel. */
class Refusal extends Error {}

/** Change le dossier, affiché ou non. `change` renvoie le nouveau contenu, ou `null` pour ne rien faire. */
export async function editCode(pageId: string, change: (doc: CodeDoc) => { doc: CodeDoc } & CodeHint | null): Promise<boolean> {
  let done = false;
  try {
    await editCanvas(pageId, (data) => {
      const next = change(normalizeCode(data));
      if (!next) return null;
      const { doc, ...hint } = next;
      refuse(pathTooLong(doc) ? t("Le chemin d'un fichier deviendrait trop long.") : null);
      done = true;
      return withHint(pageId, doc, hint);
    });
  } catch (e) {
    if (e instanceof Refusal) useApp.getState().toast(e.message, "error");
    else useApp.getState().fail(e);
    return false;
  }
  return done;
}

function refuse(problem: string | null) {
  if (problem) throw new Refusal(problem);
}

/** Message avec « Annuler » : rend leur texte d'avant aux fichiers de `before` → `after`, sauf ceux modifiés depuis. */
function offerUndo(pageId: string, text: string, before: CodeDoc, after: CodeDoc) {
  const changed = after.files.filter((f) => findFile(before, f.path)?.content !== f.content);
  useApp.getState().toast(text, "info", {
    label: t("Annuler"),
    run: async () => {
      let kept = 0;
      await editCode(pageId, (doc) => {
        const files = doc.files.flatMap((f) => {
          const mine = changed.find((c) => c.path === f.path);
          if (!mine) return [f];
          if (mine.content !== f.content) {
            kept++;
            return [f];
          }
          const old = findFile(before, f.path);
          return old ? [old] : [];
        });
        return { doc: normalizeCode({ files, folders: doc.folders }) };
      });
      if (kept) useApp.getState().toast(plural(kept, "{0} fichier modifié depuis a été laissé tel quel.", "{0} fichiers modifiés depuis ont été laissés tels quels."));
    },
  });
}

/** Affiche un fichier qui vient d'être créé, page comprise. */
const show = (pageId: string, path: string) => useCode.getState().open(pageId, path);

export async function createEntry(pageId: string, folder: string, name: string, kind: "file" | "folder") {
  const raw = joinPath(folder, name);
  let path = "";
  const ok = await editCode(pageId, (doc) => {
    refuse(createProblem(doc, raw));
    path = adoptCase(doc, cleanPath(raw)!);
    return kind === "file" ? { doc: addFile(doc, path), open: path } : { doc: addFolder(doc, path) };
  });
  if (ok && kind === "file") show(pageId, path);
}

export async function moveEntry(pageId: string, from: string, to: string) {
  const path = cleanPath(to);
  if (path === from) return;
  await editCode(pageId, (doc) => {
    refuse(moveProblem(doc, from, to));
    const { doc: next, renames, to: at } = movePath(doc, from, path!);
    return { doc: next, renames, moved: { from, to: at } };
  });
}

export async function deleteEntry(pageId: string, path: string) {
  let gone: CodeDoc = { files: [] };
  const ok = await editCode(pageId, (doc) => {
    gone = { files: doc.files.filter((f) => isInside(f.path, path)), folders: (doc.folders ?? []).filter((d) => isInside(d, path)) };
    return { doc: removePath(doc, path) };
  });
  if (!ok) return;
  useApp.getState().toast(t("« {0} » supprimé", nameOf(path)), "info", {
    label: t("Annuler"),
    run: () =>
      void editCode(pageId, (doc) => {
        // Un fichier recréé entre-temps, ou un dossier du même nom, garde la place.
        const back = gone.files.filter((f) => !findFile(doc, f.path) && !clashes(doc.files, f.path));
        if (back.length < gone.files.length) useApp.getState().toast(t("Un autre élément porte déjà ce nom : tout n'a pas pu être remis."), "error");
        if (!back.length && !gone.folders?.length) return null;
        let next = normalizeCode({ files: [...doc.files, ...back], folders: doc.folders });
        for (const d of gone.folders ?? []) if (!findFile(next, d)) next = addFolder(next, d);
        return { doc: next };
      }),
  });
}

export async function duplicateEntry(pageId: string, path: string) {
  await editCode(pageId, (doc) => {
    const { doc: next, copy } = duplicatePath(doc, path);
    return { doc: next, open: findFile(next, copy)?.path };
  });
}

/** Boîte de choix du système. Un dossier garde son arborescence. */
function pickFiles(folder: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    if (folder) input.webkitdirectory = true;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function importInto(pageId: string, folder: string, files: File[]) {
  if (!files.length) return;
  const { toast, fail } = useApp.getState();
  try {
    // La lecture des fichiers prend du temps : elle se fait avant d'écrire, sur l'état du moment.
    await flush(pageId);
    const { data } = await api.pageGetContent(pageId);
    const { doc: read, added, problem } = await addFiles(normalizeCode(data), files, folder);
    if (problem) return toast(problem, "error");
    if (!added.length) return;
    const fresh = read.files.filter((f) => added.includes(f.path));
    let before: CodeDoc = { files: [] };
    let after = before;
    const ok = await editCode(pageId, (doc) => {
      before = doc;
      after = normalizeCode({ files: [...doc.files.filter((f) => !fresh.some((n) => n.path.toLowerCase() === f.path.toLowerCase())), ...fresh], folders: (doc.folders ?? []).filter((d) => !fresh.some((f) => isInside(f.path, d))) });
      return { doc: after, open: added.find(isHtml) ?? added[0] };
    });
    if (!ok) return;
    const replaced = fresh.filter((f) => findFile(before, f.path)).length;
    const text = [fresh.length - replaced && plural(fresh.length - replaced, "{0} fichier ajouté", "{0} fichiers ajoutés"), replaced && plural(replaced, "{0} fichier remplacé", "{0} fichiers remplacés")].filter(Boolean).join(" · ");
    offerUndo(pageId, text, before, after);
  } catch (e) {
    fail(e);
  }
}

/** Remplace un texte dans tous les fichiers ; « Annuler » le rend partout. */
export async function replaceEverywhere(pageId: string, query: string, replacement: string, options: SearchOptions) {
  let count = 0;
  let before: CodeDoc = { files: [] };
  let after = before;
  const ok = await editCode(pageId, (doc) => {
    const r = replaceCode(doc, query, replacement, options);
    count = r.count;
    before = doc;
    after = r.doc;
    return count ? { doc: r.doc } : null;
  });
  if (ok) offerUndo(pageId, plural(count, "{0} remplacement fait", "{0} remplacements faits"), before, after);
}

/** Fichiers déposés depuis l'ordinateur, dossiers compris. */
export async function droppedFiles(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!entries.length) return [...data.files];
  const out: File[] = [];
  const read = async (entry: FileSystemEntry): Promise<void> => {
    // Inutile de lire les milliers de fichiers de `node_modules` pour les écarter ensuite.
    if (isSkipped(entry.fullPath)) return;
    if (entry.isFile) {
      const file = await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no));
      const path = entry.fullPath.replace(/^\//, "");
      if (path.includes("/")) Object.defineProperty(file, "webkitRelativePath", { value: path });
      out.push(file);
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // `readEntries` rend au plus 100 entrées à la fois.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!some.length) return;
      for (const e of some) await read(e);
    }
  };
  for (const e of entries) await read(e);
  return out;
}

export async function saveToDisk(pageId: string) {
  const { fail, toast, pages } = useApp.getState();
  try {
    const dir = await openDialog({ directory: true, title: t("Où enregistrer le dossier de code") });
    if (typeof dir !== "string") return;
    await flush(pageId);
    const page = pages.find((p) => p.id === pageId);
    const { folder } = await api.codeExport(pageId, dir, page ? displayTitle(page) : "code", false);
    toast(t("Dossier enregistré dans {0}", folder));
  } catch (e) {
    fail(e);
  }
}

/** Choisit un dossier de l'ordinateur et l'ouvre dans une nouvelle page, ou dans `pageId` s'il a bougé. */
export async function openFolder(parentId: string | null, pageId?: string): Promise<boolean> {
  const { fail, upsertPage, openPage, toast } = useApp.getState();
  try {
    const path = await openDialog({ directory: true, title: t("Dossier à ouvrir dans Carnet") });
    if (typeof path !== "string") return false;
    if (pageId) {
      await api.codeLinkChoose(pageId, path);
      return true;
    }
    const page = await api.codeLinkCreate(parentId, path);
    upsertPage(page);
    openPage(page.id);
    toast(t("Tu modifies directement ce dossier de l'ordinateur. Il n'est pas dans les sauvegardes de Carnet."));
    return true;
  } catch (e) {
    fail(e);
    return false;
  }
}

/** Copie le dossier dans le coffre : la page ne suit plus celui de l'ordinateur, qui reste tel quel. */
export async function importLinked(pageId: string): Promise<boolean> {
  const { fail, toast } = useApp.getState();
  try {
    await flush(pageId);
    await api.codeLinkImport(pageId);
    toast(t("Dossier copié dans le coffre. Celui de l'ordinateur n'a pas changé, et n'est plus suivi."));
    return true;
  } catch (e) {
    fail(e);
    return false;
  }
}

export async function openInBrowser(pageId: string, path: string) {
  try {
    await flush(pageId);
    await api.codeOpen(pageId, path);
  } catch (e) {
    useApp.getState().fail(e);
  }
}

/** Ajouter dans `folder` (« » : la racine). */
export function addItems(pageId: string, folder: string, site: CodeSite): MenuItem[] {
  const { edit } = useCode.getState();
  return [
    { icon: "filePlus", label: t("Nouveau fichier"), onClick: () => edit({ pageId, site, kind: "file", path: folder }) },
    { icon: "folderPlus", label: t("Nouveau dossier"), onClick: () => edit({ pageId, site, kind: "folder", path: folder }) },
    { icon: "download", label: t("Ajouter des fichiers…"), onClick: () => void pickFiles(false).then((f) => importInto(pageId, folder, f)) },
    { icon: "folder", label: t("Ajouter un dossier…"), onClick: () => void pickFiles(true).then((f) => importInto(pageId, folder, f)) },
  ];
}

/** Menu d'un fichier ou d'un dossier. */
export function entryItems(pageId: string, path: string, folder: boolean, site: CodeSite): MenuItem[] {
  const page = useApp.getState().pages.find((p) => p.id === pageId);
  return [
    ...(folder ? addItems(pageId, path, site) : []),
    ...(!folder && isHtml(path) && !page?.isLocked ? [{ icon: "globe" as const, label: t("Ouvrir dans le navigateur"), onClick: () => void openInBrowser(pageId, path) }] : []),
    { icon: "rename", label: t("Renommer"), onClick: () => useCode.getState().edit({ pageId, site, kind: "rename", path }) },
    { icon: "copy", label: t("Dupliquer"), onClick: () => void duplicateEntry(pageId, path) },
    { icon: "link", label: t("Copier le chemin"), onClick: () => void navigator.clipboard.writeText(path).then(() => useApp.getState().toast(t("Chemin copié")), useApp.getState().fail) },
    ...(parentOf(path) ? [{ icon: "arrowUp" as const, label: t("Remonter d'un dossier"), onClick: () => void moveEntry(pageId, path, joinPath(parentOf(parentOf(path)), nameOf(path))) }] : []),
    { icon: "trash", label: t("Supprimer"), danger: true, onClick: () => void deleteEntry(pageId, path) },
  ];
}
