import { useEffect, useRef } from "react";
import { exportToSvg } from "@excalidraw/excalidraw";
import { useApp } from "../../stores/app";
import { loadFiles, type DrawingScene } from "./DrawingView";

/** Image d'un dessin enregistré, sans pouvoir le modifier (historique des versions). */
export default function DrawingPreview({ scene }: { scene: Partial<DrawingScene> }) {
  const box = useRef<HTMLDivElement>(null);
  const fail = useApp((s) => s.fail);
  useEffect(() => {
    let alive = true;
    loadFiles(scene.files ?? {})
      .then((files) =>
        exportToSvg({
          elements: (scene.elements ?? []).filter((e) => !e.isDeleted) as never,
          appState: { ...scene.appState, exportBackground: true, exportWithDarkMode: false } as never,
          files: files as never,
          exportPadding: 16,
        }),
      )
      .then((svg) => alive && box.current?.replaceChildren(svg))
      .catch((e) => alive && fail(e));
    return () => {
      alive = false;
    };
  }, [scene, fail]);
  return <div className="drawing-preview" ref={box} />;
}
