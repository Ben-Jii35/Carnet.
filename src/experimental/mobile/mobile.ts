// App mobile (expérimentale) : interface téléphone dédiée (src/experimental/mobile/MobileApp).
// Activée automatiquement sur Android, ou avec `?mobile` dans l'adresse pour l'essayer.
import { useExperimental } from "../flags";
import { EN } from "../../i18n/en";
import { MOBILE_EN } from "./en";
import "./mobile.css";

export const isMobile =
  typeof navigator !== "undefined" &&
  (/Android|iPhone|iPad/i.test(navigator.userAgent) || (typeof location !== "undefined" && /[?&]mobile\b/.test(location.search)));

/** À appeler une fois au démarrage. */
export function startMobile(): void {
  if (!isMobile) return;
  document.documentElement.classList.add("mobile");
  for (const [k, v] of Object.entries(MOBILE_EN)) if (!(k in EN)) EN[k] = v;
  // Sur téléphone, la synchro est la raison d'être de l'app : l'option est visible d'office.
  if (!localStorage.getItem("carnet.experimental")) useExperimental.getState().set({ sync: true });
}
