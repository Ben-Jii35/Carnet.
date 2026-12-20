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

/** Préfixe interne : `[[§<pageId>]]` vise directement une page importée. */
export const ID_REF = "§";

function joinPath(fromFile: string, rel: string): string {
  const parts = fromFile.split("/").slice(0, -1);
  for (const seg of rel.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Liens Markdown vers un autre fichier importé (`[Texte](Dossier/Page%20abc.md#titre)`, Notion
 * et Obsidian) → `[[§<page>#titre]]`, relié ensuite par {@link linkWikiRefs}.
 * Les liens web et les images ne sont pas touchés.
 */
export function rewriteFileLinks(md: string, fromPath: string, resolvePath: (path: string) => string | null): string {
  return md.replace(/(!?)\[([^\]\n]*)\]\((<[^>\n]+>|[^)\s]+)\)/g, (all, bang: string, _text: string, raw: string) => {
    if (bang) return all;
    const target = raw.replace(/^<|>$/g, "");
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) return all;
    const [file, anchor] = target.split("#");
    if (!/\.(md|markdown)$/i.test(file)) return all;
    const id = resolvePath(joinPath(fromPath, decode(file))) ?? resolvePath(decode(file));
    if (!id) return all;
    return `[[${ID_REF}${id}${anchor ? `#${decode(anchor)}` : ""}]]`;
  });
}

/**
 * Notion écrit les propriétés d'une ligne de base en tête de page (`Statut: Fait`) :
 * on retire ces lignes quand leur nom est une colonne de la base.
 */
export function stripNotionProps(md: string, keys: string[]): string {
  const known = new Set(keys.map((k) => k.trim().toLowerCase()));
  const lines = md.replace(/^\s+/, "").split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const m = /^([^:\n]{1,60}):\s/.exec(lines[i]) ?? /^([^:\n]{1,60}):$/.exec(lines[i]);
    if (!m || !known.has(m[1].trim().toLowerCase())) break;
    i++;
  }
  return i ? lines.slice(i).join("\n").replace(/^\s+/, "") : md;
}
