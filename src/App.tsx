import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect } from "react";
import { flushAll } from "./components/editor/autosave";
import { PageView } from "./components/editor/PageView";
import { Onboarding } from "./components/onboarding/Onboarding";
import { SearchPalette } from "./components/search/SearchPalette";
import { SettingsView } from "./components/settings/SettingsView";
import { Sidebar } from "./components/sidebar/Sidebar";
import { TrashView } from "./components/trash/TrashView";
import { useApp } from "./stores/app";

function Home() {
  const createPage = useApp((s) => s.createPage);
  return (
    <div className="empty-state">
      <p>Aucune page ouverte.</p>
      <button className="btn primary" onClick={() => createPage(null)}>
        Créer une page
      </button>
    </div>
  );
}

function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const { ready, vault, view, searchOpen, init, setSearchOpen, createPage } = useApp();

  useEffect(() => {
    init();
    // Avant fermeture : on enregistre ce qui est encore en attente.
    const un = getCurrentWindow().onCloseRequested(async () => {
      await flushAll();
    });
    return () => {
      un.then((f) => f());
    };
  }, [init]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (useApp.getState().vault) setSearchOpen(!useApp.getState().searchOpen);
      }
      if (mod && e.key.toLowerCase() === "n" && useApp.getState().vault) {
        e.preventDefault();
        createPage(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSearchOpen, createPage]);

  if (!ready) return <div className="splash" />;

  return (
    <>
      {!vault ? (
        <Onboarding />
      ) : (
        <div className="layout">
          <Sidebar />
          <main className="main">
            {view.kind === "page" && <PageView id={view.id} />}
            {view.kind === "trash" && <TrashView />}
            {view.kind === "settings" && <SettingsView />}
            {view.kind === "home" && <Home />}
          </main>
          {searchOpen && <SearchPalette />}
        </div>
      )}
      <Toasts />
    </>
  );
}
