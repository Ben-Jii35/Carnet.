import type { Editor as CoreEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import type { AiProviderView, PageMeta } from "../../api/types";
import { jobKey, useAi, type ChatMessage } from "../../stores/ai";
import { Icon } from "../common/Icon";
import { parseReply } from "./pageEdits";
import { plural, t } from "../../i18n";

const SUGGESTIONS = [
  t("Corrige les fautes"),
  t("Mets la page en forme avec des titres"),
  t("Ajoute un résumé au début"),
  t("Transforme les actions en liste de tâches"),
];
const NONE: ChatMessage[] = [];

/** Conversation sur la page. La demande en cours vit dans `stores/ai` : ce panneau ne fait que l'afficher. */
export function AiChat({ page, editor, provider }: { page: PageMeta; editor: CoreEditor | null; provider: AiProviderView | null }) {
  const { sendChat, stop, undo, clearChat } = useAi.getState();
  const key = jobKey(page.id, "chat");
  const messages = useAi((s) => s.chats[page.id] ?? NONE);
  const job = useAi((s) => s.jobs[key]);
  const undoFor = useAi((s) => s.undoable[page.id]);
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const hasSelection = useEditorState({ editor, selector: ({ editor }) => !!editor && !editor.isDestroyed && !editor.state.selection.empty });
  const running = job?.status === "running";
  const live = running ? parseReply(job.stream) : null;

  useEffect(() => {
    listRef.current?.scrollTo(0, listRef.current.scrollHeight);
  }, [messages, job]);

  const send = (text: string) => {
    if (!text.trim() || !provider || !editor || editor.isDestroyed || running) return;
    setDraft("");
    void sendChat(page, editor, text);
  };

  return (
    <div className="ai-chat">
      <div className="ai-messages" ref={listRef} role="log" aria-label={t("Conversation")} tabIndex={0}>
        {!messages.length && (
          <div className="ai-welcome">
            <p>{t("Dis-moi quoi changer : je modifie la page directement.")}</p>
            {SUGGESTIONS.map((s) => (
              <button key={s} className="chip" disabled={!provider || !editor} onClick={() => send(s)}>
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
                  <button className="link-btn" onClick={() => undo(page.id)}>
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
              send(draft);
            }
          }}
        />
        <div className="row">
          {running ? (
            <button className="btn small" onClick={() => stop(key)}>
              {t("Arrêter")}
            </button>
          ) : (
            <button className="btn primary small" disabled={!provider || !editor || !draft.trim()} onClick={() => send(draft)}>
              {t("Envoyer")}
            </button>
          )}
          {!!messages.length && !running && (
            <button className="btn small ghost" onClick={() => clearChat(page.id)}>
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
