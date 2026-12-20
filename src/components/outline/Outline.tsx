import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import { Icon } from "../common/Icon";
import { useApp } from "../../stores/app";
import { parseGoal, useWordGoals } from "../../stores/wordGoals";
import { askText } from "../common/prompt";
import { countWords, docStats, type DocStats } from "./stats";
import { locale, t as tl } from "../../i18n";

/** DOM de l'éditeur, ou null tant qu'il n'est pas monté. */
function editorDom(editor: Editor | null): HTMLElement | null {
  if (!editor || editor.isDestroyed) return null;
  try {
    return editor.view.dom;
  } catch {
    return null;
  }
}

/** `[[Page#Titre]]` dans le presse-papiers : collé dans une autre page, il mène à ce titre. */
async function copyHeadingLink(heading: string) {
  const { view, pages, toast, fail } = useApp.getState();
  const page = view.kind === "page" ? pages.find((p) => p.id === view.id) : undefined;
  if (!page || !heading.trim()) return;
  try {
    await navigator.clipboard.writeText(`[[${page.title}#${heading.trim()}]]`);
    toast(tl("Lien vers le titre copié : colle-le dans une autre page"));
  } catch (e) {
    fail(e);
  }
}

/** Sommaire de la page et statistiques, mis à jour pendant la frappe. */
export function Outline({ editor, onClose }: { editor: Editor | null; onClose: () => void }) {
  const [stats, setStats] = useState<DocStats | null>(null);
  const [active, setActive] = useState(-1);
  const [selWords, setSelWords] = useState(0);
  const pageId = useApp((st) => (st.view.kind === "page" ? st.view.id : null));
  const goal = useWordGoals((st) => (pageId ? st.goals[pageId] : undefined));

  const editGoal = async () => {
    if (!pageId) return;
    const v = await askText({ title: tl("Objectif de mots"), label: tl("Nombre de mots visé pour cette page (vide = aucun)"), initial: goal ? String(goal) : "", placeholder: "1000" });
    if (v === null) return;
    useWordGoals.getState().setGoal(pageId, v.trim() ? parseGoal(v) : null);
  };

  useEffect(() => {
    if (!editor) return;
    const onSel = () => {
      const { from, to, empty } = editor.state.selection;
      setSelWords(empty ? 0 : countWords(editor.state.doc.textBetween(from, to, " ")));
    };
    editor.on("selectionUpdate", onSel);
    return () => {
      editor.off("selectionUpdate", onSel);
    };
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(t);
      t = setTimeout(() => setStats(docStats(editor.getJSON())), 150);
    };
    setStats(docStats(editor.getJSON()));
    editor.on("update", update);
    return () => {
      clearTimeout(t);
      editor.off("update", update);
    };
  }, [editor]);

  // Titre courant : le dernier passé au-dessus du haut de la zone visible.
  useEffect(() => {
    if (!editor) return;
    const scroller = document.querySelector(".main");
    const onScroll = () => {
      const hs = Array.from(editorDom(editor)?.querySelectorAll("h1, h2, h3") ?? []);
      let cur = -1;
      hs.forEach((h, i) => {
        if (h.getBoundingClientRect().top < 140) cur = i;
      });
      setActive(cur);
    };
    onScroll();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller?.removeEventListener("scroll", onScroll);
  }, [editor, stats]);

  const go = (index: number) => {
    const h = editorDom(editor)?.querySelectorAll("h1, h2, h3")[index];
    h?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const minLevel = stats?.headings.length ? Math.min(...stats.headings.map((h) => h.level)) : 1;

  return (
    <aside className="outline" aria-label={tl("Sommaire")}>
      <div className="outline-head">
        <span className="side-heading">{tl("Sommaire")}</span>
        <button className="icon-btn tiny" title={tl("Masquer le sommaire")} onClick={onClose}>
          <Icon name="close" size={13} />
        </button>
      </div>
      {stats && stats.headings.length === 0 && <p className="muted small pad-x">{tl("Ajoute des titres (# , ## , ###) pour construire le sommaire.")}</p>}
      <nav className="outline-list">
        {stats?.headings.map((h) => (
          <button
            key={h.index}
            className={`outline-item${active === h.index ? " active" : ""}`}
            style={{ paddingLeft: 8 + (h.level - minLevel) * 12 }}
            onClick={() => go(h.index)}
            onContextMenu={(e) => {
              e.preventDefault();
              void copyHeadingLink(h.text);
            }}
            title={tl("{0}\nClic droit : copier un lien vers ce titre", h.text)}
          >
            {h.text || tl("Titre vide")}
          </button>
        ))}
      </nav>
      {stats && (
        <div className="outline-stats">
          <button className="outline-goal" onClick={() => void editGoal()} title={goal ? tl("Modifier l'objectif de mots") : tl("Fixer un objectif de mots")}>
            {stats.words.toLocaleString(locale())}
            {goal ? ` / ${goal.toLocaleString(locale())}` : ""} {tl((goal ?? stats.words) > 1 ? "mots" : "mot")}
            {goal && stats.words >= goal ? tl(" · objectif atteint") : ""}
            {goal ? (
              <span className={`outline-bar${stats.words >= goal ? " done" : ""}`}>
                <span style={{ width: `${Math.min(100, (stats.words / goal) * 100)}%` }} />
              </span>
            ) : null}
          </button>
          <span>{stats.chars.toLocaleString(locale())} {tl("caractères")}</span>
          {selWords > 0 && (
            <span className="outline-sel">
              {tl("Sélection :")} {selWords.toLocaleString(locale())} {tl(selWords > 1 ? "mots" : "mot")}
            </span>
          )}
          {stats.minutes > 0 && <span>≈ {stats.minutes} {tl("min de lecture")}</span>}
          {stats.tasksTotal > 0 && (
            <span>
              {stats.tasksDone}/{stats.tasksTotal} {tl("cases cochées")}
              <span className="outline-bar">
                <span style={{ width: `${(stats.tasksDone / stats.tasksTotal) * 100}%` }} />
              </span>
            </span>
          )}
        </div>
      )}
    </aside>
  );
}
