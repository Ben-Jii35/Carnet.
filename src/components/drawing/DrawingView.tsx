import { CaptureUpdateAction, Excalidraw, MainMenu, exportToBlob, exportToSvg, getSceneVersion } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { lang } from "../../i18n";
import { api, fileUrl } from "../../api";
import { importFile } from "../../api/importer";
import { useApp } from "../../stores/app";
import { scheduleDoc } from "../editor/autosave";
import { registerCanvas } from "../editor/livePages";
import "./assets";

type AnyObj = Record<string, unknown>;
/** Image d'un dessin : le contenu est un fichier du coffre, pas un dataURL dans le JSON. */
type StoredFile = { vaultFileId: string; mimeType: string; created?: number };
export type DrawingScene = { elements: AnyObj[]; appState: AnyObj; files: Record<string, StoredFile> };

export type DrawingHandle = {
  exportPng: () => Promise<Blob>;
  exportSvg: () => Promise<string>;
};

// Seuls ces réglages sont conservés : le reste (sélection, outil, zoom) est propre à la session.
const KEPT_APP_STATE = ["viewBackgroundColor", "gridModeEnabled", "currentItemFontFamily", "currentItemStrokeColor"] as const;

function pickAppState(s: AnyObj): AnyObj {
  const out: AnyObj = {};
  for (const k of KEPT_APP_STATE) if (s[k] !== undefined) out[k] = s[k];
  return out;
}

async function dataUrlFromVault(id: string): Promise<string> {
  const blob = await (await fetch(fileUrl(id))).blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Images d'un dessin, relues depuis le coffre dans la forme attendue par Excalidraw. */
export async function loadFiles(stored: Record<string, StoredFile>): Promise<AnyObj> {
  const files: AnyObj = {};
  for (const [id, f] of Object.entries(stored)) {
    try {
      files[id] = { id, mimeType: f.mimeType, dataURL: await dataUrlFromVault(f.vaultFileId), created: f.created ?? Date.now() };
    } catch {
      // Fichier manquant : l'image apparaîtra vide, la scène reste utilisable.
    }
  }
  return files;
}

function dataUrlToFile(dataURL: string, name: string): File {
  const [head, b64] = dataURL.split(",");
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? "application/octet-stream";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = mime.split("/")[1]?.replace("svg+xml", "svg").replace("jpeg", "jpg") ?? "bin";
  return new File([bytes], `${name}.${ext}`, { type: mime });
}

function useDark(): boolean {
  const theme = useApp((s) => s.config.theme);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
    const obs = new MutationObserver(() => setDark(document.documentElement.dataset.theme === "dark"));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, [theme]);
  return dark;
}

