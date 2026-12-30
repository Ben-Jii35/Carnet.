import { quitApp } from "../../stores/background";
import { PageIcon } from "../common/PageIcon";
import { shortcutLabel } from "../../stores/shortcutKeys";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../../api";
import type { Occurrence, PageKind, SearchFilters, SearchHit, Task } from "../../api/types";
import { currentPage, useApp, type SettingsTab } from "../../stores/app";
import { appendToJournal, openJournal } from "../../stores/journal";
import { useAgenda } from "../../stores/agenda";
import { CategoryIcon } from "../categories/CategoryPicker";
import { useCategories } from "../../stores/categories";
import { dueLabel, parseQuickTask } from "../agenda/dates";
import { exportVault, importFolder } from "../../stores/vaultExport";
import { openImportDialog } from "../common/ImportDialog";
import { clipUrl } from "../../stores/webClip";
import { askText } from "../common/prompt";
import { displayTitle } from "../../stores/tree";
import { Icon, kindIcon, type IconName } from "../common/Icon";
import { createDatabase } from "../sidebar/newItems";
import { importCsv } from "../database/importCsv";
import { repeatLabel } from "../agenda/repeat";
import { fold, matchScore } from "./match";
import { allows, findText, parseQuery, plainQuery } from "./query";
import { matchesFilters, periodStart, PERIODS, type Period } from "./filters";
import { askMove } from "../common/MoveDialog";
import { setPendingFind } from "../editor/FindBar";
import { openWhatsNew } from "../common/WhatsNew";
import { openTemplatePicker } from "../common/TemplatePicker";
import { createFromTemplate, pageTemplates } from "../../stores/templates";
import { useReadOnly } from "../../stores/readOnly";
import { openWeeklyReview } from "../../stores/review";
import { liveEditor } from "../editor/livePages";
import { scrollToHeading } from "../editor/anchor";
import { duplicatePage } from "../../stores/duplicate";
import { extractSelectionToPage, pageFromClipboard } from "../editor/extractPage";
import { docToMarkdown } from "../editor/markdown";
import { listAt, sortListTr, type ListSort } from "../editor/listSort";
import { foldKey, hiddenRanges } from "../editor/extensions/HeadingFold";
import { t as tl } from "../../i18n";

/** Affiche l'extrait FTS5 en surlignant les termes trouvés (`[[…]]`). */
export function Snippet({ text }: { text: string }) {
  const parts = text.split(/(\[\[.*?\]\])/g);
  return (
    <span className="hit-snippet">
      {parts.map((p, i) => (p.startsWith("[[") ? <mark key={i}>{p.slice(2, -2)}</mark> : <span key={i}>{p}</span>))}
    </span>
  );
}

interface Item {
  key: string;
  section: "Actions" | "Pages" | "Récentes" | "Contenu" | "Créer" | "Catégories" | "Tâches" | "Événements";
  label: string;
  icon: ReactNode;
  hint?: string;
  snippet?: string;
  run: () => void;
}

interface Action {
  label: string;
  icon: IconName;
  hint?: string;
  run: () => void;
}

