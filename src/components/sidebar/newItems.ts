// Tout ce qui peut se créer, à la racine du coffre ou directement dans un dossier.
import { api } from "../../api";
import type { PageKind } from "../../api/types";
import { useApp } from "../../stores/app";
import { openWeeklyReview } from "../../stores/review";
import { clipUrl } from "../../stores/webClip";
import { t as tl } from "../../i18n";
import type { MenuItem } from "../common/ContextMenu";
import { openImportDialog } from "../common/ImportDialog";
import { askText } from "../common/prompt";
import { openTemplatePicker } from "../common/TemplatePicker";

export async function createDatabase(parentId: string | null) {
  const { upsertPage, openPage, fail } = useApp.getState();
  try {
    const db = await api.dbCreate(parentId, "");
    upsertPage(db.page);
    openPage(db.page.id);
  } catch (e) {
    fail(e);
  }
}

export async function askClipUrl(parentId: string | null = null) {
  const url = await askText({ title: tl("Enregistrer une page web"), label: tl("Adresse"), placeholder: "https://…", confirmLabel: tl("Enregistrer") });
  if (url?.trim()) void clipUrl(url, parentId);
}

/** Menu « + ». `parentId` : le dossier qui reçoit la page, `null` pour la racine. */
export function newItems(parentId: string | null): MenuItem[] {
  const create = (kind?: PageKind) => () => void useApp.getState().createPage(parentId, kind);
  return [
    { icon: "page", label: tl("Page vide"), onClick: create() },
    { icon: "folder", label: parentId ? tl("Sous-dossier") : tl("Dossier"), onClick: create("folder") },
    { icon: "table", label: tl("Base de données"), onClick: () => void createDatabase(parentId) },
    { icon: "pen", label: tl("Dessin"), onClick: create("drawing") },
    { icon: "mindmap", label: tl("Carte mentale"), onClick: create("mindmap") },
    { icon: "folderCode", label: tl("Dossier de code (HTML)"), onClick: create("code") },
    { icon: "folderCode", label: tl("Dossier de code de l'ordinateur…"), onClick: () => void import("../code/ops").then((m) => m.openFolder(parentId)) },
    { icon: "template", label: tl("Depuis un modèle…"), onClick: () => openTemplatePicker(parentId) },
    { icon: "calendar", label: tl("Revue de la semaine"), onClick: () => void openWeeklyReview(parentId) },
    { icon: "globe", label: tl("Page web (adresse)…"), onClick: () => void askClipUrl(parentId) },
    { icon: "download", label: tl("Importer (Notion, Obsidian, Markdown, Excel, CSV)…"), onClick: () => openImportDialog(parentId) },
  ];
}
