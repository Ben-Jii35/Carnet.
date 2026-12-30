import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import { usePrefs } from "../../stores/prefs";
import { useWordGoals } from "../../stores/wordGoals";
import { docStats } from "./stats";
import { locale, t as tl } from "../../i18n";

/** Compteur de mots discret en mode focus (avec l'objectif de la page s'il y en a un). */
export function FocusCount({ editor, pageId }: { editor: Editor | null; pageId: string }) {
  const [words, setWords] = useState<number | null>(null);
  // Mots au début de la séance de focus, pour afficher ce qui a été écrit depuis.
  const [start, setStart] = useState<number | null>(null);
  const goal = useWordGoals((st) => st.goals[pageId]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(t);
      t = setTimeout(() => setWords(docStats(editor.getJSON()).words), 300);
    };
    const w0 = docStats(editor.getJSON()).words;
    setWords(w0);
    setStart(w0);
    editor.on("update", update);
    return () => {
      clearTimeout(t);
      editor.off("update", update);
    };
  }, [editor]);

  // Défilement « machine à écrire » : la ligne du curseur reste vers le milieu de l'écran.
  const typewriter = usePrefs((st) => st.typewriter);
  useEffect(() => {
    if (!typewriter || !editor || editor.isDestroyed) return;
    const scroller = editor.view.dom.closest(".main");
    if (!scroller) return;
    let raf = 0;
    const center = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (editor.isDestroyed || !editor.isFocused || !editor.state.selection.empty) return;
        const { top } = editor.view.coordsAtPos(editor.state.selection.head);
        const box = scroller.getBoundingClientRect();
        const delta = top - (box.top + box.height * 0.45);
        if (Math.abs(delta) > 4) scroller.scrollBy({ top: delta, behavior: "auto" });
      });
    };
    editor.on("selectionUpdate", center);
    editor.on("update", center);
    center();
    return () => {
      cancelAnimationFrame(raf);
      editor.off("selectionUpdate", center);
      editor.off("update", center);
    };
  }, [typewriter, editor]);

  if (words === null) return null;
  const n = goal ?? words;
  return (
    <div className={`focus-count${goal && words >= goal ? " done" : ""}`} aria-live="off">
      {words.toLocaleString(locale())}
      {goal ? ` / ${goal.toLocaleString(locale())}` : ""} {tl(n > 1 ? "mots" : "mot")}
      {start !== null && words > start ? tl(" · +{0} cette séance", (words - start).toLocaleString(locale())) : ""}
    </div>
  );
}
