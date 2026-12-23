// Réponse du modèle : du texte, et des balises `<edit>` lues ensuite selon la sorte de page visée.

export interface Tag {
  attrs: Record<string, string>;
  body: string;
}

export interface Reply {
  /** Ce qui s'affiche dans la conversation (sans les balises). */
  text: string;
  tags: Tag[];
  /** Une balise n'est pas refermée : réponse en cours, ou coupée. */
  open: boolean;
}

/** Ce qu'ont donné les modifications d'une page. */
export interface ApplyResult {
  applied: number;
  /** Modifications impossibles : élément inconnu, protégé, ou changé entre-temps. */
  skipped: number;
  /** Raisons utiles à l'utilisateur, et au modèle pour se corriger. */
  problems?: string[];
}

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function readAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of src.matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/>]+))/g)) out[m[1].toLowerCase()] = unescape(m[2] ?? m[3] ?? m[4]).trim();
  return out;
}

/** Sépare le texte et les balises. Fonctionne aussi sur une réponse en cours d'arrivée. */
export function parseReply(raw: string): Reply {
  // Réflexion écrite en clair par certains modèles locaux.
  const src = raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
  const tags: Tag[] = [];
  let text = "";
  let open = false;
  let at = 0;
  for (;;) {
    const start = src.slice(at).search(/<edit\b/);
    if (start < 0) {
      // Début de balise encore incomplet (« <ed ») : pas affiché.
      text += src.slice(at).replace(/<(e(d(i(t)?)?)?)?$/, "");
      break;
    }
    text += src.slice(at, at + start);
    const tagAt = at + start + 5;
    // Un « > » entre guillemets (titre, nom de colonne) ne ferme pas la balise.
    const quoted = /^(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(src.slice(tagAt));
    const tagEnd = quoted ? tagAt + quoted[0].length - 1 : src.indexOf(">", tagAt);
    if (tagEnd < 0) {
      open = true;
      break;
    }
    const attrs = src.slice(tagAt, tagEnd);
    let body = "";
    at = tagEnd + 1;
    if (!attrs.trimEnd().endsWith("/")) {
      const close = src.indexOf("</edit>", at);
      if (close < 0) {
        open = true;
        break;
      }
      body = src.slice(at, close);
      at = close + "</edit>".length;
    }
    tags.push({ attrs: readAttrs(attrs), body });
  }
  return { text: text.replace(/\n{3,}/g, "\n\n").trim(), tags, open };
}

/** Certains modèles entourent tout le contenu d'un bloc ``` : on le retire. */
export function unfence(body: string): string {
  const m = /^\s*```\w*\s*\n([\s\S]*?)\n```\s*$/.exec(body);
  return m ? m[1] : body;
}

/** Corps JSON d'une balise ; `undefined` s'il est illisible. */
export function readJson(body: string): unknown {
  const src = unfence(body).trim();
  // Virgule en trop avant une fermeture : fréquente avec les petits modèles.
  for (const s of [src, src.replace(/,(\s*[}\]])/g, "$1")]) {
    try {
      return JSON.parse(s);
    } catch {
      // Essai suivant.
    }
  }
  return undefined;
}

export type Fields = Record<string, unknown>;
export const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);

/** Un objet JSON ou une liste d'objets ; `null` si le corps est autre chose. */
export function readObjects(body: string): Fields[] | null {
  const v = readJson(body);
  const list = Array.isArray(v) ? v : [v];
  return list.length && list.every(isObject) ? list : null;
}

/** Numéros d'éléments : « 3 », « 2,5 », « 3-8 ». `null` si c'est illisible. */
export function readNumbers(s: string | undefined): number[] | null {
  const out = new Set<number>();
  for (const part of (s ?? "").split(",")) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
    if (!m) return null;
    const [a, b] = [Number(m[1]), Number(m[2] ?? m[1])];
    if (a < 1 || b < a || b - a > 10_000) return null;
    for (let i = a; i <= b; i++) out.add(i);
  }
  return [...out];
}

const COLOR = /^(#[0-9a-f]{3,8}|transparent|[a-z]{3,20})$/i;
export const readColor = (v: unknown): string | null => (typeof v === "string" && COLOR.test(v.trim()) ? v.trim().toLowerCase() : null);
