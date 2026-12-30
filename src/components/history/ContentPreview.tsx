import { generateHTML, type JSONContent } from "@tiptap/core";
import { lazy, Suspense, useMemo } from "react";
import type { PageKind } from "../../api/types";
import { t } from "../../i18n";
import type { DrawingScene } from "../drawing/DrawingView";
import { buildExtensions } from "../editor/extensions";
import { normalizeCode } from "../code/model";
import { normalize, toMarkdownList } from "../mindmap/model";
import { DatabasePreview } from "./Changes";

const DrawingPreview = lazy(() => import("../drawing/DrawingPreview"));

/** Contenu d'une page en lecture seule : version de l'historique, page d'une sauvegarde. */
export function ContentPreview({ kind, data }: { kind: PageKind; data: unknown }) {
  const extensions = useMemo(() => buildExtensions(), []);
  const html = useMemo(() => {
    if (kind !== "document") return null;
    try {
      return generateHTML(data as JSONContent, extensions);
    } catch {
      return null;
    }
  }, [data, kind, extensions]);
  if (html !== null) return <div className="editor readonly" dangerouslySetInnerHTML={{ __html: html }} />;
  if (kind === "drawing")
    return (
      <Suspense fallback={<p className="muted">{t("Chargement…")}</p>}>
        <DrawingPreview scene={data as Partial<DrawingScene>} />
      </Suspense>
    );
  if (kind === "database") return <DatabasePreview data={data} />;
  if (kind === "mindmap") return <pre className="mindmap-preview">{toMarkdownList(normalize(data).root, true)}</pre>;
  if (kind === "code")
    return (
      <div className="code-history">
        {normalizeCode(data).files.map((f) => (
          <details key={f.path} open={!f.base64}>
            <summary className="mono">{f.path}</summary>
            <pre>{f.base64 ? t("Fichier binaire") : f.content}</pre>
          </details>
        ))}
      </div>
    );
  return <p className="muted">{t("Aperçu indisponible.")}</p>;
}
