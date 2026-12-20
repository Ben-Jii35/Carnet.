// App téléphone : barre d'onglets en bas, listes en plein écran, pages ouvertes par-dessus.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type PageMeta, type Occurrence, type SearchHit } from "../../api";
import { Icon, kindIcon, type IconName } from "../../components/common/Icon";
import { flushAll } from "../../components/editor/autosave";
import { toDateStr } from "../../components/agenda/dates";
import { t, locale } from "../../i18n";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { openJournal } from "../../stores/journal";
import { ExperimentalSettings } from "../sync/SyncSettings";
import { syncNow, useSyncRun } from "../sync/runtime";
import { MobilePage } from "./MobilePage";
import { handleBack, useMobile, type Tab } from "./store";

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: "home", label: "Accueil", icon: "home" },
  { id: "pages", label: "Pages", icon: "page" },
  { id: "search", label: "Rechercher", icon: "search" },
  { id: "tasks", label: "Tâches", icon: "tasks" },
  { id: "settings", label: "Réglages", icon: "settings" },
];

const alive = (p: PageMeta) => p.trashedAt === null && !p.isTemplate;

export function MobileApp() {
  const { tab, stack, setTab, push } = useMobile();

  // Un lien de page (dans l'éditeur, la note du jour…) passe par le store de l'app : on l'empile.
  useEffect(
    () =>
      useApp.subscribe((s, prev) => {
        if (s.view !== prev.view && s.view.kind === "page") push({ kind: "page", id: s.view.id });
      }),
    [push],
  );
  useEffect(() => {
    (window as unknown as { __carnetBack?: () => boolean }).__carnetBack = () => {
      void flushAll();
      return handleBack();
    };
  }, []);

  const top = stack.at(-1);
  return (
    <div className="m-app">
      <div className="m-tab" hidden={!!top}>
        {tab === "home" && <HomeTab />}
        {tab === "pages" && <PageList parentId={null} title={t("Pages")} />}
        {tab === "search" && <SearchTab />}
        {tab === "tasks" && <TasksTab />}
        {tab === "settings" && <SettingsTab />}
      </div>
      {top?.kind === "page" && <MobilePage key={top.id} id={top.id} />}
      {top?.kind === "folder" && <PageList key={top.id} parentId={top.id} />}
      {!top && (
        <nav className="m-nav" aria-label={t("Navigation")}>
          {TABS.map((x) => (
            <button key={x.id} className={x.id === tab ? "active" : ""} aria-current={x.id === tab ? "page" : undefined} onClick={() => setTab(x.id)}>
              <span className="m-nav-pill">
                <Icon name={x.icon} size={22} />
              </span>
              <span>{t(x.label)}</span>
            </button>
          ))}
        </nav>
      )}
      <Sheet />
    </div>
  );
}

// ---------- Éléments communs ----------

export function TopBar({ title, back, actions }: { title?: string; back?: boolean; actions?: ReactNode }) {
  return (
    <header className={`m-top${back ? " with-back" : ""}`}>
      {back && (
        <button className="m-icon-btn" aria-label={t("Retour")} onClick={() => handleBack()}>
          <Icon name="chevronRight" size={24} className="m-flip" />
        </button>
      )}
      {title !== undefined && <h1 className="m-top-title">{title}</h1>}
      <div className="m-top-actions">{actions}</div>
    </header>
  );
}

