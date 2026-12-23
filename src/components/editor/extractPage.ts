import type { Editor, JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { api } from "../../api";
import { unwrapSingleColumns } from "./extensions/Columns";
import { useApp } from "../../stores/app";
import { t as tl } from "../../i18n";

/** Titre de la nouvelle page : la première ligne non vide, coupée proprement vers 60 caractères. */
export function extractTitle(text: string, max = 60): string {
  const line = text.split(/\n/).map((l) => l.replace(/\s+/g, " ").trim()).find(Boolean) ?? "";
  if (line.length <= max) return line.replace(/[.:;,]+$/, "");
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

/** Si le premier bloc est un titre identique au titre de la page, il ferait doublon : on le retire. */
export function dropTitleBlock(content: JSONContent[], title: string): JSONContent[] {
  const first = content[0];
  if (content.length > 1 && first?.type === "heading") {
    const text = (first.content ?? []).map((c) => c.text ?? "").join("").trim();
    if (text === title) return content.slice(1);
  }
  return content;
}

/** Déplace la sélection dans une nouvelle sous-page et la remplace par un lien vers elle. */
export async function extractSelectionToPage(editor: Editor, pageId: string) {
  const { state } = editor;
  const { from, to, empty } = state.selection;
  if (empty) return;
  const title = extractTitle(state.doc.textBetween(from, to, "\n", (leaf) => String(leaf.attrs.label ?? ""))) || tl("Sans titre");
  const content = dropTitleBlock(unwrapSingleColumns(state.selection.content().content.toJSON() as JSONContent[]), title);
  const app = useApp.getState();
  try {
    const page = await api.pageCreate(pageId, title);
    await api.pageSaveContent(page.id, { type: "doc", content });
    app.upsertPage(page);
    editor
      .chain()
      .focus()
      .deleteSelection()
      .insertContent([{ type: "pageLink", attrs: { pageId: page.id, label: page.title } }, { type: "text", text: " " }])
      .run();
    app.toast(tl("Sélection déplacée dans « {0} »", page.title), "info", { label: tl("Ouvrir"), run: () => useApp.getState().openPage(page.id) });
  } catch (e) {
    app.fail(e);
  }
}

/** Déplace des blocs entiers dans une nouvelle sous-page ; un lien vers elle prend leur place. */
export async function extractBlocksToPage(editor: Editor, pageId: string, { from, to }: { from: number; to: number }) {
  const app = useApp.getState();
  const { doc } = editor.state;
  const blocks = doc.slice(from, to).content;
  const title = extractTitle(doc.textBetween(from, to, "\n")) || tl("Sans titre");
  try {
    const page = await api.pageCreate(pageId, title);
    await api.pageSaveContent(page.id, { type: "doc", content: dropTitleBlock(unwrapSingleColumns(blocks.toJSON() as JSONContent[]), title) });
    app.upsertPage(page);
    // La page a pu changer pendant l'enregistrement : on retrouve les blocs, sinon on n'y touche pas.
    const { state } = editor;
    let at = -1;
    state.doc.descendants((n: PMNode, pos) => {
      if (at < 0 && n === blocks.firstChild) at = pos;
      return at < 0;
    });
    const { pageLink, paragraph } = state.schema.nodes;
    if (at >= 0 && state.doc.nodeAt(at) && at + blocks.size <= state.doc.content.size && state.doc.slice(at, at + blocks.size).content.eq(blocks))
      editor.view.dispatch(
        state.tr
          .replaceWith(at, at + blocks.size, paragraph.create(null, [pageLink.create({ pageId: page.id, label: page.title }), state.schema.text(" ")]))
          .setMeta("hideDragHandle", true),
      );
    app.toast(tl("Bloc déplacé dans « {0} »", page.title), "info", { label: tl("Ouvrir"), run: () => useApp.getState().openPage(page.id) });
  } catch (e) {
    app.fail(e);
  }
}

/** Titre et corps d'un texte collé : un titre Markdown en tête devient le titre de la page. */
export function splitClipboard(text: string): { title: string; body: string } {
  const lines = text.split(/\n/);
  const first = lines.find((l) => l.trim()) ?? "";
  const heading = /^#{1,3}\s+(.+)/.exec(first.trim());
  const title = extractTitle(heading ? heading[1] : first.replace(/^[-*>#\s]+|^\[[ xX]\]\s*/g, "")) || tl("Sans titre");
  return { title, body: heading ? lines.slice(lines.indexOf(first) + 1).join("\n") : text };
}

/** Nouvelle page à partir du texte du presse-papiers (Markdown mis en forme, titre = premier titre ou première ligne). */
export async function pageFromClipboard() {
  const app = useApp.getState();
  try {
    const text = (await navigator.clipboard.readText()).trim();
    if (!text) return app.toast(tl("Le presse-papiers est vide"));
    const { markdownToDoc } = await import("./markdown");
    const { title, body } = splitClipboard(text);
    const page = await api.pageCreate(null, title);
    const { linkWikiRefs } = await import("../../stores/importLinks");
    const byTitle = new Map(app.pages.filter((p) => p.trashedAt === null && p.kind !== "folder").map((p) => [p.title.toLowerCase(), { id: p.id, title: p.title }]));
    await api.pageSaveContent(page.id, linkWikiRefs(markdownToDoc(body), (t) => byTitle.get(t.toLowerCase()) ?? null));
    app.upsertPage(page);
    app.openPage(page.id);
  } catch (e) {
    app.fail(e);
  }
}
