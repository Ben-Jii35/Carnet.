// Image d'un dessin ou d'une carte mentale, pour l'afficher dans une page et l'exporter avec elle.
import { api } from "../../api";
import { layout, normalize, toSvg } from "../mindmap/model";
import type { DrawingScene } from "../drawing/DrawingView";
import { liveCanvas } from "./livePages";

export type CanvasKind = "drawing" | "mindmap";

const encode = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Adresse `data:` de l'image, ou `null` si la page est encore vide. */
export async function canvasImage(pageId: string, kind: CanvasKind, title: string, dark = false): Promise<string | null> {
  // Ouverte à côté, elle a peut-être changé depuis son dernier enregistrement.
  const data = liveCanvas(pageId)?.get() ?? (await api.pageGetContent(pageId)).data;
  if (kind === "mindmap") {
    const doc = normalize(data, title);
    if (!doc.root.children.length && !doc.root.text) return null;
    return encode(toSvg(doc, layout(doc.root), { dark }));
  }
  const scene = data as Partial<DrawingScene>;
  if (!scene.elements?.some((e) => !e.isDeleted)) return null;
  const { sceneToSvg } = await import("../drawing/svg");
  return encode(new XMLSerializer().serializeToString(await sceneToSvg(scene, dark)));
}
