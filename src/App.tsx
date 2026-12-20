import { getCurrentWindow } from "@tauri-apps/api/window";
import { lazy, Suspense, useEffect } from "react";
import { flushAll } from "./components/editor/autosave";
import { PageView } from "./components/editor/PageView";
import { Onboarding } from "./components/onboarding/Onboarding";
import { SearchPalette } from "./components/search/SearchPalette";
import { Sidebar } from "./components/sidebar/Sidebar";
import { TasksView } from "./components/agenda/TasksView";
import { openJournal } from "./stores/journal";
import { findJournal } from "./components/home/format";
import { CategoryView } from "./components/categories/CategoryView";
import { Icon } from "./components/common/Icon";
import { PromptHost } from "./components/common/prompt";
import { MoveHost } from "./components/common/MoveDialog";
import { WhatsNewHost } from "./components/common/WhatsNew";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { TemplatePickerHost } from "./components/common/TemplatePicker";
import { ImportDialogHost } from "./components/common/ImportDialog";
import { useApp } from "./stores/app";

// Vues moins fréquentes : chargées à la demande pour un démarrage plus rapide.
const SettingsView = lazy(() => import("./components/settings/SettingsView").then((m) => ({ default: m.SettingsView })));
const TrashView = lazy(() => import("./components/trash/TrashView").then((m) => ({ default: m.TrashView })));
const CalendarView = lazy(() => import("./components/agenda/CalendarView").then((m) => ({ default: m.CalendarView })));
const GraphView = lazy(() => import("./components/graph/GraphView").then((m) => ({ default: m.GraphView })));
import { HomeView } from "./components/home/HomeView";
import { api } from "./api";
import { useAgenda } from "./stores/agenda";
import { usePrefs } from "./stores/prefs";
import { startReminders } from "./stores/reminders";
import { startGlobalShortcut } from "./stores/globalShortcut";
import { startClipper } from "./stores/clipper";
import { useReadOnly } from "./stores/readOnly";
import { getTrashAuto, runTrashAuto } from "./stores/trashAuto";
import { t as tl } from "./i18n";
import { startSync, useSyncRun } from "./experimental/sync/runtime";
import { isMobile } from "./experimental/mobile/mobile";
import { MobileOnboarding } from "./experimental/mobile/MobileOnboarding";
import { MobileApp } from "./experimental/mobile/MobileApp";

