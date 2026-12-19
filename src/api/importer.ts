// Import de fichiers pour la page ouverte : dans une page verrouillée, le fichier
// est chiffré (jamais copié en clair dans le coffre).
import { useApp } from "../stores/app";
import { api } from ".";
import type { FileInfo } from "./types";

function lockedPageId(): string | null {
  const { view, pages } = useApp.getState();
  if (view.kind !== "page") return null;
  const p = pages.find((x) => x.id === view.id);
  return p?.isLocked ? p.id : null;
}

export function importFile(file: File): Promise<FileInfo> {
  const locked = lockedPageId();
  return locked ? api.lockedFileImport(locked, file) : api.fileImportBytes(file);
}

export function importPath(path: string): Promise<FileInfo> {
  const locked = lockedPageId();
  return locked ? api.lockedFileImportPath(locked, path) : api.fileImportPath(path);
}
