// Web clipper : une page web devient une page Carnet (article simplifié, images rangées dans le coffre).
import type { JSONContent } from "@tiptap/core";
import { api } from "../api";
import type { PageMeta } from "../api/types";
import { htmlToDoc } from "../components/editor/markdown";
import { useApp } from "./app";
import { displayTitle } from "./tree";
import { locale, t } from "../i18n";

export interface ClipInput {
  url: string;
  title: string;
  /** HTML de l'article ou de la sélection. */
  html: string;
  byline?: string | null;
  siteName?: string | null;
  selection?: boolean;
}

export const CLIP_FOLDER = t("Pages web");

/** Rend absolues les adresses des liens et images, retire scripts, styles et formulaires. */
export function cleanArticleHtml(html: string, base: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.querySelectorAll("script, style, noscript, form, button, input, select, textarea, iframe:not([src*='youtube']), svg, canvas, template").forEach((n) => n.remove());
  const abs = (v: string | null) => {
    if (!v) return null;
    try {
      return new URL(v, base).href;
    } catch {
      return null;
    }
  };
  doc.querySelectorAll("a[href]").forEach((a) => {
    const href = abs(a.getAttribute("href"));
    if (href && /^(https?|mailto):/i.test(href)) a.setAttribute("href", href);
    else a.removeAttribute("href");
  });
  doc.querySelectorAll("img").forEach((img) => {
    // Images chargées à la demande : la vraie adresse est souvent dans data-src ou srcset.
    const lazy = img.getAttribute("data-src") ?? img.getAttribute("data-original") ?? bestSrcset(img.getAttribute("srcset") ?? img.getAttribute("data-srcset"));
    const src = abs(lazy ?? img.getAttribute("src"));
    if (!src || !/^https?:/i.test(src)) return img.remove();
    img.setAttribute("src", src);
    img.removeAttribute("srcset");
  });
  // Une image dans un lien ou une figure passe au niveau bloc (l'éditeur la garde ainsi).
  doc.querySelectorAll("figure").forEach((f) => {
    const cap = f.querySelector("figcaption")?.textContent?.trim();
    const img = f.querySelector("img");
    if (img && cap && !img.getAttribute("alt")) img.setAttribute("alt", cap);
  });
  return doc.body.innerHTML;
}

function bestSrcset(srcset: string | null): string | null {
  if (!srcset) return null;
  const items = srcset
    .split(",")
    .map((s) => s.trim().split(/\s+/))
    .filter((p) => p[0])
    .map(([u, w]) => ({ u, w: parseFloat(w ?? "1") || 1 }));
  items.sort((a, b) => b.w - a.w);
  return items[0]?.u ?? null;
}

/** Extrait l'article principal d'une page complète (Readability, comme le mode lecture de Firefox). */
export async function extractArticle(html: string, url: string): Promise<ClipInput> {
  const { Readability } = await import("@mozilla/readability");
  const doc = new DOMParser().parseFromString(html, "text/html");
  const base = doc.createElement("base");
  base.href = url;
  doc.head.prepend(base);
  const art = new Readability(doc, { keepClasses: false }).parse();
  const fallbackTitle = doc.querySelector("title")?.textContent?.trim() ?? new URL(url).hostname;
  if (!art?.content) return { url, title: fallbackTitle, html: doc.body?.innerHTML ?? "" };
  return { url, title: art.title?.trim() || fallbackTitle, html: art.content, byline: art.byline, siteName: art.siteName };
}

/** En-tête de la page : source, auteur, date d'enregistrement. */
export function sourceBlock(c: ClipInput, now = new Date()): JSONContent {
  const host = (() => {
    try {
      return new URL(c.url).hostname.replace(/^www\./, "");
    } catch {
      return c.url;
    }
  })();
  const date = now.toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  const meta = [c.byline?.trim(), t("enregistré le {0}", date)].filter(Boolean).join(" · ");
  return {
    type: "paragraph",
    content: [
      { type: "text", text: t("Source : ") },
      { type: "text", text: c.siteName?.trim() || host, marks: [{ type: "link", attrs: { href: c.url } }] },
      { type: "text", text: ` · ${meta}`, marks: [{ type: "italic" }] },
    ],
  };
}

/** Télécharge les images distantes dans le coffre (en parallèle, 4 à la fois). Celles qui échouent restent en ligne. */
async function localizeImages(doc: JSONContent): Promise<void> {
  const imgs: JSONContent[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "image" && typeof n.attrs?.src === "string" && /^https?:/i.test(n.attrs.src)) imgs.push(n);
    n.content?.forEach(walk);
  };
  walk(doc);
  let i = 0;
  const worker = async () => {
    while (i < imgs.length) {
      const n = imgs[i++];
      try {
        const info = await api.fileImportUrl(String(n.attrs!.src));
        n.attrs = { ...n.attrs, fileId: info.id, src: null };
      } catch {
        /* image gardée en ligne */
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, imgs.length) }, worker));
}

async function clipFolder(): Promise<string> {
  const { pages } = useApp.getState();
  // Où qu'il soit rangé : un dossier « Pages web » déplacé n'est pas recréé à la racine.
  const all = pages.filter((p) => p.kind === "folder" && p.trashedAt === null && p.title === CLIP_FOLDER);
  const found = all.find((p) => p.parentId === null) ?? all[0];
  return found ? found.id : (await api.pageCreate(null, CLIP_FOLDER, "folder")).id;
}

/** Crée la page à partir d'un article déjà extrait (extension ou adresse), dans `parentId` ou le dossier « Pages web ». */
export async function savePage(c: ClipInput, parentId: string | null = null): Promise<PageMeta> {
  const body = htmlToDoc(cleanArticleHtml(c.html, c.url));
  const doc: JSONContent = { type: "doc", content: [sourceBlock(c), ...(body.content ?? []).filter((n) => !(n.type === "paragraph" && !n.content?.length))] };
  await localizeImages(doc);
  const page = await api.pageCreate(parentId ?? (await clipFolder()), c.title.trim().slice(0, 200) || t("Page web"));
  await api.pageSaveContent(page.id, doc);
  return page;
}

/** Enregistre la page web à cette adresse, dans `parentId` ou le dossier « Pages web ». */
export async function clipUrl(url: string, parentId: string | null = null): Promise<PageMeta | null> {
  const { toast, fail, refreshPages, openPage } = useApp.getState();
  let u = url.trim();
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  try {
    toast(t("Enregistrement de la page…"));
    const fetched = await api.webFetch(u);
    const page = await savePage(await extractArticle(fetched.html, fetched.url), parentId);
    await refreshPages();
    openPage(page.id);
    const folder = useApp.getState().pages.find((p) => p.id === page.parentId);
    toast(t("Page enregistrée dans « {0} »", folder ? displayTitle(folder) : CLIP_FOLDER));
    return page;
  } catch (e) {
    fail(e);
    return null;
  }
}

/** Page reçue de l'extension : enregistrée sans changer de vue, avec un lien pour l'ouvrir. */
export async function receiveClip(c: ClipInput): Promise<void> {
  const { toast, fail, refreshPages, openPage, vault } = useApp.getState();
  if (!vault) return;
  try {
    const page = await savePage(c);
    await refreshPages();
    toast(`${c.selection ? t("Sélection enregistrée") : t("Page enregistrée")} : ${page.title}`, "info", { label: t("Ouvrir"), run: () => openPage(page.id) });
  } catch (e) {
    fail(e);
  }
}
