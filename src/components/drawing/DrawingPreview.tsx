import { useEffect, useRef } from "react";
import { useApp } from "../../stores/app";
import type { DrawingScene } from "./DrawingView";
import { sceneToSvg } from "./svg";

/** Image d'un dessin enregistré, sans pouvoir le modifier (historique des versions). */
export default function DrawingPreview({ scene }: { scene: Partial<DrawingScene> }) {
  const box = useRef<HTMLDivElement>(null);
  const fail = useApp((s) => s.fail);
  useEffect(() => {
    let alive = true;
    sceneToSvg(scene)
      .then((svg) => alive && box.current?.replaceChildren(svg))
      .catch((e) => alive && fail(e));
    return () => {
      alive = false;
    };
  }, [scene, fail]);
  return <div className="drawing-preview" ref={box} />;
}
