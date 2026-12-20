import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import { useWordGoals } from "../../stores/wordGoals";
import { docStats } from "./stats";

/** Compteur de mots discret en mode focus (avec l'objectif de la page s'il y en a un). */
export function FocusCount({ editor, pageId }: { editor: Editor | null; pageId: string }) {
  const [words, setWords] = useState<number | null>(null);
  const goal = useWordGoals((st) => st.goals[pageId]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(t);
      t = setTimeout(() => setWords(docStats(editor.getJSON()).words), 300);
    };
    setWords(docStats(editor.getJSON()).words);
    editor.on("update", update);
    return () => {
      clearTimeout(t);
      editor.off("update", update);
    };
  }, [editor]);

  if (words === null) return null;
  const n = goal ?? words;
  return (
    <div className={`focus-count${goal && words >= goal ? " done" : ""}`} aria-live="off">
      {words.toLocaleString("fr-FR")}
      {goal ? ` / ${goal.toLocaleString("fr-FR")}` : ""} mot{n > 1 ? "s" : ""}
    </div>
  );
}
