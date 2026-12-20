import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../../api";
import type { PageKind, SearchHit } from "../../api/types";
import { useApp, type SettingsTab } from "../../stores/app";
import { appendToJournal, openJournal } from "../../stores/journal";
import { useAgenda } from "../../stores/agenda";
import { useCategories } from "../../stores/categories";
import { dueLabel, parseQuickTask } from "../agenda/dates";
import { exportVault, importFolder } from "../../stores/vaultExport";
import { openImportDialog } from "../common/ImportDialog";
import { clipUrl } from "../../stores/webClip";
import { askText } from "../common/prompt";
import { displayTitle } from "../../stores/tree";
import { Icon, kindIcon, type IconName } from "../common/Icon";
import { createDatabase } from "../sidebar/Sidebar";
import { importCsv } from "../database/importCsv";
import { repeatLabel } from "../agenda/TasksView";
import { matchScore } from "./match";
import { askMove } from "../common/MoveDialog";
import { setPendingFind } from "../editor/FindBar";
import { openWhatsNew } from "../common/WhatsNew";
import { BUILTIN_TEMPLATES, createFromTemplate } from "../../stores/templates";
import { useReadOnly } from "../../stores/readOnly";
import { openWeeklyReview } from "../../stores/review";
import type { Editor } from "@tiptap/core";
import { scrollToHeading } from "../editor/anchor";
import { flush } from "../editor/autosave";
import { extractSelectionToPage, pageFromClipboard } from "../editor/extractPage";
import { docToMarkdown } from "../editor/markdown";
import { listAt, sortListTr, type ListSort } from "../editor/listSort";
import { foldKey, hiddenRanges } from "../editor/extensions/HeadingFold";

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
  section: "Actions" | "Pages" | "Récentes" | "Contenu" | "Créer" | "Catégories";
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
    label: `Paramètres : ${label}`,
    icon,
    run: () => s.setView({ kind: "settings", tab }),
  });
  const dark = document.documentElement.dataset.theme === "dark";
  return [
    { label: "Nouvelle page", icon: "plus", hint: "Ctrl N", run: create("document") },
    { label: "Nouvelle base de données", icon: "table", run: () => void createDatabase(null) },
    { label: "Nouveau dessin", icon: "pen", run: create("drawing") },
    { label: "Nouvelle carte mentale", icon: "mindmap", run: create("mindmap") },
    { label: "Nouveau dossier", icon: "folder", run: create("folder") },
    ...BUILTIN_TEMPLATES.filter((t) => t.key !== "journal").map((t) => ({ label: `Nouvelle page : ${t.title}`, icon: "template" as IconName, run: () => void createFromTemplate(t) })),
    { label: "Nouvelle page depuis le presse-papiers", icon: "page", run: () => void pageFromClipboard() },
    { label: "Note du jour", icon: "calendar", hint: "Ctrl Maj J", run: () => void openJournal() },
    { label: "Revue de la semaine", icon: "calendar", run: () => void openWeeklyReview() },
    ...(s.view.kind === "page"
      ? [
          { label: "Déplacer la page vers…", icon: "folder" as IconName, run: () => askMove((s.view as { id: string }).id) },
          {
            label: "Copier le lien vers la page",
            icon: "link" as IconName,
            run: () => {
              const pg = s.pages.find((p) => p.id === (s.view as { id: string }).id);
              if (pg) void navigator.clipboard.writeText(`[[${pg.title}]]`).then(() => s.toast("Lien copié : colle-le dans une autre page"), s.fail);
            },
          },
          ...(() => {
            const pg = s.pages.find((p) => p.id === (s.view as { id: string }).id);
            return pg && !pg.isLocked && pg.kind !== "database" && pg.kind !== "folder"
              ? [
                  {
                    label: "Dupliquer la page",
                    icon: "page" as IconName,
                    run: () =>
                      void flush(pg.id)
                        .then(() => api.pageDuplicate(pg.id))
                        .then(async (p) => {
                          await s.refreshPages();
                          s.openPage(p.id);
                          s.toast("Page dupliquée");
                        })
                        .catch(s.fail),
                  },
                ]
              : [];
          })(),
          { label: "Voir la page dans le graphe", icon: "graph" as IconName, run: () => s.setView({ kind: "graph", focus: (s.view as { id: string }).id }) },
          ...(() => {
            const ed = (document.querySelector(".editor .ProseMirror") as (HTMLElement & { editor?: Editor }) | null)?.editor;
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
                : [{ label: "Déplacer la sélection dans une sous-page", icon: "page" as IconName, run: () => void extractSelectionToPage(ed, (s.view as { id: string }).id) }]),
              ...(ed.state.selection.empty
                ? []
                : [
                    {
                      label: "Copier la sélection en Markdown",
                      icon: "download" as IconName,
                      run: () => {
                        const md = docToMarkdown({ type: "doc", content: ed.state.selection.content().content.toJSON() });
                        void navigator.clipboard.writeText(md.trim() + "\n").then(() => s.toast("Sélection copiée en Markdown"), s.fail);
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
                  { label: "Trier la liste de A à Z", icon: "arrowDown" as IconName, run: sort("alpha") },
                  ...(list.node.type.name === "taskList" ? [{ label: "Trier la liste : cases cochées en bas", icon: "arrowDown" as IconName, run: sort("checkedLast") }] : []),
                ];
              })(),
              { label: "Replier toutes les sections", icon: "outline" as IconName, run: () => ed.commands.foldAll() },
              { label: "Déplier toutes les sections", icon: "outline" as IconName, run: () => ed.commands.unfoldAll() },
              ...[...headings].map(([h, isHidden]) => ({
                label: `Aller au titre : ${h}`,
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
            const id = (s.view as { id: string }).id;
            const ro = useReadOnly.getState().ids.includes(id);
            return { label: ro ? "Autoriser les modifications de la page" : "Passer la page en lecture seule", icon: "lock" as IconName, run: () => useReadOnly.getState().toggle(id) };
          })(),
        ]
      : []),
    {
      label: "Ouvrir une page au hasard",
      icon: "sparkle",
      run: () => {
        const pool = s.pages.filter((p) => p.trashedAt === null && p.kind !== "folder" && !p.isTemplate && !p.isLocked);
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick) s.openPage(pick.id);
        else s.toast("Aucune page à ouvrir");
      },
    },
    { label: "Exporter tout le coffre en Markdown", icon: "download", run: () => void exportVault() },
    {
      label: "Enregistrer une page web…",
      icon: "link",
      run: async () => {
        const url = await askText({ title: "Enregistrer une page web", label: "Adresse", placeholder: "https://…", confirmLabel: "Enregistrer" });
        if (url?.trim()) void clipUrl(url);
      },
    },
    { label: "Importer depuis Notion, Obsidian ou Markdown…", icon: "upload", run: openImportDialog },
    { label: "Importer un export Notion (.zip)", icon: "archive", run: () => void importFolder("notion") },
    { label: "Importer un CSV en base de données (Excel, Notion…)", icon: "table", run: () => void importCsv() },
    ...(s.back.length ? [{ label: "Revenir en arrière", icon: "chevronRight" as IconName, hint: "Ctrl [", run: s.goBack }] : []),
    { label: "Aller à l'accueil", icon: "home", run: () => s.setView({ kind: "home" }) },
    { label: "Aller aux tâches", icon: "tasks", run: () => s.setView({ kind: "tasks" }) },
    { label: "Aller au calendrier", icon: "calendar", run: () => s.setView({ kind: "calendar" }) },
    { label: "Ouvrir le graphe des pages", icon: "graph", hint: "Ctrl Maj G", run: () => s.setView({ kind: "graph" }) },
    { label: "Ouvrir la corbeille", icon: "trash", run: () => s.setView({ kind: "trash" }) },
    { label: dark ? "Passer au thème clair" : "Passer au thème sombre", icon: "palette", run: () => s.setTheme(dark ? "light" : "dark") },
    { label: s.sidebarPinned ? "Replier la barre latérale" : "Afficher la barre latérale", icon: "panelLeft", hint: "Ctrl \\", run: s.toggleSidebar },
    { label: "Quoi de neuf dans Carnet", icon: "sparkle", run: openWhatsNew },
    { label: s.focusMode ? "Quitter le mode focus" : "Mode focus (écriture sans distraction)", icon: "eye", hint: "Ctrl Maj F", run: () => s.setFocusMode(!s.focusMode) },
    ...(s.unlocked.size > 0
      ? [{ label: "Reverrouiller toutes les pages", icon: "lock" as IconName, run: () => void s.relockAll().catch(s.fail) }]
      : []),
    { label: "Paramètres", icon: "settings", hint: "Ctrl ,", run: () => s.setView({ kind: "settings" }) },
    settings("general", "Apparence et démarrage", "settings"),
    settings("sidebar", "Barre latérale", "panelLeft"),
    settings("home", "Accueil", "home"),
    settings("vault", "Coffre et sauvegardes", "folder"),
    settings("organisation", "Catégories et propriétés", "tag"),
    settings("security", "Pages verrouillées", "lock"),
    settings("ai", "Assistant IA", "sparkle"),
    settings("shortcuts", "Raccourcis clavier", "keyboard"),
  ];
}

export function SearchPalette() {
  const { setSearchOpen, openPage, pages, fail } = useApp();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [sel, setSel] = useState(0);
  const reqId = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const commandsOnly = q.startsWith(">");
  const query = commandsOnly ? q.slice(1) : q;

  useEffect(() => {
    const id = ++reqId.current;
    if (commandsOnly || !query.trim() || query.startsWith("#")) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => {
      api
        .search(query)
        .then((h) => id === reqId.current && setHits(h))
        .catch(fail);
    }, 120);
    return () => clearTimeout(t);
  }, [query, commandsOnly, fail]);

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
      acts.slice(0, n).map(({ a }) => ({
        key: `a:${a.label}`,
        section: "Actions",
        label: a.label,
        icon: <Icon name={a.icon} size={15} />,
        hint: a.hint,
        run: close(a.run),
      }));
    const live = pages.filter((p) => p.trashedAt === null);
    const pageItem = (p: (typeof live)[number], section: Item["section"]): Item => ({
      key: `p:${p.id}`,
      section,
      label: displayTitle(p),
      icon: p.icon ?? <Icon name={kindIcon(p.kind)} size={15} />,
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
          icon: <span className="cat-dot" style={{ ["--cat" as string]: c.color }} />,
          hint: `${c.pages + c.tasks + c.events}`,
          run: close(() => useApp.getState().setView({ kind: "category", id: c.id })),
        }));
    }
    if (!query.trim()) {
      const recent = [...live].filter((p) => p.kind !== "folder").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
      return [...recent.map((p) => pageItem(p, "Récentes")), ...actItems(6)];
    }
    const titled = live
      .map((p) => ({ p, score: matchScore(displayTitle(p), query) }))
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
        icon: h.icon ?? <Icon name="page" size={15} />,
        snippet: h.snippet,
        run: () => {
          setPendingFind(h.pageId, query.trim());
          openPage(h.pageId);
        },
      }));
    // Saisie libre : créer directement une page, une tâche ou une ligne dans la note du jour.
    const text = query.trim();
    const quick = parseQuickTask(text);
    const exact = live.some((p) => displayTitle(p).toLowerCase() === text.toLowerCase());
    const isUrl = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(text) && !/\s/.test(text);
    const create: Item[] = [
      ...(isUrl
        ? [{ key: "c:clip", section: "Créer" as const, label: `Enregistrer la page web ${text}`, icon: <Icon name="link" size={15} />, run: close(() => void clipUrl(text)) }]
        : []),
      ...(exact
        ? []
        : [{ key: "c:page", section: "Créer" as const, label: `Page « ${text} »`, icon: <Icon name="plus" size={15} />, run: close(() => void useApp.getState().createPage(null, "document", text)) }]),
      ...(() => {
        const v = useApp.getState().view;
        const parent = v.kind === "page" ? live.find((p) => p.id === v.id && p.kind !== "database") : undefined;
        return parent
          ? [
              {
                key: "c:subpage",
                section: "Créer" as const,
                label: `Sous-page « ${text} » dans ${displayTitle(parent)}`,
                icon: <Icon name="page" size={15} />,
                run: close(() => void useApp.getState().createPage(parent.id, "document", text)),
              },
            ]
          : [];
      })(),
      {
        key: "c:task",
        section: "Créer",
        label: `Tâche « ${quick.title || text} »`,
        icon: <Icon name="tasks" size={15} />,
        hint: [quick.due ? dueLabel(quick.due) : "", quick.rrule ? repeatLabel(quick.rrule).toLowerCase() : ""].filter(Boolean).join(" · ") || undefined,
        run: close(async () => {
          const t = await useAgenda.getState().createTask({ title: quick.title || text, notes: "", done: false, priority: quick.priority, due: quick.due, pageId: null, rrule: quick.rrule ?? null });
          if (t) useApp.getState().toast(t.due ? `Tâche créée, pour ${dueLabel(t.due)}` : "Tâche créée");
        }),
      },
      {
        key: "c:journal",
        section: "Créer",
        label: `Ajouter à la note du jour : « ${text} »`,
        icon: <Icon name="pen" size={15} />,
        run: close(async () => {
          if (await appendToJournal(text)) useApp.getState().toast("Ajouté à la note du jour");
        }),
      },
    ];
    return [...titled.map((x) => pageItem(x.p, "Pages")), ...actItems(4), ...content, ...create];
  }, [query, commandsOnly, pages, hits, openPage, setSearchOpen]);

  useEffect(() => setSel(0), [q]);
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
            placeholder="Rechercher une page, un texte, une action (>) ou une catégorie (#)…"
            aria-label="Rechercher"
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
        </div>
        <div className="palette-results" ref={listRef}>
          {query.trim() && items.length === 0 && <p className="muted pad">Aucun résultat.</p>}
          {items.map((it, i) => (
            <div key={it.key}>
              {(i === 0 || items[i - 1].section !== it.section) && <div className="palette-section">{it.section}</div>}
              <button className={`hit${i === sel ? " selected" : ""}`} onMouseEnter={() => setSel(i)} onClick={it.run}>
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
            <kbd>↓</kbd> naviguer
          </span>
          <span>
            <kbd>⏎</kbd> ouvrir
          </span>
          <span>
            <kbd>&gt;</kbd> actions
          </span>
          <span>
            <kbd>#</kbd> catégories
          </span>
          <span>
            <kbd>Échap</kbd> fermer
          </span>
        </div>
      </div>
    </div>
  );
}
