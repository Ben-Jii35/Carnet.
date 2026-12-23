import { convertToExcalidrawElements, exportToCanvas } from "@excalidraw/excalidraw";
import "./assets";

type Shape = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const convert = (skeletons: Shape[]) => convertToExcalidrawElements(skeletons as never, { regenerateIds: false }) as unknown as Shape[];

let fonts: Promise<unknown> | null = null;

/** Complète des formes décrites en quelques champs, textes mesurés dans la police du dessin. */
export async function converter(): Promise<typeof convert> {
  // Un premier rendu charge la police : sans elle, les textes seraient mesurés de travers.
  fonts ??= exportToCanvas({ elements: convert([{ type: "text", x: 0, y: 0, text: "Aé œ ?" }]) as never, files: null }).catch(() => (fonts = null));
  await fonts;
  return convert;
}
