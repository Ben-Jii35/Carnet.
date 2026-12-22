import { type Editor, Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { currentBindings } from "../../../stores/shortcutKeys";
import { actionFor, comboOf, SHORTCUTS, type ShortcutId } from "../../../stores/shortcuts";
import { duplicateBlock, moveBlock, toggleTask } from "./BlockMove";

/** Actions de l'éditeur. `false` : la touche garde son effet habituel. */
const COMMANDS: Partial<Record<ShortcutId, (e: Editor) => boolean>> = {
  bold: (e) => e.commands.toggleBold() || true,
  italic: (e) => e.commands.toggleItalic() || true,
  underline: (e) => e.commands.toggleUnderline() || true,
  strike: (e) => e.commands.toggleStrike() || true,
  highlight: (e) => e.commands.toggleHighlight() || true,
  code: (e) => e.commands.toggleCode() || true,
  moveUp: (e) => moveBlock(e.state, -1, e.view.dispatch) || true,
  moveDown: (e) => moveBlock(e.state, 1, e.view.dispatch) || true,
  duplicate: (e) => duplicateBlock(e.state, e.view.dispatch),
  toggleTask: (e) => toggleTask(e.state, e.view.dispatch),
};

/** Mises en forme que TipTap (ou le navigateur) déclenche aussi de son côté. */
const BUILTIN: ShortcutId[] = ["bold", "italic", "underline", "strike", "highlight", "code"];

/** Raccourcis de l'éditeur, tels que choisis dans Paramètres → Raccourcis clavier. */
export const EditorShortcuts = Extension.create({
  name: "editorShortcuts",
  // Avant les raccourcis d'origine des autres extensions.
  priority: 10_000,
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        props: {
          handleKeyDown: (_view, event) => {
            const combo = comboOf(event);
            if (!combo) return false;
            const id = actionFor(currentBindings(), combo);
            if (id) return COMMANDS[id]?.(editor) ?? false;
            // Raccourci d'origine changé ou retiré : il ne doit plus rien faire.
            return SHORTCUTS.some((s) => s.def === combo && BUILTIN.includes(s.id));
          },
        },
      }),
    ];
  },
});
