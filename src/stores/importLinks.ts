// Import d'un dossier Markdown (Obsidian, Logseq…) : en-tête YAML retiré, [[liens]] reliés.
import type { JSONContent } from "@tiptap/core";

/** Retire l'en-tête YAML (`---` … `---`) en début de fichier. */
export function stripFrontmatter(md: string): string {
  const m = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(---|\.\.\.)[ \t]*(\r?\n|$)/.exec(md);
  return m ? md.slice(m[0].length) : md;
}

const WIKI = /\[\[([^\]|#\n]+)(#[^\]|\n]*)?(?:\|([^\]\n]+))?\]\]/g;

/**
 * Remplace `[[Titre]]`, `[[Titre|alias]]` et `[[Titre#section]]` par de vrais liens de page
 * quand `resolve` connaît le titre ; le texte reste tel quel sinon.
 */
export function linkWikiRefs(doc: JSONContent, resolve: (title: string) => { id: string; title: string } | null): JSONContent {
  const walk = (n: JSONContent): JSONContent => {
    if (!n.content) return n;
    const content: JSONContent[] = [];
    for (const c of n.content) {
      if (c.type !== "text" || !c.text || !c.text.includes("[[") || c.marks?.some((m) => m.type === "code")) {
        content.push(walk(c));
        continue;
      }
      let last = 0;
      for (const m of c.text.matchAll(WIKI)) {
        const target = resolve(m[1].trim());
        if (!target) continue;
        if (m.index! > last) content.push({ ...c, text: c.text.slice(last, m.index) });
        const anchor = m[2] ? m[2].slice(1).trim() : "";
        content.push({ type: "pageLink", attrs: { pageId: target.id, label: target.title, ...(anchor ? { anchor } : {}) } });
        last = m.index! + m[0].length;
      }
      if (last < c.text.length) content.push(last ? { ...c, text: c.text.slice(last) } : c);
    }
    return { ...n, content };
  };
  return walk(doc);
}
