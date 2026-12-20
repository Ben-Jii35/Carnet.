// Fonctions expérimentales : désactivées par défaut, réglées par appareil (localStorage).
// Pour retirer une fonction : supprimer son dossier ici et la ligne qui l'appelle.
import { create } from "zustand";

const KEY = "carnet.experimental";

interface Flags {
  sync: boolean;
}

function load(): Flags {
  try {
    return { sync: false, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { sync: false };
  }
}

export const useExperimental = create<Flags & { set: (f: Partial<Flags>) => void }>((set, get) => ({
  ...load(),
  set: (f) => {
    set(f);
    const { sync } = { ...get(), ...f };
    localStorage.setItem(KEY, JSON.stringify({ sync }));
  },
}));
