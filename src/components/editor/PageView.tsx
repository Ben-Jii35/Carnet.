import { InlinePageIcon, PageIcon } from "../common/PageIcon";
import { useShortcuts, withShortcut } from "../../stores/shortcutKeys";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { Editor as CoreEditor } from "@tiptap/core";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { api, fileUrl } from "../../api";
import type { PageContent } from "../../api/types";
import { useApp } from "../../stores/app";
import { ancestors, displayTitle } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { DatabaseView } from "../database/DatabaseView";
import { RowProperties } from "../database/RowProperties";
import { Icon, kindIcon } from "../common/Icon";
import { flush, schedule, unsavedDoc } from "./autosave";
import { openContent, registerTitle } from "./livePages";
import { useAi } from "../../stores/ai";
import { Editor } from "./Editor";
import { AiPanel } from "../ai/AiPanel";
import { ChangePasswordDialog, DisableLockDialog, EnableLockDialog, LockScreen } from "../lock/Lock";
import type { DrawingHandle } from "../drawing/DrawingView";
import { MindMapView, type MindMapHandle } from "../mindmap/MindMapView";
import { FolderView } from "../folder/FolderView";
import { useCategories } from "../../stores/categories";
import { PageProps, type PropRequest } from "../categories/PageProps";
import { Outline } from "../outline/Outline";
import { Backlinks } from "./Backlinks";
import { EmojiPicker } from "../common/EmojiPicker";
import { duplicatePage } from "../../stores/duplicate";
import { askMove } from "../common/MoveDialog";
import { journalDateOf, openJournal } from "../../stores/journal";
import { DayAgenda } from "./DayAgenda";
import { PageTasks } from "./PageTasks";
import { CarryOver } from "./CarryOver";
import { sameDay } from "../agenda/dates";
import { FindBar, takePendingFind } from "./FindBar";
import { scrollToHeading, takePendingAnchor } from "./anchor";
import { HistoryDialog } from "../history/HistoryDialog";
import { fromTiptapDoc, toMarkdownList, toSvg, toTiptapDoc } from "../mindmap/model";

// Excalidraw est lourd : chargé seulement à l'ouverture d'un dessin.
const DrawingView = lazy(() => import("../drawing/DrawingView"));

async function svgToPng(svg: string): Promise<Blob> {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(tl("Rendu de l'image impossible")));
      img.src = url;
    });
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const c = canvas.getContext("2d")!;
    c.scale(scale, scale);
    c.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(tl("Export PNG impossible")))), "image/png"),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
import { docToHtml, docToMarkdown } from "./markdown";
import { withDatabases } from "../database/embedded";
import { SaveIndicator } from "./SaveIndicator";
import { FocusCount } from "../outline/FocusCount";
import { isFullWidth, useFullWidth } from "../../stores/fullWidth";
import { useReadOnly } from "../../stores/readOnly";
import { buildHtml, inlineImages } from "./exportHtml";
import { t as tl } from "../../i18n";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "avif"];

const safeFileName = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "page";

