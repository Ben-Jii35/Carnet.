import type { Editor } from "@tiptap/core";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import { t } from "../../i18n";
import { activeSpellLangs, addWord, ignoreWord } from "../../stores/spell";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { useSpellMenu } from "./extensions/SpellCheck";

/** Clic droit sur une faute : corrections proposées, dictionnaire personnel, ignorer. */
export function SpellMenu({ editor }: { editor: Editor }) {
  const target = useSpellMenu((s) => (s.target?.view === editor.view ? s.target : null));
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  const close = useCallback(() => useSpellMenu.setState({ target: null }), []);

  useEffect(() => {
    setSuggestions(null);
    if (!target) return;
    let live = true;
    api
      .spellSuggest(activeSpellLangs(), target.word)
      .catch(() => [])
      .then((s) => live && setSuggestions(s));
    return () => {
      live = false;
    };
  }, [target]);

  if (!target || !suggestions) return null;
  const { from, to, word } = target;
  const replace = (by: string) => {
    // La page a pu changer pendant que le menu était ouvert.
    if (to > editor.state.doc.content.size || editor.state.doc.textBetween(from, to) !== word) return;
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.insertText(by, from, to);
        return true;
      })
      .run();
  };
  const items: MenuItem[] = [
    ...suggestions.map((s): MenuItem => ({ icon: "check", label: s, onClick: () => replace(s) })),
    { icon: "plus", label: t("Ajouter « {0} » au dictionnaire", word), onClick: () => void addWord(word) },
    { icon: "eyeOff", label: t("Ignorer pour cette session"), onClick: () => ignoreWord(word) },
  ];
  return <ContextMenu x={target.x} y={target.bottom + 6} above={target.top - 6} items={items} onClose={close} />;
}
