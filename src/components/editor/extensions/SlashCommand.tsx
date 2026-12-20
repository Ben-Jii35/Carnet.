import { Extension } from "@tiptap/core";
import { ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { EditorHooks } from "./index";
import { filterSlashItems, slashItems, type SlashItem } from "./slashItems";
import { t } from "../../../i18n";

interface MenuHandle {
  onKeyDown: (p: SuggestionKeyDownProps) => boolean;
}

const SlashMenu = forwardRef<MenuHandle, SuggestionProps<SlashItem>>(function SlashMenu(props, ref) {
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => setIndex(0), [props.items]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const pick = (i: number) => {
    const it = props.items[i];
    if (it) props.command(it);
  };

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      const n = props.items.length;
      if (!n) return false;
      if (event.key === "ArrowDown") {
        setIndex((i) => (i + 1) % n);
        return true;
      }
      if (event.key === "ArrowUp") {
        setIndex((i) => (i + n - 1) % n);
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        pick(index);
        return true;
      }
      return false;
    },
  }));

  if (!props.items.length) return <div className="slash-menu empty">{t("Aucun bloc trouvé")}</div>;
  return (
    <div className="slash-menu" ref={listRef} role="listbox">
      {props.items.map((it, i) => (
        <button
          key={it.title}
          data-i={i}
          role="option"
          aria-selected={i === index}
          className={`slash-item${i === index ? " selected" : ""}`}
          onMouseEnter={() => setIndex(i)}
          onMouseDown={(e) => {
            e.preventDefault();
            pick(i);
          }}
        >
          <span className="slash-icon">{it.icon}</span>
          <span>
            <span className="slash-title">{it.title}</span>
            <span className="slash-hint">{it.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
});

function place(el: HTMLElement, rect: DOMRect | null | undefined) {
  if (!rect) return;
  const h = el.offsetHeight || 320;
  const below = rect.bottom + 6;
  const top = below + h > window.innerHeight ? Math.max(8, rect.top - h - 6) : below;
  el.style.top = `${top}px`;
  el.style.left = `${Math.min(rect.left, window.innerWidth - 300)}px`;
}

export const SlashCommand = Extension.create<{ hooks: EditorHooks | null }>({
  name: "slashCommand",
  addOptions() {
    return { hooks: null };
  },
  addProseMirrorPlugins() {
    const h = this.options.hooks;
    const all = slashItems({
      pickImage: (e) => h?.pickImage(e),
      pickFile: (e) => h?.pickFile(e),
      editMath: (k, l, p) => h?.editMath(k, l, p),
    });
    return [
      Suggestion<SlashItem>({
        editor: this.editor,
        char: "/",
        allowSpaces: false,
        startOfLine: false,
        // Pas de menu dans un bloc de code.
        allow: ({ state }) => !state.selection.$from.parent.type.spec.code,
        items: ({ query }) => filterSlashItems(all, query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let renderer: ReactRenderer<MenuHandle, SuggestionProps<SlashItem>> | null = null;
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(SlashMenu, { props, editor: props.editor });
              const el = renderer.element as HTMLElement;
              el.classList.add("slash-popup");
              document.body.appendChild(el);
              requestAnimationFrame(() => place(el, props.clientRect?.()));
            },
            onUpdate: (props) => {
              renderer?.updateProps(props);
              if (renderer) place(renderer.element as HTMLElement, props.clientRect?.());
            },
            onKeyDown: (props) => {
              if (props.event.key === "Escape") {
                renderer?.destroy();
                renderer?.element.remove();
                renderer = null;
                return true;
              }
              return renderer?.ref?.onKeyDown(props) ?? false;
            },
            onExit: () => {
              renderer?.destroy();
              renderer?.element.remove();
              renderer = null;
            },
          };
        },
      }),
    ];
  },
});