function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.text}
          {t.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const { ready, vault, view, searchOpen, init, setSearchOpen, createPage, sidebarPinned, sidebarPeek, toggleSidebar, setSidebarPeek, focusMode } =
    useApp();

  // Rappels (tâches à leur heure, événements quelques minutes avant), tant qu'un coffre est ouvert.
  useEffect(() => {
    if (!vault) return;
    void runTrashAuto(vault.id).then((n) => {
      if (n) {
        useApp.getState().toast(tl("Corbeille : {0} page(s) de plus de {1} jours effacée(s)", n, getTrashAuto(vault.id)));
        void useApp.getState().refreshPages();
      }
    });
    const agenda = useAgenda.getState();
    if (!agenda.tasks.length) void agenda.loadTasks();
    return startReminders({
      tasks: () => useAgenda.getState().tasks,
      events: api.agendaRange,
      options: () => usePrefs.getState().reminders,
      toast: (t) => useApp.getState().toast(t),
      journalWritten: () => {
        return !!findJournal(useApp.getState().pages);
      },
    });
  }, [vault?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => startGlobalShortcut(), []);
  useEffect(() => startClipper(), []);
  // Synchro expérimentale (inactive tant qu'elle n'est pas activée dans les réglages).
  useEffect(() => (vault ? startSync() : undefined), [vault?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const syncNonce = useSyncRun((s) => s.nonce);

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
      if (mod && e.shiftKey && e.key.toLowerCase() === "f" && useApp.getState().vault) {
        e.preventDefault();
        const st = useApp.getState();
        st.setFocusMode(!st.focusMode);
      }
      if (e.key === "Escape" && useApp.getState().focusMode && !document.querySelector(".modal-backdrop, .find-bar")) {
        useApp.getState().setFocusMode(false);
      }
      if (mod && e.key === "," && useApp.getState().vault) {
        e.preventDefault();
        useApp.getState().setView({ kind: "settings" });
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "l" && useApp.getState().view.kind === "page") {
        e.preventDefault();
        const id = (useApp.getState().view as { id: string }).id;
        useReadOnly.getState().toggle(id);
        useApp.getState().toast(useReadOnly.getState().ids.includes(id) ? tl("Page en lecture seule") : tl("Modifications autorisées"));
      }
      if (mod && e.key === "/" && useApp.getState().vault) {
        e.preventDefault();
        useApp.getState().setView({ kind: "settings", tab: "shortcuts" });
      }
      if (mod && e.key === "\\") {
        e.preventDefault();
        useApp.getState().toggleSidebar();
      }
      const isMac = navigator.platform.toLowerCase().includes("mac");
      if ((e.altKey && !isMac && !mod && (e.key === "ArrowLeft" || e.key === "ArrowRight")) || (mod && (e.key === "[" || e.key === "]"))) {
        e.preventDefault();
        const st = useApp.getState();
        if (e.key === "ArrowLeft" || e.key === "[") st.goBack();
        else st.goForward();
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "j" && useApp.getState().vault) {
        e.preventDefault();
        void openJournal();
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "g" && useApp.getState().vault) {
        e.preventDefault();
        useApp.getState().setView({ kind: "graph" });
      }
      if (mod && e.key.toLowerCase() === "n" && useApp.getState().vault) {
        e.preventDefault();
        createPage(null);
      }
    };
    // Boutons « précédent / suivant » de la souris.
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) useApp.getState().goBack();
      if (e.button === 4) useApp.getState().goForward();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mouseup", onMouse);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mouseup", onMouse);
    };
  }, [setSearchOpen, createPage]);

  if (!ready) return <div className="splash" />;

  return (
    <>
      {!vault ? (
        isMobile ? <MobileOnboarding /> : <Onboarding />
      ) : isMobile ? (
        <MobileApp />
      ) : (
        <div className={`layout${sidebarPinned && !focusMode ? "" : " collapsed"}${sidebarPeek && !focusMode ? " peek" : ""}${focusMode ? " focus" : ""}`}>
          {focusMode && (
            <button className="focus-exit" onClick={() => useApp.getState().setFocusMode(false)} title={tl("Quitter le mode focus (Échap)")}>
              {tl("Mode focus · Échap pour quitter")}
            </button>
          )}
          {!sidebarPinned && !focusMode && (
            <>
              <div className="sidebar-hotzone" onMouseEnter={() => setSidebarPeek(true)} />
              <button className="sidebar-open" title={tl("Afficher la barre latérale (Ctrl \\\\)")} onClick={toggleSidebar}>
                <Icon name="panelLeft" size={16} />
              </button>
            </>
          )}
          <div className="sidebar-shell" onMouseLeave={() => setSidebarPeek(false)}>
            <Sidebar />
          </div>
          <main className="main">
            <ErrorBoundary key={view.kind === "page" ? `${view.id}:${syncNonce}` : view.kind} onHome={() => useApp.getState().setView({ kind: "home" })}>
              <Suspense fallback={null}>
              {view.kind === "page" && <PageView id={view.id} />}
              {view.kind === "trash" && <TrashView />}
              {view.kind === "settings" && <SettingsView tab={view.tab} />}
              {view.kind === "home" && <HomeView />}
              {view.kind === "tasks" && <TasksView />}
              {view.kind === "calendar" && <CalendarView />}
              {view.kind === "graph" && <GraphView key={view.focus ?? ""} focus={view.focus} />}
              {view.kind === "category" && <CategoryView id={view.id} />}
              </Suspense>
            </ErrorBoundary>
          </main>
          {searchOpen && <SearchPalette />}
        </div>
      )}
      <PromptHost />
      <MoveHost />
      {!isMobile && <WhatsNewHost />}
      <TemplatePickerHost />
      <ImportDialogHost />
      <Toasts />
    </>
  );
}
