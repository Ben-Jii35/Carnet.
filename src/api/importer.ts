// Import d'un fichier pour une page : dans une page verrouillée, il est chiffré (jamais copié en
// clair dans le coffre). La page est toujours donnée : celle qui a le clavier peut être une autre.
import { useApp } from "../stores/app";
import { api } from ".";
import type { FileInfo } from "./types";

const isLocked = (pageId: string) => !!useApp.getState().pages.find((p) => p.id === pageId)?.isLocked;

export const importFile = (pageId: string, file: File): Promise<FileInfo> => (isLocked(pageId) ? api.lockedFileImport(pageId, file) : api.fileImportBytes(file));

export const importPath = (pageId: string, path: string): Promise<FileInfo> => (isLocked(pageId) ? api.lockedFileImportPath(pageId, path) : api.fileImportPath(path));
