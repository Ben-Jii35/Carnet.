import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { t } from "../../i18n";
import { hasCustomTitleBar } from "../../stores/windowChrome";

/**
 * Barre de titre intégrée à l'interface. Toute la bande déplace la fenêtre
 * (double-clic : agrandir). Sous Windows et Linux, la fenêtre n'a pas de décor
 * système : on dessine ses boutons. Sous macOS, les feux tricolores restent natifs.
 */
export function TitleBar() {
  return (
    <>
      <div className="titlebar-drag" data-tauri-drag-region aria-hidden="true" />
      {hasCustomTitleBar() && <WindowControls />}
    </>
  );
}

function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const w = getCurrentWindow();
    let alive = true;
    const sync = () =>
      w
        .isMaximized()
        .then((m) => {
          if (!alive) return;
          setMaximized(!!m);
          document.documentElement.toggleAttribute("data-maximized", !!m);
        })
        .catch(() => {});
    void sync();
    const un = w.onResized(sync);
    return () => {
      alive = false;
      void un.then((f) => f());
    };
  }, []);

  const run = (action: "minimize" | "toggleMaximize" | "close") => () => void getCurrentWindow()[action]().catch(() => {});
  const maxLabel = maximized ? t("Restaurer la fenêtre") : t("Agrandir la fenêtre");

  // tabIndex -1 : comme une barre native, hors du parcours au clavier (Alt+F4, Super+flèches).
  return (
    <div className="window-controls">
      <button type="button" tabIndex={-1} title={t("Réduire la fenêtre")} aria-label={t("Réduire la fenêtre")} onClick={run("minimize")}>
        <Glyph d="M0 5.5h10" />
      </button>
      <button type="button" tabIndex={-1} title={maxLabel} aria-label={maxLabel} onClick={run("toggleMaximize")}>
        <Glyph d={maximized ? "M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" : "M.5 .5h9v9h-9z"} />
      </button>
      <button type="button" tabIndex={-1} className="close" title={t("Fermer la fenêtre")} aria-label={t("Fermer la fenêtre")} onClick={run("close")}>
        <Glyph d="M.5 .5l9 9M9.5 .5l-9 9" />
      </button>
    </div>
  );
}

const Glyph = ({ d }: { d: string }) => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" aria-hidden="true">
    <path d={d} />
  </svg>
);
