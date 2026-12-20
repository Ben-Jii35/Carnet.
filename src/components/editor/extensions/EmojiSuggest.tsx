import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { searchEmojis } from "../../common/emojis";

interface Handle {
  onKeyDown: (p: SuggestionKeyDownProps) => boolean;
}

const EmojiMenu = forwardRef<Handle, SuggestionProps<string>>(function EmojiMenu(props, ref) {
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [props.items]);
  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      const n = props.items.length;
      if (!n) return false;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") return setI((x) => (x + 1) % n), true;
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") return setI((x) => (x + n - 1) % n), true;
      if (event.key === "Enter" || event.key === "Tab") return props.command(props.items[i]), true;
      return false;
    },
  }));
  if (!props.items.length) return null;
  return (
    <div className="emoji-suggest">
      {props.items.map((e, k) => (
        <button
          key={e}
          className={k === i ? "selected" : ""}
          onMouseEnter={() => setI(k)}
          onMouseDown={(ev) => {
            ev.preventDefault();
            props.command(e);
          }}
        >
          {e}
        </button>
      ))}
    </div>
  );
});

/** « :cafe » propose ☕ et ses voisins ; Entrée ou Tab insère l'emoji. */
export const EmojiSuggest = Extension.create({
  name: "emojiSuggest",
  addProseMirrorPlugins() {
    return [
      Suggestion<string>({
        editor: this.editor,
        pluginKey: new PluginKey("emojiSuggest"),
        char: ":",
        allowSpaces: false,
        allowedPrefixes: [" ", "\u00A0"],
        allow: ({ state }) => !state.selection.$from.parent.type.spec.code,
        items: ({ query }) => (query.length >= 2 ? searchEmojis(query).slice(0, 10) : []),
        command: ({ editor, range, props }) => editor.chain().focus().insertContentAt(range, props).run(),
        render: () => {
          let r: ReactRenderer<Handle, SuggestionProps<string>> | null = null;
          const place = (props: SuggestionProps<string>) => {
            const rect = props.clientRect?.();
            if (!r || !rect) return;
            const el = r.element as HTMLElement;
            el.style.top = `${Math.min(rect.bottom + 6, window.innerHeight - 60)}px`;
            el.style.left = `${Math.min(rect.left, window.innerWidth - 380)}px`;
          };
          const close = () => {
            r?.destroy();
            r?.element.remove();
            r = null;
          };
          return {
            onStart: (props) => {
              r = new ReactRenderer(EmojiMenu, { props, editor: props.editor });
              (r.element as HTMLElement).classList.add("slash-popup");
              document.body.appendChild(r.element);
              place(props);
            },
            onUpdate: (props) => {
              r?.updateProps(props);
              place(props);
            },
            onKeyDown: (props) => {
              if (props.event.key === "Escape") return close(), true;
              return r?.ref?.onKeyDown(props) ?? false;
            },
            onExit: close,
          };
        },
      }),
    ];
  },
});
