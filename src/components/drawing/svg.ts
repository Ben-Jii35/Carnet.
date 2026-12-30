import { exportToSvg } from "@excalidraw/excalidraw";
import { loadFiles, type DrawingScene } from "./DrawingView";

/** Dessin enregistré → SVG autonome, images du coffre comprises. */
export async function sceneToSvg(scene: Partial<DrawingScene>, dark = false): Promise<SVGSVGElement> {
  const files = await loadFiles(scene.files ?? {});
  return exportToSvg({
    elements: (scene.elements ?? []).filter((e) => !e.isDeleted) as never,
    appState: { ...scene.appState, exportBackground: true, exportWithDarkMode: dark } as never,
    files: files as never,
    exportPadding: 16,
  });
}
