// Annuler / rétablir dans une base (Ctrl Z, Ctrl Maj Z). Chaque changement sait se défaire et se refaire
// dans le coffre ; la vue recharge ensuite la base. En mémoire seulement, gardé quand on ouvre une ligne puis revient.

export interface Change {
  undo: () => Promise<unknown>;
  redo: () => Promise<unknown>;
  /** Deux changements rapprochés de même clé n'en font qu'un (frappe dans un filtre). */
  key?: string;
}

const LIMIT = 100;
const MERGE_MS = 1000;

export class History {
  private past: Change[] = [];
  private future: Change[] = [];
  private last = 0;
  private queue: Promise<unknown> = Promise.resolve();

  record(change: Change, now = Date.now()) {
    const prev = this.past.at(-1);
    if (change.key && prev?.key === change.key && !this.future.length && now - this.last < MERGE_MS) {
      this.past[this.past.length - 1] = { ...change, undo: prev.undo };
    } else {
      this.past.push(change);
      if (this.past.length > LIMIT) this.past.shift();
    }
    this.last = now;
    this.future = [];
  }

  /** Annule le dernier changement ; `false` s'il n'y en a pas. Un changement qui échoue est oublié. */
  undo = () => this.step(() => this.past, () => this.future, "undo");
  redo = () => this.step(() => this.future, () => this.past, "redo");

  /** Annule un changement précis s'il est toujours le dernier (bouton « Annuler » d'un message). */
  undoIfLast = (change: Change): Promise<boolean> => (this.past.at(-1) === change ? this.undo() : Promise.resolve(false));

  /** La base vient d'être remise dans un état ancien : les étapes notées n'ont plus de sens. */
  clear() {
    this.past = [];
    this.future = [];
  }

  // Une étape à la fois : Ctrl Z répété très vite ne mélange pas les écritures.
  private step(from: () => Change[], to: () => Change[], action: "undo" | "redo"): Promise<boolean> {
    const run = async () => {
      const change = from().pop();
      if (!change) return false;
      this.last = 0;
      await change[action]();
      to().push(change);
      return true;
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => {});
    return result;
  }
}

const histories = new Map<string, History>();

export function historyOf(databaseId: string): History {
  let h = histories.get(databaseId);
  if (!h) histories.set(databaseId, (h = new History()));
  return h;
}

/** Vrai si la touche va à un champ de saisie (une case à cocher n'en est pas un). */
export const isTyping = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (el?.closest?.("input:not([type=checkbox]), textarea, select")) return true;
  // La zone la plus proche décide : une base affichée dans une page est entourée de texte modifiable.
  return el?.closest?.("[contenteditable]")?.getAttribute("contenteditable") === "true";
};

/** Vrai si la touche va à une base affichée dans une page, autre que celle qui contient `own`. */
export const isOtherBlock = (target: EventTarget | null, own: Element | null) => {
  const block = (target as HTMLElement | null)?.closest?.(".db-block");
  return !!block && !block.contains(own);
};