export default function DrawingView({
  pageId,
  initial,
  onReady,
}: {
  pageId: string;
  initial: unknown;
  onReady?: (h: DrawingHandle) => void;
}) {
  const fail = useApp((s) => s.fail);
  const dark = useDark();
  const scene = (initial ?? {}) as Partial<DrawingScene>;
  const [loaded, setLoaded] = useState<AnyObj | null>(null);
  const stored = useRef<Record<string, StoredFile>>({ ...(scene.files ?? {}) });
  const uploading = useRef(new Map<string, Promise<void>>());
  const lastVersion = useRef<number>(-1);
  const apiRef = useRef<{
    getSceneElements: () => readonly AnyObj[];
    getSceneElementsIncludingDeleted: () => readonly AnyObj[];
    getAppState: () => AnyObj;
    getFiles: () => AnyObj;
    updateScene: (scene: AnyObj) => void;
    scrollToContent: (target: readonly AnyObj[], opts: AnyObj) => void;
  } | null>(null);
  /** Retire le dessin des pages modifiables par l'assistant ; `null` tant que la scène n'est pas chargée. */
  const unregister = useRef<(() => void) | null>(null);

  // Chargement : les images sont relues depuis le coffre avant d'ouvrir la scène.
  useEffect(() => {
    let alive = true;
    (async () => {
      const files = await loadFiles(stored.current);
      if (!alive) return;
      lastVersion.current = getSceneVersion((scene.elements ?? []) as never);
      setLoaded({
        elements: scene.elements ?? [],
        appState: { ...(scene.appState ?? {}), collaborators: new Map() },
        files,
        scrollToContent: true,
      });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId]);

  // Lu tout de suite : au moment d'un nouvel essai, le dessin peut être fermé.
  const read = useCallback(async () => {
    const a = apiRef.current!;
    await Promise.all(uploading.current.values());
    const elements = a.getSceneElements() as AnyObj[];
    const used = new Set(elements.map((e) => e.fileId).filter(Boolean) as string[]);
    const files: Record<string, StoredFile> = {};
    for (const id of used) if (stored.current[id]) files[id] = stored.current[id];
    const doc: DrawingScene = { elements: elements.map((e) => ({ ...e })), appState: pickAppState(a.getAppState()), files };
    return doc;
  }, []);
  const save = useCallback((delay: number) => scheduleDoc(pageId, read, (doc) => api.pageSaveContent(pageId, doc), delay), [pageId, read]);

  // L'assistant peut modifier le dessin affiché, une fois la scène chargée (premier `onChange`).
  const register = useCallback(() => {
    unregister.current ??= registerCanvas(pageId, {
      get: () => ({ elements: apiRef.current!.getSceneElements(), appState: pickAppState(apiRef.current!.getAppState()), files: stored.current }),
      set: (doc) => {
        const a = apiRef.current!;
        const next = (doc as DrawingScene).elements;
        const ids = new Set(next.map((e) => e.id));
        // Un élément retiré est marqué supprimé, sinon Ctrl Z ne saurait pas le rendre.
        const gone = a.getSceneElementsIncludingDeleted().filter((e) => !ids.has(e.id));
        a.updateScene({
          elements: [...next, ...gone.map((e) => (e.isDeleted ? e : { ...e, isDeleted: true, version: Number(e.version) + 1 }))],
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
        if (a.getSceneElements().length) a.scrollToContent(a.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.7, maxZoom: 1 });
        save(300);
      },
    });
  }, [pageId, save]);
  useEffect(
    () => () => {
      unregister.current?.();
      unregister.current = null;
    },
    [pageId],
  );

  const onChange = useCallback(
    (elements: readonly AnyObj[], _appState: AnyObj, files: AnyObj) => {
      register();
      // Nouvelles images : copiées dans le coffre (dédupliquées par empreinte).
      for (const [id, f] of Object.entries(files as Record<string, { dataURL?: string; mimeType?: string; created?: number }>)) {
        if (stored.current[id] || uploading.current.has(id) || !f.dataURL) continue;
        const job = importFile(pageId, dataUrlToFile(f.dataURL, "dessin"))
          .then((info) => {
            stored.current[id] = { vaultFileId: info.id, mimeType: f.mimeType ?? info.mime, created: f.created };
            save(300);
          })
          .catch(fail)
          .finally(() => uploading.current.delete(id));
        uploading.current.set(id, job);
      }
      const v = getSceneVersion(elements as never);
      if (v === lastVersion.current) return;
      lastVersion.current = v;
      save(700);
    },
    [save, fail, register],
  );

  useEffect(() => {
    onReady?.({
      exportPng: async () => {
        const a = apiRef.current!;
        return exportToBlob({
          elements: a.getSceneElements() as never,
          appState: { ...a.getAppState(), exportBackground: true, exportWithDarkMode: false } as never,
          files: a.getFiles() as never,
          mimeType: "image/png",
          exportPadding: 24,
          getDimensions: (w: number, h: number) => ({ width: w * 2, height: h * 2, scale: 2 }),
        });
      },
      exportSvg: async () => {
        const a = apiRef.current!;
        const svg = await exportToSvg({
          elements: a.getSceneElements() as never,
          appState: { ...a.getAppState(), exportBackground: true, exportWithDarkMode: false } as never,
          files: a.getFiles() as never,
          exportPadding: 24,
        });
        return new XMLSerializer().serializeToString(svg);
      },
    });
  }, [onReady]);

  if (!loaded) return <div className="drawing loading" />;
  return (
    <div className="drawing">
      <Excalidraw
        excalidrawAPI={(a) => (apiRef.current = a as never)}
        initialData={loaded as never}
        onChange={onChange as never}
        langCode={lang() === "en" ? "en" : "fr-FR"}
        theme={dark ? "dark" : "light"}
        UIOptions={{
          canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false, toggleTheme: false },
          tools: { image: true },
        }}
      >
        <MainMenu>
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
      </Excalidraw>
    </div>
  );
}