export function PageView({ id }: { id: string }) {
  const { pages, upsertPage, openPage, createPage, fail, toast, unlocked, setUnlocked, focusMode } = useApp();
  const page = pages.find((p) => p.id === id);
  const isLockedPage = !!page?.isLocked;
  const locked = isLockedPage && !unlocked.has(id);
  const aiOpen = useAi((s) => !!s.open[id]);
  const toggleAi = () => useAi.getState().toggle(id);
  const [editorState, setEditor] = useState<CoreEditor | null>(null);
  // L'instance réellement montée (en mode strict React peut en créer une seconde).
  const mounted = (document.querySelector(".editor .ProseMirror") as (HTMLElement & { editor?: CoreEditor }) | null)?.editor;
  const editor = mounted && !mounted.isDestroyed ? mounted : editorState;
  const readOnly = useReadOnly((s) => s.ids.includes(id));
  const toggleReadOnly = useReadOnly((s) => s.toggle);
  const widthChoices = useFullWidth((s) => s.choices);
  const setFullWidth = useFullWidth((s) => s.set);
  useEffect(() => {
    if (editorState && !editorState.isDestroyed) editorState.setEditable(!readOnly, false);
    if (editor && editor !== editorState && !editor.isDestroyed) editor.setEditable(!readOnly, false);
  }, [readOnly, editor, editorState]);
  const [find, setFind] = useState<null | "find" | "replace">(null);
  const [findInit, setFindInit] = useState<string | undefined>();
  // Arrivée depuis un résultat « Contenu » de la palette : la recherche s'ouvre sur le terme.
  useEffect(() => {
    if (!editorState) return;
    const q = takePendingFind(id);
    if (q) {
      setFindInit(q);
      setFind("find");
    }
    const anchor = takePendingAnchor(id);
    if (anchor) requestAnimationFrame(() => !editorState.isDestroyed && scrollToHeading(editorState, anchor));
  }, [editorState, id]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const [outlineOpen, setOutlineOpen] = useState(() => localStorage.getItem("carnet.outline") === "1");
  const toggleOutline = useCallback((force?: boolean) => {
    setOutlineOpen((o) => {
      const next = force ?? !o;
      localStorage.setItem("carnet.outline", next ? "1" : "0");
      return next;
    });
  }, []);
  const [lockDialog, setLockDialog] = useState<"enable" | "change" | "disable" | null>(null);
  const [content, setContent] = useState<PageContent | null>(null);
  const [title, setTitle] = useState(page?.title ?? "");
  const [propRequest, setPropRequest] = useState<(PropRequest & { pageId: string }) | null>(null);
  const hasCategories = useCategories((s) => (s.byType.page[id] ?? []).length > 0);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<CoreEditor | null>(null);
  const drawingRef = useRef<DrawingHandle | null>(null);
  const mindRef = useRef<MindMapHandle | null>(null);
  const onDrawingReady = useCallback((h: DrawingHandle) => (drawingRef.current = h), []);
  const onMindReady = useCallback((h: MindMapHandle) => (mindRef.current = h), []);

  useEffect(() => {
    let alive = true;
    setContent(null);
    setTitle(useApp.getState().pages.find((p) => p.id === id)?.title ?? "");
    if (locked) return;
    const opening = openContent(id, async () => {
      const c = await api.pageGetContent(id);
      // Dernières frappes que le coffre n'a pas encore acceptées : elles passent avant.
      const mine = unsavedDoc(id);
      return mine === undefined ? c : { ...c, data: mine as typeof c.data };
    });
    opening.content
      .then((c) => {
        if (!alive) return;
        setContent(c);
        const p = useApp.getState().pages.find((x) => x.id === id);
        if (p && !p.title) setTimeout(() => titleRef.current?.focus(), 0);
      })
      .catch(fail);
    return () => {
      alive = false;
      opening.close();
    };
    // Recharge aussi quand la page passe en chiffré (ou en clair) : les identifiants
    // de ses fichiers changent.
  }, [reload, id, fail, locked, isLockedPage]);

  const openFind = (mode: "find" | "replace") => {
    const dbSearch = document.querySelector<HTMLInputElement>(".db-search");
    if (page?.kind === "database" && dbSearch && mode === "find") {
      // Base de données : « Rechercher dans la page » va dans la recherche rapide de la vue.
      dbSearch.focus();
      dbSearch.select();
      return;
    }
    if (!document.querySelector(".editor .ProseMirror")) return false;
    setFind(mode);
  };
  useShortcuts({
    ai: toggleAi,
    outline: () => toggleOutline(),
    find: () => openFind("find"),
    replace: () => openFind("replace"),
  });

  // Activité sur une page déverrouillée : repousse le reverrouillage automatique.
  useEffect(() => {
    if (!isLockedPage || locked) return;
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last < 30_000) return;
      last = now;
      api
        .lockTouch(id)
        .then((open) => !open && setUnlocked(id, false))
        .catch(() => {});
    };
    window.addEventListener("keydown", onActivity);
    window.addEventListener("pointerdown", onActivity);
    return () => {
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("pointerdown", onActivity);
    };
  }, [id, isLockedPage, locked, setUnlocked]);

  useEffect(() => {
    const el = titleRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [title, id, page?.kind, page?.icon]);

  // Titre changé par l'assistant : passe par le champ affiché.
  const onTitleRef = useRef<(t: string) => void>(() => {});
  useEffect(() => registerTitle(id, (t) => onTitleRef.current(t)), [id]);

  if (!page) return <div className="empty-state">{tl("Page introuvable.")}</div>;

  const onTitle = (t: string) => {
    const clean = t.replace(/\n/g, " ");
    setTitle(clean);
    upsertPage({ ...page, title: clean });
    schedule(`title:${id}`, () => api.pageRename(id, clean), 400);
  };

  onTitleRef.current = onTitle;

  const setIcon = (icon: string | null, keepOpen = false) => {
    if (!keepOpen) setEmojiOpen(false);
    api.pageSetIcon(id, icon).then(upsertPage).catch(fail);
  };

  const pickCover = async () => {
    const f = await open({ title: tl("Image de couverture"), filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }] });
    if (typeof f !== "string") return;
    try {
      await flush(id);
      const info = await api.fileImportPath(f);
      upsertPage(await api.pageSetCover(id, info.id));
    } catch (e) {
      fail(e);
    }
  };

  const removeCover = async () => {
    await flush(id);
    api.pageSetCover(id, null).then(upsertPage).catch(fail);
  };

  const exportMarkdown = async () => {
    const doc = editorRef.current?.getJSON() ?? content?.data;
    const dest = await save({
      title: tl("Exporter en Markdown"),
      defaultPath: `${safeFileName(displayTitle(page))}.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (!dest) return;
    try {
      const md = `# ${displayTitle(page)}\n\n${docToMarkdown(await withDatabases(doc))}\n`;
      const n = await api.markdownExport(md, dest);
      toast(n ? tl("Exporté avec {0} image(s) dans assets/", n) : tl("Page exportée en Markdown"));
    } catch (e) {
      fail(e);
    }
  };

  const exportHtml = async () => {
    const ed = editor && !editor.isDestroyed ? editor : editorRef.current;
    if (!ed || ed.isDestroyed) return;
    const dest = await save({
      title: tl("Exporter en HTML"),
      defaultPath: `${safeFileName(displayTitle(page))}.html`,
      filters: [{ name: tl("Page web"), extensions: ["html"] }],
    });
    if (!dest) return;
    try {
      await api.exportWrite(dest, buildHtml(displayTitle(page), await inlineImages(docToHtml(await withDatabases(ed.getJSON())))));
      toast(tl("Page exportée en HTML : elle s'ouvre dans n'importe quel navigateur"));
    } catch (e) {
      fail(e);
    }
  };

  const copyMarkdown = async () => {
    const ed = editor && !editor.isDestroyed ? editor : editorRef.current;
    const doc = ed && !ed.isDestroyed ? ed.getJSON() : content?.data;
    try {
      await navigator.clipboard.writeText(`# ${displayTitle(page)}\n\n${docToMarkdown(await withDatabases(doc))}\n`);
      toast(tl("Page copiée en Markdown"));
    } catch (e) {
      fail(e);
    }
  };

  /** `[[Titre]]` dans le presse-papiers : collé dans une autre page, il devient un lien vers celle-ci. */
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`[[${page.title || displayTitle(page)}]]`);
      toast(tl("Lien copié : colle-le dans une autre page"));
    } catch (e) {
      fail(e);
    }
  };

  const exportImage = async (format: "png" | "svg") => {
    const dest = await save({
      title: tl("Exporter en {0}", format.toUpperCase()),
      defaultPath: `${safeFileName(displayTitle(page))}.${format}`,
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    });
    if (!dest) return;
    try {
      let data: Blob | string;
      if (page.kind === "drawing") {
        const h = drawingRef.current;
        if (!h) return;
        data = format === "png" ? await h.exportPng() : await h.exportSvg();
      } else {
        const h = mindRef.current;
        if (!h) return;
        const d = h.getDoc();
        const named = d.root.text ? d : { root: { ...d.root, text: displayTitle(page) } };
        const svg = toSvg(named, h.getLayout(), { dark: false });
        data = format === "png" ? await svgToPng(svg) : svg;
      }
      await api.exportWrite(dest, data);
      toast(tl("Image exportée"));
    } catch (e) {
      fail(e);
    }
  };

  const exportMindmapMarkdown = async () => {
    const d = mindRef.current?.getDoc();
    if (!d) return;
    const dest = await save({
      title: tl("Exporter en Markdown"),
      defaultPath: `${safeFileName(displayTitle(page))}.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (!dest) return;
    try {
      await api.markdownExport(`# ${d.root.text || displayTitle(page)}\n\n${toMarkdownList(d.root)}\n`, dest);
      toast(tl("Carte exportée en liste Markdown"));
    } catch (e) {
      fail(e);
    }
  };

  /** Liste à puces ↔ carte mentale : crée une nouvelle page à côté de celle-ci. */
  const convert = async () => {
    try {
      await flush(id);
      if (page.kind === "mindmap") {
        const d = mindRef.current?.getDoc();
        if (!d) return;
        const p = await api.pageCreate(page.parentId, d.root.text || displayTitle(page), "document");
        await api.pageSaveContent(p.id, toTiptapDoc(d.root));
        upsertPage(p);
        openPage(p.id);
      } else {
        const doc = editorRef.current?.getJSON() ?? content?.data;
        const d = fromTiptapDoc(doc as never, page.title);
        if (!d.root.children.length) {
          toast(tl("Rien à convertir : ajoute des titres ou des listes à puces."));
          return;
        }
        const p = await api.pageCreate(page.parentId, page.title ? `${page.title} (carte)` : "", "mindmap");
        await api.pageSaveContent(p.id, d);
        upsertPage(p);
        openPage(p.id);
      }
    } catch (e) {
      fail(e);
    }
  };

  const canvas = page.kind === "drawing" || page.kind === "mindmap";
  const full = !canvas && isFullWidth(widthChoices, page);
  const folder = page.kind === "folder";
  const isDoc = page.kind === "document" && !locked;
  // Catégorie ou propriété à ajouter : le menu de choix s'ouvre sous le titre ou sous le bouton cliqué.
  const askProp = (kind: PropRequest["kind"], from?: Element) => {
    const el = from ?? titleRef.current;
    if (!el) return;
    if (!from) el.scrollIntoView({ block: "nearest" });
    setPropRequest({ pageId: id, kind, anchor: el.getBoundingClientRect() });
  };
  const propItems: MenuItem[] = page.isTemplate
    ? []
    : [
        { icon: "tag", label: tl("Ajouter une catégorie…"), onClick: () => askProp("category") },
        ...(page.isLocked ? [] : [{ icon: "list" as const, label: tl("Ajouter une propriété…"), onClick: () => askProp("property") }]),
      ];
  const items: MenuItem[] = folder
    ? [
        { icon: "page", label: tl("Nouvelle page dans le dossier"), onClick: () => createPage(id) },
        { icon: "folder", label: tl("Nouveau sous-dossier"), onClick: () => createPage(id, "folder") },
        ...propItems,
      ]
    : locked
    ? [
        { icon: "unlock", label: tl("Retirer le verrou…"), onClick: () => setLockDialog("disable") },
      ]
    : [
    ...(!page.isLocked && page.kind !== "database"
      ? [{ icon: "history" as const, label: tl("Historique des versions…"), onClick: () => setHistoryOpen(true) }]
      : []),
    ...(!page.isLocked
      ? [
          { icon: "move" as const, label: tl("Déplacer vers…"), onClick: () => askMove(id) },
          { icon: "link" as const, label: tl("Copier le lien vers la page"), onClick: () => void copyLink() },
          { icon: "graph" as const, label: tl("Voir dans le graphe"), onClick: () => flush(id).then(() => useApp.getState().setView({ kind: "graph", focus: id })) },
          { icon: "copy" as const, label: tl("Dupliquer"), onClick: () => void duplicatePage(id) },
        ]
      : []),
    ...(page.kind === "document"
      ? [
          {
            icon: readOnly ? ("pen" as const) : ("eye" as const),
            label: withShortcut(readOnly ? tl("Autoriser les modifications") : tl("Lecture seule"), "readOnly"),
            onClick: () => {
              toggleReadOnly(id);
              toast(readOnly ? tl("Modifications autorisées") : tl("Page en lecture seule"));
            },
          },
          { icon: "copy" as const, label: tl("Copier en Markdown"), onClick: () => void copyMarkdown() },
          { icon: "upload" as const, label: tl("Exporter en Markdown…"), onClick: exportMarkdown },
          { icon: "code" as const, label: tl("Exporter en HTML…"), onClick: () => void exportHtml() },
        ]
      : []),
    ...(page.kind === "mindmap" ? [{ icon: "upload" as const, label: tl("Exporter en liste Markdown…"), onClick: exportMindmapMarkdown }] : []),
    ...(canvas
      ? [
          { icon: "image" as const, label: tl("Exporter en PNG…"), onClick: () => exportImage("png") },
          { icon: "image" as const, label: tl("Exporter en SVG…"), onClick: () => exportImage("svg") },
        ]
      : [{ icon: "printer" as const, label: tl("Exporter en PDF / imprimer…"), onClick: () => window.print() }]),
    ...(page.kind === "document" ? [{ icon: "mindmap" as const, label: tl("Créer une carte mentale depuis cette page"), onClick: convert }] : []),
    ...(page.kind === "mindmap" ? [{ icon: "list" as const, label: tl("Créer une page liste depuis cette carte"), onClick: convert }] : []),
    ...(page.isLocked
      ? [
          {
            icon: "lock" as const,
            label: tl("Reverrouiller maintenant"),
            onClick: async () => {
              await flush(id);
              await api.lockLock(id).catch(fail);
              setUnlocked(id, false);
            },
          },
          { icon: "key" as const, label: tl("Changer le mot de passe…"), onClick: () => setLockDialog("change") },
          { icon: "unlock" as const, label: tl("Retirer le verrou…"), onClick: () => setLockDialog("disable") },
        ]
      : page.kind !== "database" && !page.isTemplate
        ? [{ icon: "lock" as const, label: tl("Verrouiller avec un mot de passe…"), onClick: () => setLockDialog("enable") }]
        : []),
    ...(page.isLocked ? [] : [{
      icon: "template" as const,
      label: page.isTemplate ? tl("Ne plus utiliser comme modèle") : tl("Utiliser comme modèle"),
      onClick: () =>
        api
          .pageSetTemplate(id, !page.isTemplate)
          .then((p) => {
            upsertPage(p);
            toast(p.isTemplate ? tl("Page ajoutée aux modèles (menu « Nouvelle page »)") : tl("Page retirée des modèles"));
          })
          .catch(fail),
    }]),
    ...(canvas || page.isLocked
      ? []
      : [{ icon: "image" as const, label: page.coverFile ? tl("Changer la couverture…") : tl("Ajouter une couverture…"), onClick: pickCover }]),
    ...propItems,
  ];
  items.push({ icon: "trash", label: tl("Mettre à la corbeille"), danger: true, onClick: () => void useApp.getState().trashPage(id) });

  const crumbs = ancestors(pages, id);
  const journalDay = crumbs.length && crumbs[crumbs.length - 1].title === "Journal" && page.kind === "document" ? journalDateOf(page.title) : null;
  const shiftDay = (n: number) => journalDay && void openJournal(new Date(journalDay.getFullYear(), journalDay.getMonth(), journalDay.getDate() + n));

  return (
    <div className={`page${canvas ? tl(" canvas-page") : ""}${aiOpen && isDoc ? " ai-open" : ""}`}>
      <header className="page-topbar">
        <nav className="crumbs">
          {page.isTemplate && <span className="badge">{tl("Modèle")}</span>}
          {page.isLocked && (
            <span className="badge locked" title={locked ? tl("Page verrouillée") : tl("Page chiffrée, déverrouillée pour cette session")}>
              <Icon name="lock" size={12} />
              {locked ? tl("Verrouillée") : tl("Chiffrée")}
            </span>
          )}
          {crumbs.map((c) => (
            <span key={c.id}>
              <button className="crumb" onClick={() => openPage(c.id)}>
                <InlinePageIcon icon={c.icon} />
                {displayTitle(c)}
              </button>
              <span className="crumb-sep">/</span>
            </span>
          ))}
          <span className="crumb current">{displayTitle({ title })}</span>
        </nav>
        <div className="row">
          {journalDay && (
            <div className="journal-nav">
              <button className="icon-btn" title={tl("Jour précédent")} onClick={() => shiftDay(-1)}>
                <Icon name="chevronRight" size={15} className="flip" />
              </button>
              <button className="journal-today" onClick={() => void openJournal()} disabled={sameDay(journalDay, new Date())}>
                {tl("Aujourd'hui")}
              </button>
              <button className="icon-btn" title={tl("Jour suivant")} onClick={() => shiftDay(1)}>
                <Icon name="chevronRight" size={15} />
              </button>
            </div>
          )}
          <SaveIndicator />
          {isDoc && readOnly && (
            <button className="readonly-chip" title={tl("Cliquer pour autoriser les modifications")} onClick={() => toggleReadOnly(id)}>
              <Icon name="lock" size={13} />
              {tl("Lecture seule")}
            </button>
          )}
          {isDoc && (
            <button
              className={`icon-btn${outlineOpen ? " on" : ""}`}
              title={withShortcut(tl("Sommaire et statistiques"), "outline")}
              onClick={() => toggleOutline()}
            >
              <Icon name="outline" size={17} />
            </button>
          )}
          {!canvas && (
            <button
              className={`icon-btn${full ? " on" : ""}`}
              title={full ? tl("Revenir à la largeur normale") : tl("Utiliser toute la largeur")}
              aria-label={tl("Utiliser toute la largeur")}
              aria-pressed={full}
              onClick={() => setFullWidth(id, !full)}
            >
              <Icon name="fullWidth" size={17} />
            </button>
          )}
          {!folder && (
            <button className={`icon-btn${aiOpen ? " on" : ""}`} title={withShortcut(tl("Assistant IA"), "ai")} onClick={toggleAi}>
              <Icon name="sparkle" size={17} />
            </button>
          )}
          <button
            className="icon-btn"
            title={tl("Options de la page")}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenu({ x: r.right, y: r.bottom + 4 });
            }}
          >
            <Icon name="more" size={18} />
          </button>
        </div>
      </header>
      {page.coverFile && !canvas && (
        <div className="cover">
          <img src={fileUrl(page.coverFile)} alt="" />
          <div className="cover-actions">
            <button className="btn small" onClick={pickCover}>
              {tl("Changer")}
            </button>
            <button className="btn small" onClick={removeCover}>
              {tl("Retirer")}
            </button>
          </div>
        </div>
      )}
      <div
        className={`page-body${page.coverFile && !canvas ? " with-cover" : ""}${page.kind === "database" ? " wide" : ""}${full ? " full" : ""}${canvas ? " canvas" : ""}`}
      >
        <div className="page-head">
          <div className="page-head-actions">
            {!page.icon && (
              <button className="ghost-action" data-emoji-toggle onClick={() => setEmojiOpen((o) => !o)}>
                {tl("Ajouter une icône")}
              </button>
            )}
            {!page.coverFile && !canvas && !folder && !page.isLocked && (
              <button className="ghost-action" onClick={pickCover}>
                {tl("Ajouter une couverture")}
              </button>
            )}
            {!page.isTemplate && !hasCategories && (
              <button className="ghost-action" onClick={(e) => askProp("category", e.currentTarget)}>
                {tl("Ajouter une catégorie")}
              </button>
            )}
            {!page.isTemplate && !page.isLocked && (
              <button className="ghost-action" onClick={(e) => askProp("property", e.currentTarget)}>
                {tl("Ajouter une propriété")}
              </button>
            )}
          </div>
          <div className="page-title-row">
            <div className="icon-slot">
              {page.icon && (
                <button className="page-icon" data-emoji-toggle title={tl("Changer l'icône")} onClick={() => setEmojiOpen((o) => !o)}>
                  <PageIcon icon={page.icon} fallback={kindIcon(page.kind)} size={canvas ? 24 : 36} />
                </button>
              )}
              {emojiOpen && <EmojiPicker value={page.icon} onPick={setIcon} onRemove={page.icon ? () => setIcon(null) : undefined} onClose={() => setEmojiOpen(false)} />}
            </div>
            <textarea
              ref={titleRef}
              className="page-title"
              rows={1}
              placeholder={tl("Sans titre")}
              value={title}
              readOnly={readOnly && isDoc}
              onChange={(e) => onTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "ArrowDown") {
                  e.preventDefault();
                  (editor ?? editorRef.current)?.commands.focus("start");
                }
              }}
            />
          </div>
        </div>
        {page.kind === "document" && !locked && <RowProperties key={`rp-${id}`} pageId={id} />}
        {!page.isTemplate && <PageProps key={`pp-${id}`} page={page} locked={locked || page.isLocked} request={propRequest?.pageId === id ? propRequest : null} onRequest={(r) => setPropRequest(r && { ...r, pageId: id })} />}
        {journalDay && !locked && <DayAgenda day={journalDay} />}
        {journalDay && isDoc && !readOnly && editor && <CarryOver pageId={id} day={journalDay} editor={editor} />}
        {locked ? (
          <LockScreen page={page} />
        ) : folder ? (
          <FolderView folderId={id} />
        ) : page.kind === "database" ? (
          <DatabaseView key={`db-${id}`} pageId={id} />
        ) : page.kind === "drawing" ? (
          content ? (
            <Suspense fallback={<div className="drawing loading" />}>
              <DrawingView key={`${id}-${reload}`} pageId={id} initial={content.data} onReady={onDrawingReady} />
            </Suspense>
          ) : (
            <div className="drawing loading" />
          )
        ) : page.kind === "mindmap" ? (
          content ? (
            <MindMapView key={`${id}-${reload}`} pageId={id} initial={content.data} placeholder={title} onReady={onMindReady} />
          ) : (
            <div className="mindmap loading" />
          )
        ) : content ? (
          <Editor
            key={`${id}-${reload}`}
            pageId={id}
            initial={content.data}
            onReady={(e) => {
              editorRef.current = e;
              setEditor(e);
            }}
          />
        ) : (
          <div className="editor loading" />
        )}
        {!canvas && !locked && <PageTasks pageId={id} />}
        {!canvas && <Backlinks key={`bl-${id}-${reload}`} pageId={id} title={page.title} />}
      </div>
      {menu && <ContextMenu {...menu} alignRight items={items} onClose={() => setMenu(null)} />}
      {find && isDoc && editor && (
        <FindBar
          key={`fb-${id}`}
          editor={editor}
          withReplace={find === "replace"}
          initial={findInit}
          onClose={() => {
            setFind(null);
            setFindInit(undefined);
          }}
        />
      )}
      {focusMode && isDoc && <FocusCount editor={editor} pageId={id} />}
      {outlineOpen && isDoc && !aiOpen && <Outline key={`ol-${id}`} editor={editor} onClose={() => toggleOutline(false)} />}
      {aiOpen && !folder && <AiPanel key={id} page={page} editor={editor ?? editorRef.current} onClose={toggleAi} />}
      {historyOpen && <HistoryDialog page={page} onClose={() => setHistoryOpen(false)} onRestored={() => setReload((r) => r + 1)} />}
      {lockDialog === "enable" && <EnableLockDialog page={page} onClose={() => setLockDialog(null)} />}
      {lockDialog === "change" && <ChangePasswordDialog page={page} onClose={() => setLockDialog(null)} />}
      {lockDialog === "disable" && <DisableLockDialog page={page} onClose={() => setLockDialog(null)} />}
    </div>
  );
}
