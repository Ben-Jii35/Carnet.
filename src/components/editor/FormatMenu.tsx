import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { useState } from "react";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { dueLabel, parseQuickTask } from "../agenda/dates";
import { Icon } from "../common/Icon";
import { askText } from "../common/prompt";
import { openExternal } from "../common/openExternal";
import { extractSelectionToPage } from "./extractPage";

/** Couleurs lisibles en clair comme en sombre. */
export const TEXT_COLORS = [
  { name: "Gris", value: "#8a8a8a" },
  { name: "Rouge", value: "#e5484d" },
  { name: "Orange", value: "#e8792b" },
  { name: "Vert", value: "#30a46c" },
  { name: "Bleu", value: "#3e7bfa" },
  { name: "Violet", value: "#8e4ec6" },
];
/** Surlignages semi-transparents : ils s'adaptent au fond. */
export const HIGHLIGHTS = [
  { name: "Jaune", value: "rgba(255, 212, 0, 0.35)" },
  { name: "Vert", value: "rgba(48, 164, 108, 0.28)" },
  { name: "Bleu", value: "rgba(62, 123, 250, 0.25)" },
  { name: "Rose", value: "rgba(229, 72, 140, 0.25)" },
  { name: "Violet", value: "rgba(142, 78, 198, 0.25)" },
];

const BLOCKS = [
  { label: "Texte", run: (e: Editor) => e.chain().focus().setParagraph().run(), active: (e: Editor) => e.isActive("paragraph") },
  { label: "Titre 1", run: (e: Editor) => e.chain().focus().setHeading({ level: 1 }).run(), active: (e: Editor) => e.isActive("heading", { level: 1 }) },
  { label: "Titre 2", run: (e: Editor) => e.chain().focus().setHeading({ level: 2 }).run(), active: (e: Editor) => e.isActive("heading", { level: 2 }) },
  { label: "Titre 3", run: (e: Editor) => e.chain().focus().setHeading({ level: 3 }).run(), active: (e: Editor) => e.isActive("heading", { level: 3 }) },
  { label: "Liste à puces", run: (e: Editor) => e.chain().focus().toggleBulletList().run(), active: (e: Editor) => e.isActive("bulletList") },
  { label: "Liste numérotée", run: (e: Editor) => e.chain().focus().toggleOrderedList().run(), active: (e: Editor) => e.isActive("orderedList") },
  { label: "Cases à cocher", run: (e: Editor) => e.chain().focus().toggleTaskList().run(), active: (e: Editor) => e.isActive("taskList") },
  { label: "Citation", run: (e: Editor) => e.chain().focus().toggleBlockquote().run(), active: (e: Editor) => e.isActive("blockquote") },
];