function actions(): Action[] {
  const s = useApp.getState();
  const create = (kind: PageKind) => () => s.createPage(null, kind);
  const settings = (tab: SettingsTab, label: string, icon: IconName): Action => ({
    label: tl("Paramètres : {0}", label),
    icon,
    run: () => s.setView({ kind: "settings", tab }),
  });
  const dark = document.documentElement.dataset.theme === "dark";
  const pid = currentPage(s);
  return [
    { label: tl("Nouvelle page"), icon: "plus", hint: shortcutLabel("newPage"), run: create("document") },
    { label: tl("Nouvelle base de données"), icon: "table", run: () => void createDatabase(null) },
    { label: tl("Nouveau dessin"), icon: "pen", run: create("drawing") },
    { label: tl("Nouvelle carte mentale"), icon: "mindmap", run: create("mindmap") },
    { label: tl("Nouveau dossier de code (HTML)"), icon: "folderCode", run: create("code") },
    { label: tl("Nouveau dossier"), icon: "folder", run: create("folder") },
    { label: tl("Nouvelle page depuis un modèle"), icon: "template", run: () => openTemplatePicker() },
    ...pageTemplates(s.pages)
      .map((p) => ({ label: tl("Nouvelle page : {0}", displayTitle(p)), icon: "template" as IconName, run: () => void createFromTemplate(p) })),
    { label: tl("Nouvelle page depuis le presse-papiers"), icon: "page", run: () => void pageFromClipboard() },
    { label: tl("Note du jour"), icon: "calendar", hint: shortcutLabel("journal"), run: () => void openJournal() },
    { label: tl("Revue de la semaine"), icon: "calendar", run: () => void openWeeklyReview() },
    ...(pid
      ? [
          { label: tl("Déplacer la page vers…"), icon: "folder" as IconName, run: () => askMove(pid) },
          {
            label: tl("Copier le lien vers la page"),
            icon: "link" as IconName,
            run: () => {
              const pg = s.pages.find((p) => p.id === pid);
              if (pg) void navigator.clipboard.writeText(`[[${pg.title}]]`).then(() => s.toast(tl("Lien copié : colle-le dans une autre page")), s.fail);
            },
          },
          ...(() => {
            const pg = s.pages.find((p) => p.id === pid);
            return pg && !pg.isLocked && pg.kind !== "folder"
              ? [
                  {
                    label: tl("Dupliquer la page"),
                    icon: "page" as IconName,
                    run: () => void duplicatePage(pg.id),
                  },
                ]
              : [];
          })(),
          { label: tl("Voir la page dans le graphe"), icon: "graph" as IconName, run: () => s.setView({ kind: "graph", focus: pid }) },
          ...(() => {
            const ed = liveEditor(pid);
            if (!ed || ed.isDestroyed) return [];
            const hidden = hiddenRanges(ed.state.doc, foldKey.getState(ed.state) ?? new Set());
            const headings = new Map<string, boolean>();
            ed.state.doc.descendants((n, pos) => {
              const t = n.textContent.trim();
              if (n.type.name === "heading" && t && !headings.has(t)) headings.set(t, hidden.some((r) => pos >= r.from && pos < r.to));
              return n.type.name !== "heading";
            });
            return [
              ...(ed.state.selection.empty || !ed.isEditable
                ? []
                : [{ label: tl("Déplacer la sélection dans une sous-page"), icon: "page" as IconName, run: () => void extractSelectionToPage(ed, pid) }]),
              ...(ed.state.selection.empty
                ? []
                : [
                    {
                      label: tl("Copier la sélection en Markdown"),
                      icon: "download" as IconName,
                      run: () => {
                        const md = docToMarkdown({ type: "doc", content: ed.state.selection.content().content.toJSON() });
                        void navigator.clipboard.writeText(md.trim() + "\n").then(() => s.toast(tl("Sélection copiée en Markdown")), s.fail);
                      },
                    },
                  ]),
              ...(() => {
                const list = ed.isEditable ? listAt(ed.state) : null;
                if (!list) return [];
                const sort = (mode: ListSort) => () => {
                  const tr = sortListTr(ed.state, mode);
                  if (tr) ed.view.dispatch(tr);
                  ed.commands.focus();
                };
                return [
                  { label: tl("Trier la liste de A à Z"), icon: "arrowDown" as IconName, run: sort("alpha") },
                  ...(list.node.type.name === "taskList" ? [{ label: tl("Trier la liste : cases cochées en bas"), icon: "arrowDown" as IconName, run: sort("checkedLast") }] : []),
                ];
              })(),
              { label: tl("Replier toutes les sections"), icon: "outline" as IconName, run: () => ed.commands.foldAll() },
              { label: tl("Déplier toutes les sections"), icon: "outline" as IconName, run: () => ed.commands.unfoldAll() },
              ...[...headings].map(([h, isHidden]) => ({
                label: tl("Aller au titre : {0}", h),
                icon: "outline" as IconName,
                run: () => {
                  if (isHidden) ed.commands.unfoldAll();
                  requestAnimationFrame(() => {
                    scrollToHeading(ed, h);
                    ed.commands.focus();
                  });
                },
              })),
            ];
          })(),
          (() => {
            const id = pid;
            const ro = useReadOnly.getState().ids.includes(id);
            return { label: ro ? tl("Autoriser les modifications de la page") : tl("Passer la page en lecture seule"), icon: "lock" as IconName, run: () => useReadOnly.getState().toggle(id) };
          })(),
        ]
      : []),
    {
      label: tl("Ouvrir une page au hasard"),
      icon: "sparkle",
      run: () => {
        const pool = s.pages.filter((p) => p.trashedAt === null && p.kind !== "folder" && !p.isTemplate && !p.isLocked);
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick) s.openPage(pick.id);
        else s.toast(tl("Aucune page à ouvrir"));
      },
    },
    { label: tl("Exporter tout le coffre"), icon: "download", run: () => void exportVault() },
    {
      label: tl("Enregistrer une page web…"),
      icon: "link",
      run: async () => {
        const url = await askText({ title: tl("Enregistrer une page web"), label: tl("Adresse"), placeholder: "https://…", confirmLabel: tl("Enregistrer") });
        if (url?.trim()) void clipUrl(url);
      },
    },
    { label: tl("Importer depuis Notion, Obsidian ou Markdown…"), icon: "upload", run: () => openImportDialog() },
    { label: tl("Importer un export Notion (.zip)"), icon: "archive", run: () => void importFolder("notion") },
    { label: tl("Importer un tableau Excel ou CSV en base de données"), icon: "table", run: () => void importCsv() },
    ...(s.back.length ? [{ label: tl("Revenir en arrière"), icon: "chevronRight" as IconName, hint: shortcutLabel("back"), run: s.goBack }] : []),
    { label: tl("Nouvel onglet"), icon: "plus", hint: shortcutLabel("newTab"), run: () => s.openTab({ kind: "home" }) },
    ...(s.side ? [{ label: tl("Fermer la page de droite"), icon: "close" as IconName, run: s.closeSide }] : []),
    { label: tl("Aller à l'accueil"), icon: "home", hint: shortcutLabel("home"), run: () => s.setView({ kind: "home" }) },
    { label: tl("Aller aux tâches"), icon: "tasks", hint: shortcutLabel("tasks"), run: () => s.setView({ kind: "tasks" }) },
    { label: tl("Aller au calendrier"), icon: "calendar", hint: shortcutLabel("calendar"), run: () => s.setView({ kind: "calendar" }) },
    { label: tl("Ouvrir le graphe des pages"), icon: "graph", hint: shortcutLabel("graph"), run: () => s.setView({ kind: "graph" }) },
    { label: tl("Ouvrir la corbeille"), icon: "trash", run: () => s.setView({ kind: "trash" }) },
    { label: dark ? tl("Passer au thème clair") : tl("Passer au thème sombre"), icon: "palette", run: () => s.setTheme(dark ? "light" : "dark") },
    { label: s.sidebarPinned ? tl("Replier la barre latérale") : tl("Afficher la barre latérale"), icon: "panelLeft", hint: shortcutLabel("sidebar"), run: s.toggleSidebar },
    { label: tl("Quoi de neuf dans Carnet"), icon: "sparkle", run: openWhatsNew },
    { label: s.focusMode ? tl("Quitter le mode focus") : tl("Mode focus (écriture sans distraction)"), icon: "eye", hint: shortcutLabel("focus"), run: () => s.setFocusMode(!s.focusMode) },
    ...(s.unlocked.size > 0
      ? [{ label: tl("Reverrouiller toutes les pages"), icon: "lock" as IconName, run: () => void s.relockAll().catch(s.fail) }]
      : []),
    { label: tl("Quitter Carnet"), icon: "close", run: () => void quitApp() },
    { label: tl("Paramètres"), icon: "settings", hint: shortcutLabel("settings"), run: () => s.setView({ kind: "settings" }) },
    settings("general", tl("Apparence et démarrage"), "settings"),
    settings("sidebar", tl("Barre latérale"), "panelLeft"),
    settings("home", "Accueil", "home"),
    settings("vault", tl("Coffre et sauvegardes"), "folder"),
    settings("organisation", tl("Catégories et propriétés"), "tag"),
    settings("security", tl("Pages verrouillées"), "lock"),
    settings("ai", tl("Assistant IA"), "sparkle"),
    settings("shortcuts", tl("Raccourcis clavier"), "keyboard"),
  ];
}

