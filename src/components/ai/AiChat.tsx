import type { Editor as CoreEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../../api";
import type { AiProviderView, PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { Icon } from "../common/Icon";
import { flush } from "../editor/autosave";
import { applyEdits, parseReply, selectedBlocks } from "./pageEdits";
import { plural, t } from "../../i18n";

interface Message {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** Modifications faites dans la page. */
  applied?: number;
  note?: string;
  error?: string;
}

/** Conversations de la session, par page. En mémoire seulement : rien n'est écrit dans le coffre. */
const chats = new Map<string, Message[]>();
let seq = 0;

const SUGGESTIONS = [
  t("Corrige les fautes"),
  t("Mets la page en forme avec des titres"),
  t("Ajoute un résumé au début"),
  t("Transforme les actions en liste de tâches"),
];

const pageByTitle = (title: string) => {
  const p = useApp.getState().pages.find((p) => p.trashedAt === null && p.kind !== "folder" && p.title.toLowerCase() === title.toLowerCase());
  return p ? { id: p.id, title: p.title } : null;
};

/** Le document enregistré doit avoir les mêmes blocs que l'éditeur : c'est lui que Rust numérote. */
async function syncStored(pageId: string, doc: object) {
  await flush(pageId);
  const types = (d: unknown) => ((d as { content?: { type: string }[] })?.content ?? []).map((n) => n.type).join();
  const stored = await api.pageGetContent(pageId);
  if (types(stored.data) !== types(doc)) await api.pageSaveContent(pageId, doc);
}

export function AiChat({
  page,
  editor,
  provider,
  onRename,
}: {
  page: PageMeta;
  editor: CoreEditor | null;
  provider: AiProviderView | null;
  onRename: (title: string) => void;
}) {
  const { toast } = useApp();
  const [messages, setMessages] = useState<Message[]>(() => chats.get(page.id) ?? []);
  const [draft, setDraft] = useState("");
  const [running, setRunning] = useState<string | null>(null);
  const [stream, setStream] = useState("");
  const [undoFor, setUndoFor] = useState<number | null>(null);
  const undoRef = useRef<(() => void) | null>(null);
  const runRef = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const hasSelection = useEditorState({ editor, selector: ({ editor }) => !!editor && !editor.isDestroyed && !editor.state.selection.empty });

  const update = (f: (m: Message[]) => Message[]) => {
    const next = f(chats.get(page.id) ?? []);
    chats.set(page.id, next);
    setMessages(next);
  };

  // Panneau fermé ou page quittée : la réponse ne peut plus être appliquée, on l'arrête.
  useEffect(
    () => () => {
      const id = runRef.current;
      runRef.current = null;
      if (id) void api.aiCancel(id).catch(() => {});
    },
    [],
  );

  useEffect(() => {
    if (!running || !("__TAURI_INTERNALS__" in window)) return;
    let done = false;
    let stop: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen<{ requestId: string; delta: string }>("ai-chunk", (e) => {
        if (e.payload.requestId === running) setStream((s) => s + e.payload.delta);
      }).then((u) => (done ? u() : (stop = u))),
    );
    return () => {
      done = true;
      stop?.();
    };
  }, [running]);

  useEffect(() => {
    listRef.current?.scrollTo(0, listRef.current.scrollHeight);
  }, [messages, stream, running]);

  const live = running ? parseReply(stream) : null;

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || !provider || !editor || editor.isDestroyed || runRef.current) return;
    const seen = editor.state.doc;
    const blocks = selectedBlocks(editor);
    const { from, to } = editor.state.selection;
    const selection = blocks ? seen.textBetween(from, to, "\n") : null;
    const history = (chats.get(page.id) ?? []).filter((m) => !m.error).map((m) => ({ role: m.role, content: [m.text, m.applied ? `(${t("Page modifiée")})` : "", m.note ? `(${m.note})` : ""].filter(Boolean).join("\n") }));
    const id = `chat-${Date.now()}-${seq++}`;
    runRef.current = id;
    update((m) => [...m, { id: seq++, role: "user", text }]);
    setDraft("");
    setStream("");
    setRunning(id);
    const reply: Message = { id: seq++, role: "assistant", text: "" };
    try {
      await syncStored(page.id, seen.toJSON());
      const full = await api.aiRun(id, { task: { kind: "chat", messages: [...history, { role: "user", content: text }], blocks }, pageId: page.id, selection });
      if (runRef.current !== id) return;
      const r = parseReply(full);
      reply.text = r.text;
      if (r.open) reply.note = t("La réponse a été coupée : rien n'a été modifié. Redemande en visant une partie de la page.");
      else if (r.edits.length && (!editor.isEditable || editor.isDestroyed)) reply.note = t("Page en lecture seule : rien n'a été modifié.");
      else if (r.edits.length || r.invalid) {
        const before = editor.state.doc;
        const res = applyEdits(editor, seen, r.edits, pageByTitle);
        const after = editor.state.doc;
        const rename = r.edits.filter((e) => e.op === "title").at(-1);
        const oldTitle = useApp.getState().pages.find((p) => p.id === page.id)?.title ?? "";
        if (rename) onRename(rename.title);
        reply.applied = res.applied + (rename ? 1 : 0);
        const skipped = res.skipped + r.invalid;
        if (skipped) reply.note = plural(skipped, "{0} modification n'a pas pu être appliquée.", "{0} modifications n'ont pas pu être appliquées.");
        if (reply.applied) {
          undoRef.current = () => {
            if (editor.isDestroyed || !editor.isEditable || !editor.state.doc.eq(after)) return toast(t("La page a changé depuis : utilise Ctrl Z."), "error");
            if (!after.eq(before)) editor.commands.undo();
            if (rename) onRename(oldTitle);
            update((m) => m.map((x) => (x.id === reply.id ? { ...x, applied: 0, note: t("Modifications annulées.") } : x)));
            setUndoFor(null);
          };
          setUndoFor(reply.id);
        }
      }
      if (!reply.text && !reply.applied && !reply.note) reply.error = t("Le modèle n'a rien répondu.");
    } catch (e) {
      const m = errorMessage(e);
      reply.error = m === "Annulé" ? t("Réponse arrêtée.") : m;
    }
    // Démonté entre-temps : la question reste affichée, avec sa réponse « arrêtée ».
    if (runRef.current === id) runRef.current = null;
    update((m) => [...m, reply]);
    setRunning(null);
  };

  const clear = () => {
    chats.delete(page.id);
    setMessages([]);
    setUndoFor(null);
  };

  return (
    <div className="ai-chat">
      <div className="ai-messages" ref={listRef} role="log" aria-label={t("Conversation")} tabIndex={0}>
        {!messages.length && (
          <div className="ai-welcome">
            <p>{t("Dis-moi quoi changer : je modifie la page directement.")}</p>
            {SUGGESTIONS.map((s) => (
              <button key={s} className="chip" disabled={!provider || !editor} onClick={() => void send(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`ai-msg ${m.role}`}>
            {m.text && <div className="ai-bubble">{m.text}</div>}
            {!!m.applied && (
              <div className="ai-applied">
                <Icon name="check" size={14} />
                {plural(m.applied, "{0} modification faite", "{0} modifications faites")}
                {undoFor === m.id && (
                  <button className="link-btn" onClick={() => undoRef.current?.()}>
                    {t("Annuler")}
                  </button>
                )}
              </div>
            )}
            {m.note && <p className="muted small">{m.note}</p>}
            {m.error && <p className="lock-error">{m.error}</p>}
          </div>
        ))}
        {live && (
          <div className="ai-msg assistant">
            {live.text && <div className="ai-bubble">{live.text}</div>}
            <p className="muted small">{live.open || live.edits.length ? t("Prépare les modifications…") : live.text ? "" : t("Réfléchit…")}</p>
          </div>
        )}
      </div>
      <div className="ai-compose">
        <textarea
          className="textarea"
          rows={2}
          autoFocus
          aria-label={t("Message à l'assistant")}
          placeholder={t("Ex. : ajoute une section Budget avec un tableau")}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(draft);
            }
          }}
        />
        <div className="row">
          {running ? (
            <button className="btn small" onClick={() => void api.aiCancel(running)}>
              {t("Arrêter")}
            </button>
          ) : (
            <button className="btn primary small" disabled={!provider || !editor || !draft.trim()} onClick={() => void send(draft)}>
              {t("Envoyer")}
            </button>
          )}
          {!!messages.length && !running && (
            <button className="btn small ghost" onClick={clear}>
              {t("Nouvelle conversation")}
            </button>
          )}
        </div>
        <p className="muted small">
          {hasSelection ? t("Porte sur la sélection.") : t("Porte sur toute la page.")}
          {provider && ` ${provider.name} · ${provider.model || "?"}${provider.local ? t(" (local)") : ""}`}
        </p>
      </div>
    </div>
  );
}
