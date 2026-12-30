import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { api, codeUrl } from "../../api";
import { inActivePane, useApp } from "../../stores/app";
import { startTabs, useCode } from "../../stores/code";
import { plural, t } from "../../i18n";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon, type IconName } from "../common/Icon";
import { flush, scheduleDoc } from "../editor/autosave";
import { registerCanvas } from "../editor/livePages";
import { dropInCode, fileIcon } from "./CodeTree";
import { Console, isProblem, type ConsoleEntry, type EntryKind } from "./Console";
import { Divider } from "./Divider";
import { createState, cursorOf, EditorView, languageName, applyLanguage, replaceDoc, setWrapping, type Cursor, type EditorState } from "./editorSetup";
import { Explorer, type ExplorerMode } from "./Explorer";
import { Frame } from "./Frame";
import { findFile, isHtml, linkOf, nameOf, normalizeCode, parentOf, previewPath, type CodeDoc } from "./model";
import { entryItems, hintOf, openFolder, openInBrowser, type CodeHint } from "./ops";
import { QuickOpen } from "./QuickOpen";

type Layout = "code" | "split" | "preview";
const LAYOUTS: [Layout, string][] = [
  ["code", t("Code")],
  ["split", t("Les deux")],
  ["preview", t("Aperçu")],
];
/** Largeur de l'aperçu, pour essayer une page sur un petit écran. */
const DEVICES: { id: string; label: string; icon: IconName; width: number | null }[] = [
  { id: "full", label: t("Toute la largeur"), icon: "monitor", width: null },
  { id: "tablet", label: t("Tablette (820 px)"), icon: "tablet", width: 820 },
  { id: "phone", label: t("Téléphone (390 px)"), icon: "smartphone", width: 390 },
];

/** Réglages de l'éditeur, gardés sur cet ordinateur. */
const KEY = "carnet.code";
interface Settings {
  layout: Layout;
  explorer: boolean;
  wrap: boolean;
  /** Largeur de l'explorateur en pixels, de l'aperçu en pour cent. */
  explorerWidth: number;
  previewWidth: number;
}
const DEFAULTS: Settings = { layout: "split", explorer: true, wrap: true, explorerWidth: 210, previewWidth: 50 };
function readSettings(): Settings {
  try {
    const s = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>) };
    return { ...s, layout: LAYOUTS.some(([id]) => id === s.layout) ? s.layout : DEFAULTS.layout, explorerWidth: Number(s.explorerWidth) || DEFAULTS.explorerWidth, previewWidth: Number(s.previewWidth) || DEFAULTS.previewWidth };
  } catch {
    return DEFAULTS;
  }
}

const MAX_ENTRIES = 300;
const NO_TABS: string[] = [];
const isImage = (path: string) => /\.(png|jpe?g|gif|webp|avif|ico|bmp)$/i.test(path);
const imageMime = (path: string) => `image/${path.split(".").pop()!.toLowerCase().replace("jpg", "jpeg").replace("ico", "x-icon")}`;

