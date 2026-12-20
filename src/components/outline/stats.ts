export interface Heading {
  level: number;
  text: string;
  /** Index du titre parmi les titres de la page (pour le retrouver dans l'éditeur). */
  index: number;
}

export interface DocStats {
  words: number;
  chars: number;
  minutes: number;
  headings: Heading[];
  tasksDone: number;
  tasksTotal: number;
}

interface Node {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: Node[];
}

/** Nombre de mots d'un texte (un « mot » contient au moins une lettre ou un chiffre). */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

const textOf = (n: Node): string => (n.text ?? "") + (n.content ?? []).map(textOf).join(n.type === "paragraph" ? "" : " ");

/** Statistiques d'un document Tiptap (JSON) : mots, caractères, temps de lecture, titres, cases à cocher. */
export function docStats(doc: unknown): DocStats {
  const s: DocStats = { words: 0, chars: 0, minutes: 0, headings: [], tasksDone: 0, tasksTotal: 0 };
  const walk = (n: Node) => {
    if (n.type === "heading") {
      s.headings.push({ level: Number(n.attrs?.level ?? 1), text: textOf(n).trim(), index: s.headings.length });
    }
    if (n.type === "taskItem") {
      s.tasksTotal++;
      if (n.attrs?.checked) s.tasksDone++;
    }
    if (typeof n.text === "string") {
      s.chars += n.text.length;
      s.words += countWords(n.text);
    }
    n.content?.forEach(walk);
  };
  if (doc && typeof doc === "object") walk(doc as Node);
  s.minutes = s.words === 0 ? 0 : Math.max(1, Math.round(s.words / 230));
  return s;
}