const KINDS: [PageKind, string][] = [
  ["document", tl("Pages")],
  ["database", tl("Bases de données")],
  ["drawing", tl("Dessins")],
  ["mindmap", tl("Cartes mentales")],
  ["code", tl("Dossiers de code")],
  ["folder", tl("Dossiers")],
];

function Filters({ kind, setKind, category, setCategory, period, setPeriod }: {
  kind: PageKind | "";
  setKind: (v: PageKind | "") => void;
  category: string;
  setCategory: (v: string) => void;
  period: Period | "";
  setPeriod: (v: Period | "") => void;
}) {
  const categories = useCategories((s) => s.categories);
  return (
    <div className="palette-filters">
      <select aria-label={tl("Type de page")} className={kind ? "on" : ""} value={kind} onChange={(e) => setKind(e.target.value as PageKind | "")}>
        <option value="">{tl("Tous les types")}</option>
        {KINDS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <select aria-label={tl("Catégorie")} className={category ? "on" : ""} value={category} onChange={(e) => setCategory(e.target.value)}>
        <option value="">{tl("Toutes les catégories")}</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <select aria-label={tl("Date de modification")} className={period ? "on" : ""} value={period} onChange={(e) => setPeriod(e.target.value as Period | "")}>
        <option value="">{tl("Toutes les dates")}</option>
        {PERIODS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      {(kind || category || period) && (
        <button
          className="link-btn"
          onClick={() => {
            setKind("");
            setCategory("");
            setPeriod("");
          }}
        >
          {tl("Effacer les filtres")}
        </button>
      )}
    </div>
  );
}

/** Tâches qui contiennent tous les mots cherchés, dans le titre ou les notes : à faire d'abord, puis par échéance. */
export function findTasks(tasks: Task[], query: string, limit = 6): Task[] {
  const asked = parseQuery(query);
  const words = fold(plainQuery(asked)).split(/\s+/).filter(Boolean);
  if (query.trim().length < 2 || !words.length) return [];
  return tasks
    .filter((t) => {
      const text = fold(`${t.title}\n${t.notes}`);
      return words.every((w) => text.includes(w)) && allows(asked, text);
    })
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? "9").localeCompare(b.due ?? "9"))
    .slice(0, limit);
}

