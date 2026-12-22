/** Export d'une page en un seul fichier HTML lisible partout (images incluses). */
import { lang, locale, t as tl } from "../../i18n";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const CSS = `
body { margin: 0; background: #fbfaf7; color: #2b2a28; font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; }
main { max-width: 720px; margin: 0 auto; padding: 56px 24px 80px; }
h1.title { font-size: 2.3em; line-height: 1.15; margin: 0 0 .6em; }
h1, h2, h3 { line-height: 1.25; margin: 1.4em 0 .4em; }
img { max-width: 100%; border-radius: 8px; }
pre { background: #f1efea; padding: 12px 14px; border-radius: 8px; overflow: auto; font-size: 14px; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
blockquote { margin: 0; padding-left: 14px; border-left: 3px solid #e3e0d8; color: #6b6962; }
table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #e3e0d8; padding: 6px 10px; text-align: left; }
ul[data-type="taskList"] { list-style: none; padding-left: 4px; }
ul[data-type="taskList"] li { display: flex; gap: 8px; } ul[data-type="taskList"] li > label { flex: none; }
ul[data-type="taskList"] li > div > p { margin: 0; }
input[type="checkbox"] { accent-color: #e86f3d; opacity: 1; width: 15px; height: 15px; margin-top: 5px; }
li[data-checked="true"] > div { text-decoration: line-through; color: #9a978f; }
div[data-type="columns"] { display: grid; grid-template-columns: var(--cols); gap: 28px; margin: .6em 0; }
div[data-type="column"] { min-width: 0; } div[data-type="column"] > :first-child { margin-top: 0; }
@media screen and (max-width: 620px) { div[data-type="columns"] { grid-template-columns: minmax(0, 1fr); gap: 0; } }
mark { border-radius: 3px; padding: 0 2px; }
a { color: #c45a2b; }
footer { margin-top: 48px; color: #9a978f; font-size: 12px; }
@media (prefers-color-scheme: dark) {
  body { background: #1d1d1f; color: #e8e6e1; } pre { background: #2a2a2d; } blockquote { border-color: #3a3a3e; color: #a9a69f; }
  td, th { border-color: #3a3a3e; } a { color: #f08a5d; }
}`;

export function buildHtml(title: string, body: string, date = new Date()): string {
  const t = esc(title);
  return `<!DOCTYPE html>
<html lang="${lang()}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<h1 class="title">${t}</h1>
${body}
<footer>${esc(tl("Exporté de Carnet le {0}", date.toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" })))}</footer>
</main>
</body>
</html>
`;
}

/** Remplace les images du coffre par leur contenu (data URL), pour un fichier autonome. */
export async function inlineImages(html: string): Promise<string> {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement;
  await Promise.all(
    Array.from(root.querySelectorAll("img")).map(async (img) => {
      const src = img.getAttribute("src");
      if (!src || src.startsWith("data:") || /^https?:/i.test(src)) return;
      try {
        const blob = await (await fetch(src)).blob();
        const url = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result));
          r.onerror = () => rej(r.error);
          r.readAsDataURL(blob);
        });
        img.setAttribute("src", url);
      } catch {
        /* image illisible : on garde le lien d'origine */
      }
    }),
  );
  // Cases à cocher : figées, pour un document en lecture.
  root.querySelectorAll('input[type="checkbox"]').forEach((c) => c.setAttribute("onclick", "return false"));
  return root.innerHTML;
}