/** Dossier de code : explorateur, éditeur à onglets, aperçu isolé et console. */
export default function CodeView({ pageId, initial, onReload }: { pageId: string; initial: unknown; onReload: () => void }) {
  const [link] = useState(() => linkOf(initial));
  const locked = useApp((s) => !!s.pages.find((p) => p.id === pageId)?.isLocked);
  const [doc, setDoc] = useState<CodeDoc>(() => normalizeCode(initial));
  const latest = useRef(doc);
  const active = useCode((s) => s.active[pageId]) ?? null;
  const tabs = useCode((s) => s.tabs[pageId]) ?? NO_TABS;
  const reveal = useCode((s) => (s.reveal?.pageId === pageId ? s.reveal : null));
  const { open, closeTab, sync, publish } = useCode.getState();
  const [settings, setSettings] = useState(readSettings);
  const { layout, wrap } = settings;
  const [mode, setMode] = useState<ExplorerMode>("files");
  const [quick, setQuick] = useState(false);
  /** Change à chaque Ctrl Maj F : le champ de recherche reprend le clavier. */
  const [searches, setSearches] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const change = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // ---------- Contenu ----------

  /** Change à chaque enregistrement accepté : l'aperçu lit les fichiers dans le coffre. */
  const [version, setVersion] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    // Dossier introuvable : ses onglets attendent son retour.
    if (!link?.missing) startTabs(pageId, latest.current);
    return () => void (alive.current = false);
  }, [pageId, link]);
  const write = useCallback(
    (next: CodeDoc, delay: number) => {
      latest.current = next;
      setDoc(next);
      publish(pageId, next);
      scheduleDoc(
        pageId,
        () => latest.current,
        async (d) => {
          await api.pageSaveContent(pageId, d);
          if (alive.current) setVersion((v) => v + 1);
        },
        delay,
      );
    },
    [pageId, publish],
  );
  // Page quittée : les dernières frappes partent tout de suite.
  useEffect(() => () => void flush(pageId).catch(() => {}), [pageId]);

  // ---------- Éditeur ----------

  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  /** État de chaque fichier ouvert : curseur et Ctrl Z sont gardés d'un onglet à l'autre. */
  const states = useRef(new Map<string, EditorState>());
  const shown = useRef<string | null>(null);
  const wrapping = useRef(wrap);
  const file = active ? findFile(doc, active) : undefined;
  const editable = !!file && !file.base64;

  const stateOf = useCallback(
    (path: string) => {
      const content = findFile(latest.current, path)?.content ?? "";
      const kept = states.current.get(path);
      // Fichier changé ailleurs (assistant, remplacement) pendant qu'il était fermé.
      if (kept && kept.doc.toString() === content) return kept;
      return createState(path, content, wrapping.current, {
        change: (text) => {
          const now = shown.current ? findFile(latest.current, shown.current) : undefined;
          if (!now || now.content === text) return;
          write({ ...latest.current, files: latest.current.files.map((f) => (f === now ? { ...f, content: text } : f)) }, 700);
        },
        cursor: setCursor,
      });
    },
    [write],
  );

  useEffect(() => {
    const v = new EditorView({ parent: host.current! });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
      shown.current = null;
    };
  }, []);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    if (shown.current && shown.current !== active) states.current.set(shown.current, v.state);
    if (!active || !editable) {
      shown.current = null;
      setCursor(null);
      return;
    }
    if (shown.current === active) return;
    shown.current = active;
    v.setState(stateOf(active));
    setWrapping(v, wrapping.current);
    setCursor(cursorOf(v.state));
    void applyLanguage(v, active, () => view.current === v && shown.current === active);
  }, [active, editable, stateOf]);
  useEffect(() => {
    wrapping.current = wrap;
    if (view.current && shown.current) setWrapping(view.current, wrap);
  }, [wrap]);
  // Un onglet fermé ne garde pas son historique : rouvert, il repart du fichier.
  useEffect(() => {
    for (const p of states.current.keys()) if (!tabs.includes(p)) states.current.delete(p);
  }, [tabs]);

  /** Ligne demandée par la recherche, la console ou la barre latérale. */
  useEffect(() => {
    const v = view.current;
    if (!reveal || !v || shown.current !== reveal.path) return;
    if (layout === "preview") change({ layout: "split" });
    const line = v.state.doc.line(Math.min(Math.max(1, reveal.line), v.state.doc.lines));
    const at = (n: number) => Math.min(line.to, line.from + n);
    v.dispatch({ selection: { anchor: at(reveal.from ?? 0), head: at(reveal.to ?? reveal.from ?? 0) }, effects: EditorView.scrollIntoView(line.from, { y: "center" }) });
    v.focus();
    useCode.setState({ reveal: null });
  }, [reveal, active, layout, change]);

  // Fichier demandé en mode Aperçu : une page s'y montre, un autre fichier demande l'éditeur.
  const asked = useCode((s) => s.asked);
  const answered = useRef(0);
  useEffect(() => {
    if (asked === answered.current) return;
    answered.current = asked;
    if (layout === "preview" && active && !isHtml(active)) change({ layout: "split" });
  }, [asked, active, layout, change]);
  // Un nom à saisir dans l'explorateur : il doit être à l'écran.
  const naming = useCode((s) => s.editing?.pageId === pageId && s.editing.site === "explorer");
  useEffect(() => {
    if (!naming) return;
    setMode("files");
    change({ explorer: true, ...(layout === "preview" && { layout: "split" as const }) });
  }, [naming]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Dossier changé sans passer par l'éditeur : explorateur, assistant, recherche, annulation. */
  const replaceAll = useCallback(
    (next: CodeDoc, hint: CodeHint, stored = false) => {
      const { renames } = hint;
      if (stored) {
        latest.current = next;
        setDoc(next);
        setVersion((v) => v + 1);
      } else write(next, 0);
      for (const [from, to] of renames ?? []) {
        const kept = states.current.get(from);
        if (!kept) continue;
        states.current.delete(from);
        states.current.set(to, kept);
      }
      const before = shown.current;
      const now = before ? findFile(next, renames?.get(before) ?? before) : undefined;
      const v = view.current;
      if (now && !now.base64 && v) {
        shown.current = now.path;
        replaceDoc(v, now.content);
        // `notes.txt` renommé en `notes.js` change de couleurs.
        if (before !== now.path) void applyLanguage(v, now.path, () => view.current === v && shown.current === now.path);
      } else shown.current = null;
      sync(pageId, next, hint);
    },
    [pageId, sync, write],
  );
  useEffect(
    () =>
      registerCanvas(pageId, {
        get: () => latest.current,
        set: (d) => replaceAll(normalizeCode(d), hintOf(d)),
      }),
    [pageId, replaceAll],
  );

  /** Dossier de l'ordinateur : un autre programme a pu le changer. */
  useEffect(() => {
    if (!link || link.missing) return;
    let busy = false;
    let left = false;
    const look = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        await flush(pageId);
        const before = latest.current;
        const found = await api.codeLinkCheck(pageId);
        found?.notices.forEach((n) => useApp.getState().toast(n, "error"));
        // Une frappe entre-temps : au prochain passage, une fois enregistrée.
        if (!found?.doc || left || latest.current !== before) return;
        void api.codeLinkAdopt(pageId);
        replaceAll(normalizeCode(found.doc), {}, true);
      } catch {
        /* Dossier parti, ou enregistrement refusé : l'indicateur « Non enregistré » le dit déjà. */
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void look(), 4000);
    const onFocus = () => void look();
    window.addEventListener("focus", onFocus);
    return () => {
      left = true;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [link, pageId, replaceAll]);

  // ---------- Aperçu et console ----------

  const frame = useRef<HTMLIFrameElement>(null);
  const [device, setDevice] = useState("full");
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [entries, setEntries] = useState<ConsoleEntry[]>([]);
  const nextId = useRef(0);
  const log = useCallback((kind: EntryKind, text: string, path = "", line = 0) => {
    setEntries((all) => {
      const last = all.at(-1);
      if (last && last.kind === kind && last.text === text && last.file === path && last.line === line && kind !== "input") return [...all.slice(0, -1), { ...last, count: last.count + 1 }];
      return [...all.slice(1 - MAX_ENTRIES), { id: nextId.current++, kind, text, file: path, line, count: 1 }];
    });
  }, []);
  const shownPage = previewPath(doc, active);
  /** Dernière page montrée : ouvrir un autre fichier ne la change pas. */
  const lastPage = useRef<string | null>(null);
  const page = (active && shownPage === active) || !lastPage.current || !findFile(doc, lastPage.current) ? shownPage : lastPage.current;
  useEffect(() => {
    lastPage.current = page;
  }, [page]);
  useEffect(() => {
    // L'aperçu est du code quelconque : il ne doit pas pouvoir figer Carnet en parlant sans arrêt.
    let second = 0;
    let heard = 0;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const now = Math.floor(e.timeStamp / 1000);
      if (now !== second) [second, heard] = [now, 0];
      if (heard++ > 200) return;
      const p = (e.data as { carnetPreview?: { kind: string; text: unknown; file: unknown; line: unknown } } | null)?.carnetPreview;
      if (!p || typeof p.text !== "string") return;
      const kind = (["error", "blocked", "logged", "warn", "log", "result"] as const).find((k) => k === p.kind) ?? "error";
      const path = String(p.file).split(/[?#]/)[0].split(`/${pageId}/`)[1] ?? "";
      let known = "";
      try {
        known = findFile(latest.current, decodeURIComponent(path))?.path ?? "";
      } catch {
        /* adresse illisible : le message suffit */
      }
      log(kind, p.text.slice(0, 4000), known, Number(p.line) || 0);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [pageId, log]);
  useEffect(() => setEntries([]), [version, page]);
  const run = (code: string) => {
    log("input", code);
    frame.current?.contentWindow?.postMessage({ carnetEval: code }, "*");
  };
  const problems = entries.filter(isProblem).length;
  const previewed = layout !== "code" && !!page;

  // ---------- Clavier ----------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector(".modal-backdrop") || !inActivePane(root.current)) return;
      const key = e.key.toLowerCase();
      // Ctrl P et Ctrl S n'ont pas d'autre usage sur cette page. Les suivantes gardent leur sens
      // dans le titre ou l'assistant ; un fichier choisi dans la barre latérale compte comme ici.
      const at = document.activeElement;
      const inside = root.current?.contains(at) || at === document.body || !!at?.closest(".code-row");
      if (key === "p" && !e.shiftKey) setQuick(true);
      else if (key === "s" && !e.shiftKey) void flush(pageId).catch(() => {});
      else if (!inside) return;
      else if (key === "f" && e.shiftKey) {
        change({ explorer: true, ...(layout === "preview" && { layout: "split" }) });
        setMode("search");
        setSearches((n) => n + 1);
      } else if (key === "b" && !e.shiftKey) change({ explorer: !settings.explorer });
      else if (key === "w" && !e.shiftKey && active) closeTab(pageId, active);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    // Avant les raccourcis de Carnet : Ctrl Maj F cherche dans les fichiers au lieu du mode focus.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pageId, active, layout, settings.explorer, change, closeTab]);

  const menuAt = (e: MouseEvent, items: MenuItem[]) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, items });
  };
  const tabItems = (path: string): MenuItem[] => [
    { icon: "close", label: t("Fermer"), onClick: () => closeTab(pageId, path) },
    ...(tabs.length > 1 ? [{ icon: "close" as const, label: t("Fermer les autres"), onClick: () => tabs.filter((p) => p !== path).forEach((p) => closeTab(pageId, p)) }] : []),
    ...entryItems(pageId, path, false, "explorer"),
  ];
  // Deux onglets du même nom se distinguent par leur dossier.
  const twins = useMemo(() => new Set(tabs.map(nameOf).filter((n, i, all) => all.indexOf(n) !== i)), [tabs]);
  const explorer = settings.explorer && layout !== "preview";

  if (link?.missing)
    return (
      <div ref={root} className="code-view">
        <div className="code-empty">
          <Icon name="folderCode" size={30} />
          <p>{t("Le dossier « {0} » n'est pas sur cet ordinateur, ou il a été déplacé.", link.path)}</p>
          <button className="btn" onClick={() => void openFolder(null, pageId).then((ok) => ok && onReload())}>
            {t("Choisir le dossier…")}
          </button>
        </div>
      </div>
    );

  return (
    <div ref={root} className={`code-view layout-${layout}${explorer ? "" : " no-explorer"}`} style={{ "--explorer": `${settings.explorerWidth}px`, "--preview": `${settings.previewWidth}%` } as CSSProperties}>
      <div className="code-bar">
        <button className={`icon-btn${settings.explorer ? " on" : ""}`} disabled={layout === "preview"} title={t("Afficher ou cacher l'explorateur (Ctrl B)")} aria-label={t("Explorateur")} aria-pressed={settings.explorer} onClick={() => change({ explorer: !settings.explorer })}>
          <Icon name="panelLeft" size={16} />
        </button>
        <div className="code-tabs" role="group" aria-label={t("Fichiers ouverts")}>
          {tabs.map((p) => (
            <div key={p} className={`code-tab${p === active ? " on" : ""}`} onContextMenu={(e) => menuAt(e, tabItems(p))} onAuxClick={(e) => e.button === 1 && closeTab(pageId, p)}>
              <button className="code-tab-name" aria-current={p === active ? "true" : undefined} title={p} onClick={() => open(pageId, p)}>
                <Icon name={fileIcon(p)} size={13} />
                {nameOf(p)}
                {twins.has(nameOf(p)) && <span className="muted">{parentOf(p) || "/"}</span>}
              </button>
              <button className="code-tab-close" tabIndex={-1} title={t("Fermer (Ctrl W)")} aria-label={t("Fermer {0}", nameOf(p))} onClick={() => closeTab(pageId, p)}>
                <Icon name="close" size={12} />
              </button>
            </div>
          ))}
        </div>
        <div className="segmented" role="group" aria-label={t("Affichage")}>
          {LAYOUTS.map(([id, label]) => (
            <button key={id} className={layout === id ? "on" : ""} aria-pressed={layout === id} onClick={() => change({ layout: id })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="code-panes">
        {explorer && (
          <>
            <Explorer pageId={pageId} doc={doc} mode={mode} onMode={setMode} focus={searches} linked={!!link} onReload={onReload} />
            <Divider label={t("Largeur de l'explorateur")} value={settings.explorerWidth} min={140} max={420} unit={(e, s) => s.value + e.clientX - s.x} onDrag={(explorerWidth) => change({ explorerWidth })} onReset={() => change({ explorerWidth: DEFAULTS.explorerWidth })} />
          </>
        )}
        <div className="code-main">
          <section
            className="code-edit"
            aria-label={t("Code")}
            // En capture : sinon l'éditeur insère le fichier déposé comme du texte.
            onDragOverCapture={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
            onDropCapture={(e) => e.dataTransfer.types.includes("Files") && dropInCode(e, pageId, active ? parentOf(active) : "")}
          >
            <div className="code-host" ref={host} hidden={!editable} />
            {file?.base64 && (
              <div className="code-binary">
                {isImage(file.path) && <img src={`data:${imageMime(file.path)};base64,${file.content}`} alt={file.path} />}
                <p className="muted">{t("Fichier binaire : utilisable dans la page avec son chemin, « {0} ».", file.path)}</p>
              </div>
            )}
            {!file && (
              <div className="code-empty">
                <Icon name="folderCode" size={30} />
                <p>{doc.files.length ? t("Choisis un fichier dans l'explorateur.") : t("Ce dossier est vide. Crée un fichier ou glisse-en depuis l'ordinateur.")}</p>
                <dl>
                  <dt>Ctrl P</dt>
                  <dd>{t("Ouvrir un fichier")}</dd>
                  <dt>{t("Ctrl Maj F")}</dt>
                  <dd>{t("Rechercher dans les fichiers")}</dd>
                  <dt>Ctrl B</dt>
                  <dd>{t("Afficher ou cacher l'explorateur")}</dd>
                </dl>
              </div>
            )}
          </section>
          {layout === "split" && (
            <Divider
              label={t("Largeur de l'aperçu")}
              reverse
              value={settings.previewWidth}
              min={15}
              max={85}
              unit={(e, s) => s.value - ((e.clientX - s.x) / (e.currentTarget.parentElement!.clientWidth || 1)) * 100}
              onDrag={(previewWidth) => change({ previewWidth })}
              onReset={() => change({ previewWidth: DEFAULTS.previewWidth })}
            />
          )}
          {layout !== "code" && (
            <section className="code-preview" aria-label={t("Aperçu")}>
              <header className="code-side-head">
                <span className="mono">{page ?? t("Aperçu")}</span>
                <div className="segmented code-devices" role="group" aria-label={t("Taille de l'écran")}>
                  {DEVICES.map((d) => (
                    <button key={d.id} className={device === d.id ? "on" : ""} title={d.label} aria-label={d.label} aria-pressed={device === d.id} onClick={() => setDevice(d.id)}>
                      <Icon name={d.icon} size={13} />
                    </button>
                  ))}
                </div>
                <button className="icon-btn small" title={t("Recharger l'aperçu")} aria-label={t("Recharger l'aperçu")} onClick={() => setVersion((v) => v + 1)}>
                  <Icon name="refresh" size={14} />
                </button>
                {page && !locked && (
                  <button className="icon-btn small" title={t("Ouvrir dans le navigateur")} aria-label={t("Ouvrir dans le navigateur")} onClick={() => void openInBrowser(pageId, page)}>
                    <Icon name="external" size={14} />
                  </button>
                )}
              </header>
              {page ? (
                <Frame key={`${page}?${version}`} ref={frame} title={t("Aperçu de {0}", page)} src={`${codeUrl(pageId, page)}?v=${version}`} width={DEVICES.find((d) => d.id === device)?.width ?? null} />
              ) : (
                <p className="muted pad">{t("Ajoute un fichier .html pour voir un aperçu.")}</p>
              )}
            </section>
          )}
        </div>
      </div>
      {consoleOpen && (
        <Console
          entries={entries}
          onRun={previewed ? run : null}
          onClear={() => setEntries([])}
          onClose={() => setConsoleOpen(false)}
          onGo={(e) => open(pageId, e.file, { line: e.line || 1 })}
        />
      )}
      <footer className="code-status">
        <button className={problems ? "bad" : ""} aria-expanded={consoleOpen} onClick={() => setConsoleOpen(!consoleOpen)}>
          <Icon name={problems ? "alert" : "terminal"} size={13} /> {problems ? plural(problems, "{0} erreur", "{0} erreurs") : t("Console")}
        </button>
        {link && (
          <span className="code-link" title={`${link.path}\n${t("Dossier de l'ordinateur : modifié sur place, hors des sauvegardes de Carnet.")}`}>
            <Icon name="folder" size={13} />
            <bdi>{link.path}</bdi>
            {link.hidden > 0 && ` · ${plural(link.hidden, "{0} fichier trop gros non montré", "{0} fichiers trop gros non montrés")}`}
          </span>
        )}
        <span className="grow" />
        {cursor && file && (
          <>
            <span>
              {t("Ligne {0}, colonne {1}", cursor.line, cursor.column)}
              {cursor.selected > 0 && ` · ${plural(cursor.selected, "{0} caractère sélectionné", "{0} caractères sélectionnés")}`}
            </span>
            <button aria-pressed={wrap} title={t("Couper les longues lignes à l'écran")} onClick={() => change({ wrap: !wrap })}>
              {wrap ? t("Retour à la ligne") : t("Lignes entières")}
            </button>
            <span>{languageName(file.path)}</span>
          </>
        )}
      </footer>
      {quick && (
        <QuickOpen
          paths={doc.files.map((f) => f.path)}
          onClose={() => setQuick(false)}
          onOpen={(p) => {
            setQuick(false);
            open(pageId, p);
            if (layout === "preview") change({ layout: "split" });
            requestAnimationFrame(() => view.current?.focus());
          }}
        />
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}
