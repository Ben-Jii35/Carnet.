import { lazy, Suspense, useEffect } from "react";
import { PageView } from "./components/editor/PageView";
import { Onboarding } from "./components/onboarding/Onboarding";
import { SearchPalette } from "./components/search/SearchPalette";
import { Sidebar } from "./components/sidebar/Sidebar";
import { AiActivity } from "./components/ai/AiActivity";
import { TitleBar } from "./components/window/TitleBar";
import { TasksView } from "./components/agenda/TasksView";
import { openJournal } from "./stores/journal";
import { findJournal } from "./components/home/format";
import { CategoryView } from "./components/categories/CategoryView";
import { Icon } from "./components/common/Icon";
import { BackupAlert } from "./components/common/BackupAlert";
import { SaveAlert } from "./components/common/SaveAlert";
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
import { useShortcuts, withShortcut } from "./stores/shortcutKeys";
import { platform } from "./stores/shortcuts";
import { startBackground, useToday } from "./stores/background";
import { startUpdates } from "./stores/updates";
import { startClipper } from "./stores/clipper";
import { useReadOnly } from "./stores/readOnly";
import { getTrashAuto, runTrashAuto } from "./stores/trashAuto";
import { t as tl } from "./i18n";

function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite">
      <SaveAlert />
      <BackupAlert />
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

/** En dessous, la barre latérale se replie d'elle-même (même seuil que dans `app.css`). */
const NARROW = "(max-width: 900px)";

/**
 * Fenêtre rétrécie : le bord gauche peut arriver sous une souris immobile, ce qui n'est pas une
 * demande d'ouvrir la barre. `still` reste vrai jusqu'au prochain vrai mouvement.
 */
const pointer = { x: 0, y: 0, still: false };
window.addEventListener(
  "mousemove",
  (e) => {
    if (e.clientX !== pointer.x || e.clientY !== pointer.y) Object.assign(pointer, { x: e.clientX, y: e.clientY, still: false });
  },
  true,
);

export default function App() {
  const { ready, vault, view, searchOpen, init, setSearchOpen, createPage, sidebarPinned, sidebarPeek, toggleSidebar, setSidebarPeek, focusMode } =
    useApp();

  const today = useToday();
  useEffect(() => {
    const q = window.matchMedia(NARROW);
    const sync = () => {
      pointer.still = q.matches;
      useApp.getState().setNarrow(q.matches);
    };
    sync();
    q.addEventListener("change", sync);
    return () => q.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!vault) return;
    void runTrashAuto(vault.id).then((n) => {
      if (n) {
        useApp.getState().toast(tl("Corbeille : {0} page(s) de plus de {1} jours effacée(s)", n, getTrashAuto(vault.id)));
        void useApp.getState().refreshPages();
      }
    });
  }, [vault?.id, today]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rappels (tâches à leur heure, événements quelques minutes avant), tant qu'un coffre est ouvert,
  // fenêtre affichée ou non.
  useEffect(() => {
    if (!vault) return;
    const agenda = useAgenda.getState();
    return startReminders({
      memory: `carnet.remindersAt.${vault.id}`,
      ready: agenda.loadTasks(),
      tasks: () => useAgenda.getState().tasks,
      events: api.agendaRange,
      eventsVersion: () => useAgenda.getState().eventsVersion,
      options: () => usePrefs.getState().reminders,
      toast: (t) => useApp.getState().toast(t),
      journalWritten: () => {
        return !!findJournal(useApp.getState().pages);
      },
    });
  }, [vault?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => startGlobalShortcut(), []);
  useEffect(() => startClipper(), []);

  useEffect(() => {
    init();
  }, [init]);
  useEffect(() => startBackground(), []);
  useEffect(() => startUpdates(), []);

  useShortcuts(
    vault
      ? {
          search: () => setSearchOpen(!useApp.getState().searchOpen),
          newPage: () => void createPage(null),
          journal: () => void openJournal(),
          home: () => useApp.getState().setView({ kind: "home" }),
          tasks: () => useApp.getState().setView({ kind: "tasks" }),
          calendar: () => useApp.getState().setView({ kind: "calendar" }),
          graph: () => useApp.getState().setView({ kind: "graph" }),
          back: () => useApp.getState().goBack(),
          forward: () => useApp.getState().goForward(),
          sidebar: () => useApp.getState().toggleSidebar(),
          focus: () => useApp.getState().setFocusMode(!useApp.getState().focusMode),
          settings: () => useApp.getState().setView({ kind: "settings" }),
          shortcuts: () => useApp.getState().setView({ kind: "settings", tab: "shortcuts" }),
          readOnly: () => {
            const v = useApp.getState().view;
            if (v.kind !== "page") return false;
            useReadOnly.getState().toggle(v.id);
            useApp.getState().toast(useReadOnly.getState().ids.includes(v.id) ? tl("Page en lecture seule") : tl("Modifications autorisées"));
          },
        }
      : {},
    // Alt ← / Alt → restent disponibles tant qu'ils ne servent pas à autre chose (sur macOS, ils déplacent le curseur).
    (combo) => (platform() === "mac" ? null : combo === "Alt+ArrowLeft" ? "back" : combo === "Alt+ArrowRight" ? "forward" : null),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && useApp.getState().focusMode && !document.querySelector(".modal-backdrop, .find-bar")) {
        useApp.getState().setFocusMode(false);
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
  }, []);

  if (!ready)
    return (
      <>
        <TitleBar />
        <div className="splash" />
      </>
    );

  return (
    <>
      <TitleBar />
      {!vault ? (
        <Onboarding />
      ) : (
        <div className={`layout${sidebarPinned && !focusMode ? "" : " collapsed"}${sidebarPeek && !focusMode ? " peek" : ""}${focusMode ? " focus" : ""}`}>
          {focusMode && (
            <button className="focus-exit" onClick={() => useApp.getState().setFocusMode(false)} title={tl("Quitter le mode focus (Échap)")}>
              {tl("Mode focus · Échap pour quitter")}
            </button>
          )}
          {!sidebarPinned && !focusMode && (
            <>
              <div className="sidebar-hotzone" onMouseEnter={() => !pointer.still && setSidebarPeek(true)} onMouseMove={() => !pointer.still && setSidebarPeek(true)} />
              <button className="sidebar-open" title={withShortcut(tl("Afficher la barre latérale"), "sidebar")} onClick={toggleSidebar}>
                <Icon name="panelLeft" size={16} />
              </button>
            </>
          )}
          <div className="sidebar-shell" data-tauri-drag-region onMouseLeave={() => setSidebarPeek(false)}>
            <Sidebar />
          </div>
          <main className="main" onPointerDown={() => sidebarPeek && setSidebarPeek(false)}>
            <ErrorBoundary key={view.kind === "page" ? view.id : view.kind === "home" || view.kind === "tasks" ? `${view.kind}-${today}` : view.kind} onHome={() => useApp.getState().setView({ kind: "home" })}>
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
          <AiActivity />
          {searchOpen && <SearchPalette />}
        </div>
      )}
      <PromptHost />
      <MoveHost />
      <WhatsNewHost />
      <TemplatePickerHost />
      <ImportDialogHost />
      <Toasts />
    </>
  );
}