export function SearchPalette() {
  const { setSearchOpen, openPage, pages, fail } = useApp();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [events, setEvents] = useState<Occurrence[]>([]);
  const tasks = useAgenda((s) => s.tasks);
  const [sel, setSel] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [kind, setKind] = useState<PageKind | "">("");
  const [category, setCategory] = useState("");
  const [period, setPeriod] = useState<Period | "">("");
  const assigned = useCategories((s) => s.byType.page);
  const filters = useMemo<SearchFilters | null>(
    () => (kind || category || period ? { kind: kind || undefined, category: category || undefined, since: period ? periodStart(period) : undefined } : null),
    [kind, category, period],
  );
  const reqId = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const commandsOnly = q.startsWith(">");
  const query = commandsOnly ? q.slice(1) : q;
  const asked = useMemo(() => parseQuery(query), [query]);

  useEffect(() => {
    const id = ++reqId.current;
    if (commandsOnly || !query.trim() || query.startsWith("#")) {
      setHits([]);
      setEvents([]);
      return;
    }
    const t = setTimeout(() => {
      // Une seule lettre donnerait tout l'agenda.
      if (filters || query.trim().length < 2) setEvents([]);
      else api.eventsSearch(plainQuery(asked)).then((e) => id === reqId.current && setEvents(e.filter((o) => allows(asked, o.title)))).catch(fail);
      api
        .search(query, filters ?? undefined)
        .then((h) => id === reqId.current && setHits(h))
        .catch(fail);
    }, 120);
    return () => clearTimeout(t);
  }, [query, asked, commandsOnly, filters, fail]);

  const items = useMemo<Item[]>(() => {
    const close = (f: () => void) => () => {
      setSearchOpen(false);
      f();
    };
    const acts = actions()
      .map((a) => ({ a, score: matchScore(a.label, query) }))
      .filter((x) => x.score > 0)
      .sort((x, y) => y.score - x.score);
    const actItems = (n: number): Item[] =>
      acts.slice(0, n).map(({ a }, i) => ({
        key: `a:${i}:${a.label}`,
        section: "Actions",
        label: a.label,
        icon: <Icon name={a.icon} size={15} />,
        hint: a.hint,
        run: close(a.run),
      }));
    const live = pages.filter((p) => p.trashedAt === null && (!filters || (!p.isTemplate && matchesFilters(p, filters, assigned))));
    const pageItem = (p: (typeof live)[number], section: Item["section"]): Item => ({
      key: `p:${p.id}`,
      section,
      label: displayTitle(p),
      icon: <PageIcon icon={p.icon} fallback={kindIcon(p.kind)} size={15} />,
      run: () => openPage(p.id),
    });
    if (commandsOnly) return actItems(50);
    // « #tra » : aller à une catégorie (pages, tâches et événements étiquetés).
    if (query.startsWith("#")) {
      const cq = query.slice(1).trim();
      return useCategories
        .getState()
        .categories.map((c) => ({ c, score: cq ? matchScore(c.name, cq) : 1 }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map(({ c }) => ({
          key: `k:${c.id}`,
          section: "Catégories" as const,
          label: c.name,
          icon: <CategoryIcon c={c} />,
          hint: `${c.pages + c.tasks + c.events}`,
          run: close(() => useApp.getState().setView({ kind: "category", id: c.id })),
        }));
    }
    // Filtres sans texte : toutes les pages qui correspondent, les dernières modifiées d'abord.
    if (!query.trim() && filters) return [...live].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50).map((p) => pageItem(p, "Pages"));
    if (!query.trim()) {
      const recent = [...live].filter((p) => p.kind !== "folder").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
      return [...recent.map((p) => pageItem(p, "Récentes")), ...actItems(6)];
    }
    const titled = live
      .map((p) => ({ p, score: allows(asked, displayTitle(p)) ? matchScore(displayTitle(p), plainQuery(asked)) : 0 }))
      .filter((x) => x.score >= 60)
      .sort((x, y) => y.score - x.score || y.p.updatedAt - x.p.updatedAt)
      .slice(0, 6);
    const seen = new Set(titled.map((x) => x.p.id));
    const content: Item[] = hits
      .filter((h) => !seen.has(h.pageId))
      .map((h) => ({
        key: `h:${h.pageId}`,
        section: "Contenu",
        label: displayTitle(h),
        icon: <PageIcon icon={h.icon} fallback="page" size={15} />,
        snippet: h.snippet,
        hint: h.inFile ? tl("fichier joint") : undefined,
        run: () => {
          // Le passage d'un fichier joint n'est pas dans le texte de la page : rien à y surligner.
          if (!h.inFile) setPendingFind(h.pageId, findText(asked));
          openPage(h.pageId);
        },
      }));
    if (filters) return [...titled.map((x) => pageItem(x.p, "Pages")), ...content];
    const agenda: Item[] = [
      ...findTasks(tasks, query).map((t) => ({
        key: `t:${t.id}`,
        section: "Tâches" as const,
        label: t.title,
        icon: <Icon name={t.done ? "check" : "tasks"} size={15} />,
        hint: t.done ? tl("terminée") : t.due ? dueLabel(t.due) : undefined,
        run: close(() => useApp.getState().setView({ kind: "tasks", id: t.id })),
      })),
      ...events.map((o) => ({
        key: `e:${o.eventId}`,
        section: "Événements" as const,
        label: o.title,
        icon: <Icon name="calendar" size={15} />,
        hint: dueLabel(o.start),
        run: close(() => useApp.getState().setView({ kind: "calendar", event: { id: o.eventId, start: o.start } })),
      })),
    ];
    // Saisie libre : créer directement une page, une tâche ou une ligne dans la note du jour.
    const text = query.trim();
    const quick = parseQuickTask(text);
    const exact = live.some((p) => displayTitle(p).toLowerCase() === text.toLowerCase());
    const isUrl = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(text) && !/\s/.test(text);
    const create: Item[] = [
      ...(isUrl
        ? [{ key: "c:clip", section: "Créer" as const, label: tl("Enregistrer la page web {0}", text), icon: <Icon name="link" size={15} />, run: close(() => void clipUrl(text)) }]
        : []),
      ...(exact
        ? []
        : [{ key: "c:page", section: "Créer" as const, label: tl("Page « {0} »", text), icon: <Icon name="plus" size={15} />, run: close(() => void useApp.getState().createPage(null, "document", text)) }]),
      ...(() => {
        const at = currentPage();
        const parent = live.find((p) => p.id === at && p.kind !== "database");
        return parent
          ? [
              {
                key: "c:subpage",
                section: "Créer" as const,
                label: tl("Sous-page « {0} » dans {1}", text, displayTitle(parent)),
                icon: <Icon name="page" size={15} />,
                run: close(() => void useApp.getState().createPage(parent.id, "document", text)),
              },
            ]
          : [];
      })(),
      {
        key: "c:task",
        section: "Créer",
        label: tl("Tâche « {0} »", quick.title || text),
        icon: <Icon name="tasks" size={15} />,
        hint: [quick.due ? dueLabel(quick.due) : "", quick.rrule ? repeatLabel(quick.rrule).toLowerCase() : ""].filter(Boolean).join(" · ") || undefined,
        run: close(async () => {
          const t = await useAgenda.getState().createTask({ title: quick.title || text, notes: "", done: false, priority: quick.priority, due: quick.due, pageId: null, rrule: quick.rrule ?? null });
          if (t) useApp.getState().toast(t.due ? tl("Tâche créée, pour {0}", dueLabel(t.due)) : tl("Tâche créée"));
        }),
      },
      {
        key: "c:journal",
        section: "Créer",
        label: tl("Ajouter à la note du jour : « {0} »", text),
        icon: <Icon name="pen" size={15} />,
        run: close(async () => {
          if (await appendToJournal(text)) useApp.getState().toast(tl("Ajouté à la note du jour"));
        }),
      },
    ];
    return [...titled.map((x) => pageItem(x.p, "Pages")), ...agenda, ...actItems(4), ...content, ...create];
  }, [query, commandsOnly, pages, hits, events, tasks, filters, assigned, openPage, setSearchOpen]);

  useEffect(() => setSel(0), [q, filters]);
  useEffect(() => {
    listRef.current?.querySelector(".hit.selected")?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  return (
    <div className="modal-backdrop top" onMouseDown={() => setSearchOpen(false)}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-bar">
          <Icon name="search" size={18} />
          <input
            autoFocus
            className="palette-input"
            placeholder={tl("Rechercher une page, une tâche, un événement, une action (>)…")}
            aria-label={tl("Rechercher")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setSearchOpen(false);
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(s + 1, items.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(s - 1, 0));
              }
              if (e.key === "Enter") items[sel]?.run();
            }}
          />
          <button
            className={`icon-btn${filters ? " on" : ""}`}
            title={tl("Filtrer par type, catégorie ou date")}
            aria-label={tl("Filtrer par type, catégorie ou date")}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <Icon name="filter" size={16} />
          </button>
        </div>
        {filtersOpen && <Filters kind={kind} setKind={setKind} category={category} setCategory={setCategory} period={period} setPeriod={setPeriod} />}
        <div className="palette-results" ref={listRef}>
          {(query.trim() || filters) && items.length === 0 && <p className="muted pad">{tl("Aucun résultat.")}</p>}
          {items.map((it, i) => (
            <div key={it.key}>
              {(i === 0 || items[i - 1].section !== it.section) && <div className="palette-section">{tl(it.section)}</div>}
              <button className={`hit${i === sel ? " selected" : ""}`} onMouseMove={() => setSel(i)} onClick={it.run}>
                <span className="hit-row">
                  <span className="hit-icon">{it.icon}</span>
                  <span className="hit-title">{it.label}</span>
                  {it.hint && <kbd>{it.hint}</kbd>}
                </span>
                {it.snippet && <Snippet text={it.snippet} />}
              </button>
            </div>
          ))}
        </div>
        <div className="palette-foot muted small">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> {tl("naviguer")}
          </span>
          <span>
            <kbd>⏎</kbd> {tl("ouvrir")}
          </span>
          <span>
            <kbd>&gt;</kbd> actions
          </span>
          <span>
            <kbd>#</kbd> {tl("catégories")}
          </span>
          <span>
            <kbd>{tl("Échap")}</kbd> {tl("fermer")}
          </span>
        </div>
      </div>
    </div>
  );
}