async function editLink(editor: Editor) {
  const prev = (editor.getAttributes("link").href as string | undefined) ?? "";
  const url = await askText({ title: prev ? "Modifier le lien" : "Ajouter un lien", label: "Adresse (vide = retirer le lien)", initial: prev, placeholder: "https://…" });
  if (url === null) return;
  const c = editor.chain().focus().extendMarkRange("link");
  if (!url.trim()) c.unsetLink().run();
  else c.setLink({ href: /^[a-z]+:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}` }).run();
}

/** Crée une tâche depuis le texte sélectionné (« demain 14h », « ! » compris), liée à la page. */
async function selectionToTask(editor: Editor, pageId: string) {
  const { from, to } = editor.state.selection;
  const text = editor.state.doc.textBetween(from, to, " ").replace(/\s+/g, " ").trim();
  if (!text) return;
  const q = parseQuickTask(text);
  const task = await useAgenda.getState().createTask({ title: q.title || text, notes: "", done: false, priority: q.priority, due: q.due, pageId, rrule: q.rrule ?? null });
  if (task) useApp.getState().toast(task.due ? `Tâche créée, pour ${dueLabel(task.due)}` : "Tâche créée");
}

/** Barre de mise en forme affichée sur une sélection de texte. */
export function FormatMenu({ editor, pageId }: { editor: Editor; pageId?: string }) {
  const [panel, setPanel] = useState<null | "block" | "color">(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      color: (e.getAttributes("textStyle").color as string | undefined) ?? null,
      highlight: (e.getAttributes("highlight").color as string | undefined) ?? (e.isActive("highlight") ? "on" : null),
      block: BLOCKS.slice(1).find((b) => b.active(e))?.label ?? "Texte",
    }),
  });

  const btn = (on: boolean, title: string, run: () => void, label: React.ReactNode, cls = "") => (
    <button className={`${on ? "on " : ""}${cls}`} title={title} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {label}
    </button>
  );
  const ch = () => editor.chain().focus();

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="formatMenu"
      options={{ placement: "top", onHide: () => setPanel(null) }}
      shouldShow={({ editor: e, state }) =>
        e.isEditable && !state.selection.empty && state.selection instanceof TextSelection && !e.isActive("codeBlock") && !!state.doc.textBetween(state.selection.from, state.selection.to).trim()
      }
      className="format-menu"
    >
      <div className="format-row">
        {btn(panel === "block", "Type de bloc", () => setPanel(panel === "block" ? null : "block"), <>{s.block} ▾</>, "fm-block")}
        <span className="fm-sep" />
        {btn(s.bold, "Gras (Ctrl B)", () => ch().toggleBold().run(), <b>G</b>)}
        {btn(s.italic, "Italique (Ctrl I)", () => ch().toggleItalic().run(), <i>I</i>)}
        {btn(s.underline, "Souligné (Ctrl U)", () => ch().toggleUnderline().run(), <u>S</u>)}
        {btn(s.strike, "Barré (Ctrl Maj S)", () => ch().toggleStrike().run(), <s>B</s>)}
        {btn(s.code, "Code (Ctrl E)", () => ch().toggleCode().run(), <code>{"<>"}</code>)}
        <span className="fm-sep" />
        {btn(s.link, "Lien", () => void editLink(editor), "Lien")}
        {s.link &&
          btn(false, "Ouvrir le lien (ou Ctrl + clic)", () => {
            const href = editor.getAttributes("link").href as string | undefined;
            if (href) void openExternal(href);
          }, <Icon name="link" size={14} />)}
        {btn(
          panel === "color" || !!s.color || !!s.highlight,
          "Couleur et surlignage",
          () => setPanel(panel === "color" ? null : "color"),
          <span className="fm-color" style={{ color: s.color ?? undefined, background: s.highlight && s.highlight !== "on" ? s.highlight : undefined }}>
            A
          </span>,
        )}
        {pageId && (
          <>
            <span className="fm-sep" />
            {btn(false, "Créer une tâche avec ce texte", () => void selectionToTask(editor, pageId), <Icon name="tasks" size={15} />)}
            {btn(false, "Déplacer dans une nouvelle sous-page (remplacée par un lien)", () => void extractSelectionToPage(editor, pageId), <Icon name="page" size={15} />)}
          </>
        )}
      </div>
      {panel === "block" && (
        <div className="format-panel blocks">
          {BLOCKS.map((b) => (
            <button
              key={b.label}
              className={s.block === b.label ? "on" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                b.run(editor);
                setPanel(null);
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
      {panel === "color" && (
        <div className="format-panel colors">
          <div className="fm-label">Texte</div>
          <div className="fm-swatches">
            <button className={!s.color ? "on" : ""} title="Par défaut" onMouseDown={(e) => e.preventDefault()} onClick={() => ch().unsetColor().run()}>
              <span className="fm-swatch text">A</span>
            </button>
            {TEXT_COLORS.map((c) => (
              <button key={c.value} className={s.color === c.value ? "on" : ""} title={c.name} onMouseDown={(e) => e.preventDefault()} onClick={() => ch().setColor(c.value).run()}>
                <span className="fm-swatch text" style={{ color: c.value }}>
                  A
                </span>
              </button>
            ))}
          </div>
          <div className="fm-label">Surlignage</div>
          <div className="fm-swatches">
            <button className={!s.highlight ? "on" : ""} title="Aucun" onMouseDown={(e) => e.preventDefault()} onClick={() => ch().unsetHighlight().run()}>
              <span className="fm-swatch none" />
            </button>
            {HIGHLIGHTS.map((c) => (
              <button key={c.value} className={s.highlight === c.value ? "on" : ""} title={c.name} onMouseDown={(e) => e.preventDefault()} onClick={() => ch().setHighlight({ color: c.value }).run()}>
                <span className="fm-swatch" style={{ background: c.value }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </BubbleMenu>
  );
}