function Sheet() {
  const { sheet, closeSheet } = useMobile();
  if (!sheet) return null;
  return (
    <div className="m-sheet-backdrop" onClick={closeSheet}>
      <div className="m-sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="m-sheet-grip" />
        {sheet.title && <div className="m-sheet-title">{sheet.title}</div>}
        {sheet.items.map((it, i) => (
          <button
            key={i}
            className={`m-sheet-item${it.danger ? " danger" : ""}`}
            onClick={() => {
              closeSheet();
              it.run();
            }}
          >
            {it.icon && <Icon name={it.icon} size={20} />}
            <span>{it.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Fab({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button className="m-fab" aria-label={label} onClick={onClick}>
      <Icon name="plus" size={26} />
    </button>
  );
}

export async function createAndOpen(parentId: string | null) {
  const { upsertPage, fail } = useApp.getState();
  try {
    await flushAll();
    const p = await api.pageCreate(parentId, "");
    upsertPage(p);
    useMobile.getState().push({ kind: "page", id: p.id });
  } catch (e) {
    fail(e);
  }
}

export function pageMenu(p: PageMeta) {
  const { upsertPage, trashPage, fail } = useApp.getState();
  useMobile.getState().openSheet(p.title || t("Sans titre"), [
    {
      label: p.isFavorite ? t("Retirer des favoris") : t("Ajouter aux favoris"),
      icon: "star",
      run: () => api.pageSetFavorite(p.id, !p.isFavorite).then(upsertPage).catch(fail),
    },
    {
      label: t("Nouvelle sous-page"),
      icon: "plus",
      run: () => void createAndOpen(p.id),
    },
    {
      label: t("Mettre à la corbeille"),
      icon: "trash",
      danger: true,
      run: () => {
        const { stack, pop } = useMobile.getState();
        if (stack.at(-1)?.id === p.id) pop();
        void trashPage(p.id).catch(fail);
      },
    },
  ]);
}

function PageRow({ p, sub }: { p: PageMeta; sub?: string }) {
  const pages = useApp((s) => s.pages);
  const kids = useMemo(() => pages.filter((c) => c.parentId === p.id && alive(c)).length, [pages, p.id]);
  const open = () => useMobile.getState().push(p.kind === "folder" ? { kind: "folder", id: p.id } : { kind: "page", id: p.id });
  return (
    <div className="m-row">
      <button className="m-row-main" onClick={open}>
        <span className="m-row-icon">{p.icon ?? <Icon name={p.isLocked ? "lock" : kindIcon(p.kind)} size={20} />}</span>
        <span className="m-row-text">
          <span className="m-row-title">{p.title || t("Sans titre")}</span>
          {(sub || kids > 0) && <span className="m-row-sub">{sub ?? (kids > 1 ? t("{0} sous-pages", kids) : t("1 sous-page"))}</span>}
        </span>
      </button>
      {kids > 0 && p.kind !== "folder" && (
        <button className="m-icon-btn" aria-label={t("Sous-pages")} onClick={() => useMobile.getState().push({ kind: "folder", id: p.id })}>
          <Icon name="chevronRight" size={20} />
        </button>
      )}
      <button className="m-icon-btn" aria-label={t("Plus d'actions")} onClick={() => pageMenu(p)}>
        <Icon name="more" size={20} />
      </button>
    </div>
  );
}

const fmtDay = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "short" });

// ---------- Accueil ----------

function HomeTab() {
  const pages = useApp((s) => s.pages);
  const live = pages.filter(alive);
  const recent = [...live].filter((p) => p.kind !== "folder").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  const favorites = live.filter((p) => p.isFavorite);
  const [events, setEvents] = useState<Occurrence[]>([]);
  const tasks = useAgenda((s) => s.tasks);
  const today = toDateStr(new Date());
  const dueToday = tasks.filter((x) => !x.done && x.due && x.due.slice(0, 10) <= today).length;

  useEffect(() => {
    const d = new Date();
    const to = new Date(d);
    to.setDate(d.getDate() + 3);
    api.agendaRange(toDateStr(d), toDateStr(to)).then(setEvents).catch(() => setEvents([]));
  }, []);

  const date = new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="m-screen">
      <TopBar actions={<SyncButton />} />
      <div className="m-body">
        <div className="m-hello">
          <div className="m-date">{date}</div>
          <h1>
            {t("Bonjour")}
            <span className="brand-dot">.</span>
          </h1>
        </div>
        <div className="m-quick">
          <button className="m-quick-btn" onClick={() => void openJournal()}>
            <Icon name="pen" size={22} />
            <span>{t("Note du jour")}</span>
          </button>
          <button className="m-quick-btn" onClick={() => useMobile.getState().setTab("tasks")}>
            <Icon name="tasks" size={22} />
            <span>{dueToday ? t("{0} à faire", dueToday) : t("Tâches")}</span>
          </button>
        </div>
        {events.length > 0 && (
          <section className="m-section">
            <h2>{t("Agenda")}</h2>
            <div className="m-card">
              {events.slice(0, 5).map((e, i) => (
                <div key={i} className="m-event">
                  <span className="m-event-dot" style={{ background: e.color }} />
                  <span className="m-row-text">
                    <span className="m-row-title">{e.title}</span>
                    <span className="m-row-sub">
                      {new Date(e.start).toLocaleDateString(locale(), { weekday: "short", day: "numeric" })}
                      {!e.allDay && ` · ${new Date(e.start).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}`}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
        {favorites.length > 0 && (
          <section className="m-section">
            <h2>{t("Favoris")}</h2>
            <div className="m-card">
              {favorites.map((p) => (
                <PageRow key={p.id} p={p} />
              ))}
            </div>
          </section>
        )}
        <section className="m-section">
          <h2>{t("Récentes")}</h2>
          <div className="m-card">
            {recent.length === 0 ? (
              <p className="m-empty">{t("Aucune page pour l'instant.")}</p>
            ) : (
              recent.map((p) => <PageRow key={p.id} p={p} sub={fmtDay(p.updatedAt)} />)
            )}
          </div>
        </section>
      </div>
      <Fab label={t("Nouvelle page")} onClick={() => void createAndOpen(null)} />
    </div>
  );
}

function SyncButton() {
  const busy = useSyncRun((s) => s.busy);
  const [on, setOn] = useState(false);
  useEffect(() => {
    import("../sync/api").then(({ syncApi }) => syncApi.status().then((s) => setOn(s.enabled)).catch(() => setOn(false)));
  }, []);
  if (!on) return null;
  return (
    <button className={`m-icon-btn${busy ? " spinning" : ""}`} aria-label={t("Synchroniser maintenant")} onClick={() => void syncNow(true)}>
      <Icon name="refresh" size={22} />
    </button>
  );
}

// ---------- Pages ----------

function PageList({ parentId, title }: { parentId: string | null; title?: string }) {
  const pages = useApp((s) => s.pages);
  const parent = parentId ? pages.find((p) => p.id === parentId) : undefined;
  const items = pages.filter((p) => p.parentId === parentId && alive(p)).sort((a, b) => a.position - b.position);
  return (
    <div className="m-screen">
      <TopBar
        back={!!parentId}
        title={title ?? (parent?.title || t("Sans titre"))}
        actions={
          parent && parent.kind !== "folder" ? (
            <button className="m-icon-btn" aria-label={t("Ouvrir la page")} onClick={() => useMobile.getState().push({ kind: "page", id: parent.id })}>
              <Icon name="page" size={22} />
            </button>
          ) : undefined
        }
      />
      <div className="m-body">
        <div className="m-card flush">
          {items.length === 0 ? <p className="m-empty">{t("Aucune page ici. Touche + pour en créer une.")}</p> : items.map((p) => <PageRow key={p.id} p={p} />)}
        </div>
      </div>
      <Fab label={t("Nouvelle page")} onClick={() => void createAndOpen(parentId)} />
    </div>
  );
}

// ---------- Recherche ----------

function SearchTab() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const pages = useApp((s) => s.pages);
  useEffect(() => {
    const query = q.trim();
    if (!query) return setHits(null);
    const id = setTimeout(() => api.search(query).then(setHits).catch(() => setHits([])), 150);
    return () => clearTimeout(id);
  }, [q]);
  const byTitle = q.trim() ? pages.filter((p) => alive(p) && p.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 5) : [];
  const shown = new Set(byTitle.map((p) => p.id));
  return (
    <div className="m-screen">
      <div className="m-search">
        <Icon name="search" size={20} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Rechercher dans les pages")} enterKeyHint="search" />
        {q && (
          <button className="m-icon-btn" aria-label={t("Effacer")} onClick={() => setQ("")}>
            <Icon name="close" size={20} />
          </button>
        )}
      </div>
      <div className="m-body">
        {hits === null ? (
          <p className="m-empty">{t("Titres et contenu des pages, sans les pages verrouillées.")}</p>
        ) : (
          <div className="m-card flush">
            {byTitle.map((p) => (
              <PageRow key={p.id} p={p} />
            ))}
            {hits
              .filter((h) => !shown.has(h.pageId))
              .map((h) => (
                <button key={h.pageId} className="m-hit" onClick={() => useMobile.getState().push({ kind: "page", id: h.pageId })}>
                  <span className="m-row-title">{h.title || t("Sans titre")}</span>
                  <span className="m-row-sub" dangerouslySetInnerHTML={{ __html: snippet(h.snippet) }} />
                </button>
              ))}
            {hits.length === 0 && byTitle.length === 0 && <p className="m-empty">{t("Aucun résultat.")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function snippet(s: string) {
  const esc = s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc.replace(/\[\[/g, "<mark>").replace(/\]\]/g, "</mark>");
}

// ---------- Tâches ----------

function TasksTab() {
  const { tasks, loadTasks, createTask, updateTask, deleteTask } = useAgenda();
  const fail = useApp((s) => s.fail);
  const [title, setTitle] = useState("");
  const [showDone, setShowDone] = useState(false);
  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);
  const open = tasks.filter((x) => !x.done && !x.parentId).sort((a, b) => (a.due ?? "9") .localeCompare(b.due ?? "9") || a.position - b.position);
  const done = tasks.filter((x) => x.done && !x.parentId);
  const today = toDateStr(new Date());
  const add = () => {
    const v = title.trim();
    if (!v) return;
    setTitle("");
    createTask({ title: v, notes: "", done: false, priority: 0, due: null, pageId: null, parentId: null, rrule: null }).catch(fail);
  };
  const menu = (id: string, name: string) =>
    useMobile.getState().openSheet(name, [
      { label: t("Pour aujourd'hui"), icon: "calendar", run: () => void updateTask(id, { due: today }).catch(fail) },
      { label: t("Sans échéance"), icon: "close", run: () => void updateTask(id, { due: null }).catch(fail) },
      { label: t("Supprimer"), icon: "trash", danger: true, run: () => void deleteTask(id).catch(fail) },
    ]);
  const row = (x: (typeof tasks)[number]) => (
    <div key={x.id} className={`m-task${x.done ? " done" : ""}`}>
      <button className="m-check" role="checkbox" aria-checked={x.done} aria-label={x.title} onClick={() => void updateTask(x.id, { done: !x.done }).catch(fail)}>
        <span className="m-check-box">{x.done && <Icon name="check" size={16} />}</span>
      </button>
      <button className="m-row-main" onClick={() => menu(x.id, x.title)}>
        <span className="m-row-text">
          <span className="m-row-title">{x.title}</span>
          {x.due && (
            <span className={`m-row-sub${x.due.slice(0, 10) < today && !x.done ? " late" : ""}`}>
              {x.due.slice(0, 10) === today ? t("Aujourd'hui") : new Date(x.due.slice(0, 10) + "T12:00").toLocaleDateString(locale(), { day: "numeric", month: "short" })}
            </span>
          )}
        </span>
      </button>
    </div>
  );
  return (
    <div className="m-screen">
      <TopBar title={t("Tâches")} />
      <div className="m-body">
        <form
          className="m-add"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Ajouter une tâche")} enterKeyHint="done" />
          <button type="submit" className="m-icon-btn accent" aria-label={t("Ajouter")} disabled={!title.trim()}>
            <Icon name="plus" size={22} />
          </button>
        </form>
        <div className="m-card flush">{open.length ? open.map(row) : <p className="m-empty">{t("Rien à faire. Profite !")}</p>}</div>
        {done.length > 0 && (
          <>
            <button className="m-disclose" onClick={() => setShowDone(!showDone)}>
              <Icon name={showDone ? "chevronDown" : "chevronRight"} size={18} /> {t("Terminées ({0})", done.length)}
            </button>
            {showDone && <div className="m-card flush">{done.map(row)}</div>}
          </>
        )}
      </div>
    </div>
  );
}

// ---------- Réglages ----------

function SettingsTab() {
  const { config, setTheme, vault } = useApp();
  const theme = config.theme ?? "system";
  return (
    <div className="m-screen">
      <TopBar title={t("Réglages")} />
      <div className="m-body m-settings">
        <section className="m-section">
          <h2>{t("Apparence")}</h2>
          <div className="m-segmented">
            {(["system", "light", "dark"] as const).map((v) => (
              <button key={v} className={theme === v ? "active" : ""} onClick={() => setTheme(v)}>
                {v === "system" ? t("Système") : v === "light" ? t("Clair") : t("Sombre")}
              </button>
            ))}
          </div>
        </section>
        <ExperimentalSettings />
        <p className="m-empty">
          {vault?.name} · {t("Version de test pour téléphone")}
        </p>
      </div>
    </div>
  );
}
