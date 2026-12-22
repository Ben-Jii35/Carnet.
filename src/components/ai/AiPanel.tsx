import type { Editor as CoreEditor } from "@tiptap/core";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { AiProviders, AiTask, PageMeta } from "../../api/types";
import { jobKey, useAi, type ToolAction } from "../../stores/ai";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Icon } from "../common/Icon";
import { markdownToDoc } from "../editor/markdown";
import { outlineToMindmap } from "../mindmap/model";
import { AiChat } from "./AiChat";
import { t } from "../../i18n";

const LANGUAGES = ["anglais", "espagnol", "allemand", "italien", "portugais", "français"];

const LABELS: Record<ToolAction, string> = {
  summarize: t("Résumer"),
  rephrase: t("Reformuler"),
  translate: t("Traduire"),
  continue: t("Continuer"),
  ask: t("Question sur la page"),
  askVault: t("Question sur le coffre"),
  mindmap: t("Carte mentale"),
};

export function AiPanel({
  page,
  editor,
  onClose,
}: {
  page: PageMeta;
  editor: CoreEditor | null;
  onClose: () => void;
}) {
  const { setView, upsertPage, openPage, toast, fail } = useApp();
  const [providers, setProviders] = useState<AiProviders | null>(null);
  // Dernière demande faite sur cette page : elle continue et reste là quand on change de page.
  const key = jobKey(page.id, "tools");
  const last = useAi((s) => s.tools[page.id]);
  const job = useAi((s) => s.jobs[key]);
  const running = job?.status === "running";
  const output = running ? job.stream : (last?.output ?? "");
  const lastAction = last?.action ?? null;
  const [action, setAction] = useState<ToolAction>(last?.action ?? "summarize");
  const [language, setLanguage] = useState(last?.language || "anglais");
  const [question, setQuestion] = useState(last?.question ?? "");
  const outRef = useRef<HTMLDivElement>(null);
  const locked = page.isLocked;
  // La conversation modifie le texte de la page : pages de texte seulement.
  const canChat = !locked && page.kind === "document";
  const tab = useAi((s) => s.open[page.id]) ?? "chat";
  const setTab = useAi((s) => s.setTab);
  const pageActionsAllowed = !locked && page.kind !== "database" && page.kind !== "folder";

  useEffect(() => {
    api.aiProviders().then(setProviders).catch(fail);
  }, [fail]);

  useEffect(() => {
    if (!pageActionsAllowed && action !== "askVault") setAction("askVault");
  }, [pageActionsAllowed, action]);

  useEffect(() => {
    if (running) outRef.current?.scrollTo(0, outRef.current.scrollHeight);
  }, [output, running]);

  const active = providers?.providers.find((p) => p.id === providers.active) ?? null;

  const run = () => {
    if (!active || running) return;
    const sel = editor && !editor.state.selection.empty ? editor.state.selection : null;
    const selection = sel ? editor!.state.doc.textBetween(sel.from, sel.to, "\n") : null;
    let task: AiTask;
    switch (action) {
      case "translate":
        task = { kind: "translate", language };
        break;
      case "ask":
      case "askVault":
        if (!question.trim()) return;
        task = { kind: action, question };
        break;
      case "rephrase":
        task = { kind: "rephrase", tone: null };
        break;
      default:
        task = { kind: action };
    }
    void useAi.getState().runTool(page, task, { action, question, language, selection: sel && { from: sel.from, to: sel.to, text: selection! } });
  };

  const insert = (replace: boolean) => {
    if (!editor || !output.trim()) return;
    const content = markdownToDoc(output).content ?? [];
    const { doc } = editor.state;
    const sel = last?.selection;
    // La page a pu changer pendant la réponse : on ne remplace que le texte d'origine.
    const intact = !!sel && sel.to <= doc.content.size && doc.textBetween(sel.from, sel.to, "\n") === sel.text;
    if (replace && !intact) return toast(t("Le passage a changé depuis : insère le texte dans la page à la place."), "error");
    editor
      .chain()
      .focus()
      .insertContentAt(replace && sel ? { from: sel.from, to: sel.to } : intact && sel ? sel.to : doc.content.size, content)
      .run();
    toast(replace ? t("Sélection remplacée") : t("Texte inséré dans la page"));
  };

  const createMindmap = async () => {
    try {
      const doc = outlineToMindmap(output, displayTitle(page));
      const p = await api.pageCreate(page.parentId, `${displayTitle(page)} (carte)`, "mindmap");
      await api.pageSaveContent(p.id, doc);
      upsertPage(p);
      openPage(p.id);
    } catch (e) {
      fail(e);
    }
  };

  const canInsert = !!editor && page.kind === "document" && !locked;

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
        <>
          {canChat && (
            <div className="ai-tabs" role="group" aria-label={t("Assistant IA")}>
              {(["chat", "tools"] as const).map((k) => (
                <button key={k} className={`chip${tab === k ? " on" : ""}`} aria-pressed={tab === k} onClick={() => setTab(page.id, k)}>
                  {k === "chat" ? t("Discuter") : t("Outils")}
                </button>
              ))}
            </div>
          )}
          {canChat && tab === "chat" ? (
            <AiChat page={page} editor={editor} provider={active} />
          ) : (
        <>
          {locked && (
            <p className="ai-locked">
              <Icon name="lock" size={13} /> {t("Cette page est verrouillée : son contenu n'est jamais envoyé à l'IA.")}
            </p>
          )}
          <div className="ai-actions">
            {(Object.keys(LABELS) as ToolAction[]).map((a) => (
              <button
                key={a}
                className={`chip${action === a ? " on" : ""}`}
                disabled={a !== "askVault" && !pageActionsAllowed}
                onClick={() => setAction(a)}
              >
                {LABELS[a]}
              </button>
            ))}
          </div>
          {action === "translate" && (
            <select value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  en {l}
                </option>
              ))}
            </select>
          )}
          {(action === "ask" || action === "askVault") && (
            <textarea
              className="textarea"
              rows={3}
              placeholder={action === "ask" ? t("Que veux-tu savoir sur cette page ?") : t("Pose une question à tes notes…")}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run();
              }}
            />
          )}
          <p className="muted small">
            {action === "askVault"
              ? t("Les pages les plus proches de la question sont envoyées (jamais les pages verrouillées).")
              : editor && !editor.state.selection.empty && action !== "mindmap"
                ? t("Porte sur la sélection.")
                : t("Porte sur toute la page.")}{" "}
            {active && (
              <>
                {t("Modèle :")} {active.name} · {active.model || "?"}
                {active.local ? t(" (local)") : ""}
              </>
            )}
          </p>
          <div className="row">
            {running ? (
              <button className="btn" onClick={() => useAi.getState().stop(key)}>
                {t("Arrêter")}
              </button>
            ) : (
              <button className="btn primary" disabled={!active} onClick={() => run()}>
                {LABELS[action]}
              </button>
            )}
          </div>
          {last?.error && <p className="lock-error">{last.error}</p>}
          {(output || running) && (
            <div className="ai-output" ref={outRef}>
              {output || <span className="muted">…</span>}
            </div>
          )}
          {output && !running && (
            <div className="row wrap">
              {lastAction === "mindmap" ? (
                <button className="btn small" onClick={createMindmap}>
                  {t("Créer la carte mentale")}
                </button>
              ) : (
                <>
                  {canInsert && (lastAction === "rephrase" || lastAction === "translate") && last?.selection && (
                    <button className="btn small" onClick={() => insert(true)}>
                      {t("Remplacer la sélection")}
                    </button>
                  )}
                  {canInsert && (
                    <button className="btn small" onClick={() => insert(false)}>
                      {t("Insérer dans la page")}
                    </button>
                  )}
                </>
              )}
              <button className="btn small ghost" onClick={() => navigator.clipboard.writeText(output).then(() => toast(t("Copié")))}>
                {t("Copier")}
              </button>
            </div>
          )}
        </>
          )}
        </>
      )}
    </aside>
  );
}
