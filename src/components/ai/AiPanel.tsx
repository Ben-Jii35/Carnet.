import type { Editor as CoreEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { AiProviders, AiScope, PageKind, PageMeta } from "../../api/types";
import { canUsePage, recallChat, scopeOf, useAi, type ChatMessage } from "../../stores/ai";
import { useApp } from "../../stores/app";
import { usePrefs } from "../../stores/prefs";
import { displayTitle } from "../../stores/tree";
import { Icon } from "../common/Icon";
import { parseReply } from "./reply";
import { plural, t } from "../../i18n";

const NONE: ChatMessage[] = [];

const HERE: Record<PageKind, string> = {
  document: t("Cette page"),
  database: t("Cette base"),
  drawing: t("Ce dessin"),
  mindmap: t("Cette carte"),
  code: t("Ce dossier"),
  folder: t("Cette page"),
};
const SCOPES: { id: AiScope; label: (kind: PageKind) => string }[] = [
  { id: "page", label: (kind) => HERE[kind] },
  { id: "vault", label: () => t("Tout le carnet") },
  { id: "new", label: () => t("Nouvelle page") },
];

/** Exemples envoyés d'un clic : ils montrent ce qu'on peut demander, le champ accepte tout le reste. */
function suggestions(scope: AiScope, page: PageMeta): string[] {
  if (scope === "vault") return [t("Fais le point sur mes notes récentes"), t("Quels sujets reviennent le plus souvent ?"), t("Crée une page qui résume mes projets en cours")];
  if (scope === "new")
    return canUsePage(page)
      ? [t("Résume cette page"), t("Fais-en une carte mentale"), t("Fais-en un schéma"), t("Crée une base pour suivre mon budget")]
      : [t("Crée une base pour suivre mon budget"), t("Prépare une carte mentale pour un voyage"), t("Crée une page HTML interactive")];
  switch (page.kind) {
    case "database":
      return [t("Remplis les cellules vides que tu peux déduire"), t("Ajoute une colonne calculée utile"), t("Ajoute une vue Kanban"), t("Résume cette base")];
    case "mindmap":
      return [t("Complète chaque branche avec trois idées"), t("Réorganise la carte"), t("Résume cette carte")];
    case "code":
      return [t("Crée un minuteur Pomodoro"), t("Fais un tableau de bord avec des graphiques"), t("Améliore le design de la page"), t("Ajoute un thème sombre"), t("Trouve et corrige les erreurs")];
    case "drawing":
      return [t("Ajoute un schéma en trois étapes"), t("Mets des couleurs cohérentes"), t("Explique ce dessin")];
    default:
      return [t("Résume la page"), t("Corrige les fautes"), t("Reformule pour que ce soit plus clair"), t("Traduis la page en anglais"), t("Continue le texte")];
  }
}

const PLACEHOLDERS: Record<AiScope, string> = {
  page: t("Demande ou question sur ce que tu vois…"),
  vault: t("Demande ou question sur toutes tes notes…"),
  new: t("Décris la page à créer…"),
};

/** Assistant : une conversation, une portée, une zone de demande. La demande en cours vit dans `stores/ai`. */
export function AiPanel({ page, editor, onClose }: { page: PageMeta; editor: CoreEditor | null; onClose: () => void }) {
  const setView = useApp((s) => s.setView);
  const openPage = useApp((s) => s.openPage);
  const pages = useApp((s) => s.pages);
  const fail = useApp((s) => s.fail);
  const agenda = usePrefs((s) => s.aiAgenda);
  const { send: sendRequest, stop, undo, clearChat, setScope } = useAi.getState();
  const [providers, setProviders] = useState<AiProviders | null>(null);
  const messages = useAi((s) => s.chats[page.id] ?? NONE);
  const job = useAi((s) => s.jobs[page.id]);
  const undoFor = useAi((s) => s.undoable[page.id]);
  const scope = useAi((s) => scopeOf(page, s.scopes));
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const hasSelection = useEditorState({ editor, selector: ({ editor }) => !!editor && !editor.isDestroyed && !editor.state.selection.empty });
  const running = job?.status === "running";
  const live = running ? parseReply(job.stream) : null;
  const usable = canUsePage(page);

  useEffect(() => {
    api.aiProviders().then(setProviders).catch(fail);
  }, [fail]);
  useEffect(() => void recallChat(page.id), [page.id]);
  useEffect(() => {
    listRef.current?.scrollTo(0, listRef.current.scrollHeight);
  }, [messages, job]);

  const provider = providers?.providers.find((p) => p.id === providers.active) ?? null;
  // Une page de texte encore en ouverture n'a pas d'éditeur à lire.
  const ready = !!provider && (page.kind !== "document" || !!editor || !usable);

  const send = (text: string) => {
    if (!text.trim() || !ready || running) return;
    setDraft("");
    void sendRequest(page, editor, text);
  };

  const pageButtons = (ids: string[] | undefined, label: (title: string) => string) =>
    ids?.map((id) => {
      const p = pages.find((x) => x.id === id && x.trashedAt === null);
      return (
        p && (
          <button key={id} className="chip" onClick={() => openPage(id)}>
            {label(displayTitle(p))}
          </button>
        )
      );
    });

  const about =
    scope === "vault"
      ? t("Les pages les plus proches de ta demande sont envoyées, bases comprises, jamais les pages verrouillées.") + (agenda ? ` ${t("Tes tâches et ton agenda aussi.")}` : "")
      : scope === "new"
        ? usable
          ? t("La page affichée sert de source, elle ne change pas.")
          : ""
        : hasSelection
          ? t("Porte sur la sélection.")
          : "";

  return (
    <aside className="ai-panel" aria-label={t("Assistant IA")}>
      <header className="ai-head">
        <span className="row">
          <Icon name="sparkle" size={15} /> {t("Assistant IA")}
        </span>
        <button className="icon-btn" title={t("Fermer")} onClick={onClose}>
          ×
        </button>
      </header>

      {providers && providers.providers.length === 0 ? (
        <div className="ai-empty">
          <p>{t("Aucun fournisseur configuré.")}</p>
          <p className="muted small">{t("Utilise une API (Anthropic, OpenAI, Mistral) ou un modèle local (Ollama, LM Studio).")}</p>
          <button className="btn primary" onClick={() => setView({ kind: "settings", tab: "ai" })}>
            {t("Configurer l'IA")}
          </button>
        </div>
      ) : (
        <div className="ai-chat">
          <div className="ai-messages" ref={listRef} role="log" aria-label={t("Conversation")} tabIndex={0}>
            {!messages.length && (
              <div className="ai-welcome">
                <p>{t("Écris ce que tu veux : je réponds, je modifie ou je crée selon ta demande.")}</p>
                {suggestions(scope, page).map((s) => (
                  <button key={s} className="chip" disabled={!ready} onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`ai-msg ${m.role}`}>
                {m.scope && <span className="muted small">{SCOPES.find((x) => x.id === m.scope)!.label(page.kind)}</span>}
                {m.text && <div className="ai-bubble">{m.text}</div>}
                {!!(m.applied || m.created?.length) && (
                  <div className="ai-applied">
                    <Icon name="check" size={14} />
                    {m.applied ? plural(m.applied, "{0} modification faite", "{0} modifications faites") : plural(m.created!.length, "{0} page créée", "{0} pages créées")}
                    {undoFor === m.id && (
                      <button className="link-btn" onClick={() => void undo(page.id)}>
                        {t("Annuler")}
                      </button>
                    )}
                  </div>
                )}
                {!!(m.created?.length || m.changed?.length) && (
                  <div className="ai-pages">
                    {pageButtons(m.created, (x) => t("Ouvrir « {0} »", x))}
                    {pageButtons(m.changed, (x) => t("Voir « {0} »", x))}
                  </div>
                )}
                {m.note && <p className="muted small ai-note">{m.note}</p>}
                {m.error && <p className="lock-error">{m.error}</p>}
                {m.role === "assistant" && m.text && (
                  <button className="link-btn small ai-copy" onClick={() => void navigator.clipboard.writeText(m.text).then(() => useApp.getState().toast(t("Copié"))).catch(fail)}>
                    {t("Copier")}
                  </button>
                )}
              </div>
            ))}
            {live && (
              <div className="ai-msg assistant">
                {live.text && <div className="ai-bubble">{live.text}</div>}
                <p className="muted small">{live.open || live.tags.length ? t("Prépare les modifications…") : live.text ? "" : t("Réfléchit…")}</p>
              </div>
            )}
          </div>
          <div className="ai-compose">
            <div className="segmented ai-scopes" role="group" aria-label={t("Sur quoi porte la demande")}>
              {SCOPES.map((s) => (
                <button
                  key={s.id}
                  className={scope === s.id ? "on" : ""}
                  aria-pressed={scope === s.id}
                  disabled={s.id === "page" && !usable}
                  title={s.id === "page" && !usable ? t("Cette page est verrouillée : son contenu n'est jamais envoyé à l'IA.") : undefined}
                  onClick={() => setScope(page.id, s.id)}
                >
                  {s.label(page.kind)}
                </button>
              ))}
            </div>
            {page.isLocked && (
              <p className="ai-locked">
                <Icon name="lock" size={13} /> {t("Cette page est verrouillée : son contenu n'est jamais envoyé à l'IA.")}
              </p>
            )}
            <textarea
              className="textarea"
              rows={2}
              autoFocus
              aria-label={t("Message à l'assistant")}
              placeholder={PLACEHOLDERS[scope]}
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
                <button className="btn small" onClick={() => stop(page.id)}>
                  {t("Arrêter")}
                </button>
              ) : (
                <button className="btn primary small" disabled={!ready || !draft.trim()} onClick={() => send(draft)}>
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
              {about}
              {provider && ` ${provider.name} · ${provider.model || "?"}${provider.local ? t(" (local)") : ""}`}
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}
