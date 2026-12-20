// App mobile (expérimentale) : la même application, avec une mise en page pour téléphone.
// Activée automatiquement sur Android, ou avec `?mobile` dans l'adresse pour l'essayer.
import { useApp } from "../../stores/app";
import { useExperimental } from "../flags";
import "./mobile.css";

export const isMobile =
  typeof navigator !== "undefined" &&
  (/Android|iPhone|iPad/i.test(navigator.userAgent) || (typeof location !== "undefined" && /[?&]mobile\b/.test(location.search)));

/** À appeler une fois au démarrage. */
export function startMobile(): void {
  if (!isMobile) return;
  document.documentElement.classList.add("mobile");
  // Sur téléphone, la synchro est la raison d'être de l'app : l'option est visible d'office.
  if (!localStorage.getItem("carnet.experimental")) useExperimental.getState().set({ sync: true });
  // Barre latérale en tiroir : fermée au départ, refermée dès qu'on ouvre quelque chose.
  if (useApp.getState().sidebarPinned) useApp.setState({ sidebarPinned: false });
  let view = useApp.getState().view;
  useApp.subscribe((s) => {
    if (s.view !== view) {
      view = s.view;
      if (s.sidebarPinned) useApp.setState({ sidebarPinned: false, sidebarPeek: false });
    }
  });
  // La rubrique active des réglages reste visible dans le bandeau.
  useApp.subscribe((s) => {
    if (s.view.kind === "settings") setTimeout(() => document.querySelector(".settings-nav .active")?.scrollIntoView({ inline: "center", block: "nearest" }), 50);
  });
  // Toucher le voile derrière le tiroir le referme.
  document.addEventListener("click", (e) => {
    const t = e.target as HTMLElement | null;
    if (t?.classList.contains("sidebar-shell") && useApp.getState().sidebarPinned) {
      useApp.setState({ sidebarPinned: false, sidebarPeek: false });
    }
  });
}
