// Vidage automatique de la corbeille, réglé par coffre (désactivé par défaut).
import { api } from "../api";

export const TRASH_AUTO_CHOICES = [0, 7, 30, 90];
const key = (vaultId: string) => `carnet.trashAuto.${vaultId}`;

export function getTrashAuto(vaultId: string): number {
  try {
    const n = Number(localStorage.getItem(key(vaultId)));
    return TRASH_AUTO_CHOICES.includes(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function setTrashAuto(vaultId: string, days: number) {
  try {
    if (days) localStorage.setItem(key(vaultId), String(days));
    else localStorage.removeItem(key(vaultId));
  } catch {
    /* indisponible */
  }
}

/** À l'ouverture du coffre : efface ce qui est dans la corbeille depuis plus de N jours. */
export async function runTrashAuto(vaultId: string): Promise<number> {
  const days = getTrashAuto(vaultId);
  if (!days) return 0;
  try {
    return (await api.trashPurgeOlder(days)).pagesDeleted;
  } catch {
    return 0;
  }
}
