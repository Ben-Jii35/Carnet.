// Réception des pages envoyées par l'extension de navigateur « Carnet web clipper ».
import { listen } from "@tauri-apps/api/event";
import { api } from "../api";
import { useApp } from "./app";
import { usePrefs } from "./prefs";
import { receiveClip, type ClipInput } from "./webClip";

const TOKEN_KEY = "carnet.clipperToken";

/** Jeton à coller dans l'extension ; créé au premier besoin, gardé sur cet ordinateur. */
export function clipperToken(renew = false): string {
  let t = renew ? null : localStorage.getItem(TOKEN_KEY);
  if (!t) {
    const b = crypto.getRandomValues(new Uint8Array(16));
    t = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(TOKEN_KEY, t);
  }
  return t;
}

const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function syncClipper(on = usePrefs.getState().clipper): Promise<boolean> {
  if (!inTauri()) return true;
  try {
    if (on) await api.clipperStart(clipperToken());
    else await api.clipperStop();
    return true;
  } catch (e) {
    useApp.getState().fail(e);
    return false;
  }
}

/** Nouveau jeton : l'ancien ne marche plus, l'extension doit recevoir le nouveau. */
export async function renewClipperToken(): Promise<string> {
  const t = clipperToken(true);
  if (usePrefs.getState().clipper) await syncClipper(true);
  return t;
}

/** À appeler au démarrage : suit la préférence et enregistre chaque page reçue. */
export function startClipper(): () => void {
  if (!inTauri()) return () => {};
  void syncClipper();
  const unsub = usePrefs.subscribe((s, prev) => {
    if (s.clipper !== prev.clipper) void syncClipper(s.clipper);
  });
  const off = listen<ClipInput>("web-clip", (e) => void receiveClip(e.payload));
  return () => {
    unsub();
    void off.then((f) => f());
  };
}
