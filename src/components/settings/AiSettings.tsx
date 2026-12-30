import { useEffect, useState } from "react";
import { api, errorMessage } from "../../api";
import type { AiProvider, AiProviderKind, AiProviders, AiProviderView } from "../../api/types";
import { useApp } from "../../stores/app";
import { usePrefs } from "../../stores/prefs";
import { plural, t } from "../../i18n";

const KINDS: { kind: AiProviderKind; label: string; baseUrl: string; model: string }[] = [
  { kind: "anthropic", label: t("Anthropic (Claude)"), baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5" },
  { kind: "openai", label: t("OpenAI"), baseUrl: "https://api.openai.com/v1", model: "" },
  { kind: "mistral", label: t("Mistral"), baseUrl: "https://api.mistral.ai/v1", model: "mistral-large-latest" },
  { kind: "ollama", label: t("Ollama (local)"), baseUrl: "http://localhost:11434/v1", model: "" },
  { kind: "lmstudio", label: t("LM Studio (local)"), baseUrl: "http://localhost:1234/v1", model: "" },
  { kind: "custom", label: t("Compatible OpenAI (autre)"), baseUrl: "http://localhost:8080/v1", model: "" },
];

const kindInfo = (k: AiProviderKind) => KINDS.find((x) => x.kind === k)!;

export function AiSettings() {
  const fail = useApp((s) => s.fail);
  const [data, setData] = useState<AiProviders | null>(null);
  const [editing, setEditing] = useState<AiProvider | null>(null);

  useEffect(() => {
    api.aiProviders().then(setData).catch(fail);
  }, [fail]);

  if (!data) return null;
  return (
    <section className="card">
      <h3>{t("Assistant IA")}</h3>
      <p className="muted small">
        {t("Par API ou avec un modèle local. Les clés API sont rangées dans le trousseau du système, jamais en clair dans un fichier. Les pages verrouillées ne sont jamais envoyées à l'IA.")}
      </p>
      {data.providers.map((p) => (
        <ProviderRow
          key={p.id}
          p={p}
          active={data.active === p.id}
          onActivate={() => api.aiSetActive(p.id).then(setData).catch(fail)}
          onEdit={() => setEditing(p)}
          onDelete={() => api.aiProviderDelete(p.id).then(setData).catch(fail)}
        />
      ))}
      {editing ? (
        <ProviderForm
          initial={editing}
          existing={data.providers.find((x) => x.id === editing.id) ?? null}
          onCancel={() => setEditing(null)}
          onSaved={(d) => {
            setData(d);
            setEditing(null);
          }}
        />
      ) : (
        <div className="row">
          <button
            className="btn"
            onClick={() => setEditing({ id: "", kind: "ollama", name: "Ollama", baseUrl: kindInfo("ollama").baseUrl, model: "" })}
          >
            {t("Ajouter un fournisseur")}
          </button>
        </div>
      )}
      {data.providers.length > 0 && <Memory />}
    </section>
  );
}

/** Ce que l'assistant peut lire en plus des pages, et ce dont il se souvient. */
function Memory() {
  const { aiAgenda, setAiAgenda, aiMemory, setAiMemory } = usePrefs();
  const { toast, fail } = useApp();
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={aiAgenda} onChange={(e) => setAiAgenda(e.target.checked)} />
        {t("L'assistant peut lire mes tâches et mon agenda")}
      </label>
      <p className="muted small">{t("Envoyés avec tes demandes sur « Tout le carnet » et « Nouvelle page » : titres, dates et lieux. Les notes des tâches ne partent jamais.")}</p>
      <label className="check">
        <input type="checkbox" checked={aiMemory} onChange={(e) => setAiMemory(e.target.checked)} />
        {t("Garder les conversations")}
      </label>
      <p className="muted small">
        {t("Dans ton coffre, avec la page concernée. Celles des pages verrouillées ne sont jamais gardées.")}{" "}
        <button
          className="link-btn"
          onClick={() =>
            api
              .aiChatsClear()
              .then((n) => toast(plural(n, "{0} conversation oubliée", "{0} conversations oubliées")))
              .catch(fail)
          }
        >
          {t("Tout oublier")}
        </button>
      </p>
    </>
  );
}

function ProviderRow({
  p, active, onActivate, onEdit, onDelete,
}: { p: AiProviderView; active: boolean; onActivate: () => void; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="provider">
      <div className="provider-head">
        <label className="check">
          <input type="radio" checked={active} onChange={onActivate} />
          <strong>{p.name}</strong>
          <span className="muted small">
            {kindInfo(p.kind).label} · {p.model || t("aucun modèle")}
          </span>
        </label>
        <span className="row">
          <button className="btn small ghost" onClick={onEdit}>
            {t("Modifier")}
          </button>
          <button className="btn small ghost" onClick={onDelete}>
            {t("Supprimer")}
          </button>
        </span>
      </div>
      {p.needsKey && !p.hasKey && <span className="lock-error">{t("Clé API manquante.")}</span>}
    </div>
  );
}

function ProviderForm({
  initial, existing, onCancel, onSaved,
}: { initial: AiProvider; existing: AiProviderView | null; onCancel: () => void; onSaved: (d: AiProviders) => void }) {
  const [p, setP] = useState<AiProvider>(initial);
  const [key, setKey] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const info = kindInfo(p.kind);
  const needsKey = ["anthropic", "openai", "mistral", "custom"].includes(p.kind);

  const changeKind = (kind: AiProviderKind) => {
    const k = kindInfo(kind);
    setP({ ...p, kind, baseUrl: k.baseUrl, model: k.model, name: p.name && p.name !== info.label.replace(/ \(.*\)/, "") ? p.name : k.label.replace(/ \(.*\)/, "") });
    setModels([]);
  };

  const save = async (): Promise<AiProviders | null> => {
    setBusy(true);
    setMsg(null);
    try {
      // Identifiant fixé ici : enregistrer deux fois modifie le même fournisseur.
      const withId = p.id ? p : { ...p, id: crypto.randomUUID() };
      setP(withId);
      const d = await api.aiProviderSave(withId, key ? key : undefined);
      setKey("");
      return d;
    } catch (e) {
      setMsg(errorMessage(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const loadModels = async () => {
    const withId = p.id ? p : { ...p, id: crypto.randomUUID() };
    setP(withId);
    const id = withId.id;
    setBusy(true);
    try {
      await api.aiProviderSave(withId, key ? key : undefined);
      setKey("");
    } catch (e) {
      setMsg(errorMessage(e));
      setBusy(false);
      return;
    }
    try {
      const list = await api.aiModels(id);
      setModels(list);
      setMsg(list.length ? t("{0} modèle(s) trouvé(s).", list.length) : t("Aucun modèle trouvé sur ce serveur."));
      if (!p.model && list[0]) setP((x) => ({ ...x, id, model: list[0] }));
      else setP((x) => ({ ...x, id }));
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="provider">
      <div className="provider-grid">
        <span>{t("Type")}</span>
        <select value={p.kind} onChange={(e) => changeKind(e.target.value as AiProviderKind)}>
          {KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
        <span>{t("Nom")}</span>
        <input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
        <span>{t("Adresse")}</span>
        <input value={p.baseUrl} onChange={(e) => setP({ ...p, baseUrl: e.target.value })} />
        <span>{t("Modèle")}</span>
        <span className="row">
          <input list="ai-models" value={p.model} placeholder={t("nom du modèle")} onChange={(e) => setP({ ...p, model: e.target.value })} />
          <datalist id="ai-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <button className="btn small" disabled={busy} onClick={loadModels}>
            {t("Lister")}
          </button>
        </span>
        {needsKey && (
          <>
            <span>{t("Clé API")}{p.kind === "custom" ? t(" (facultative)") : ""}</span>
            <input
              type="password"
              value={key}
              autoComplete="off"
              placeholder={existing?.hasKey ? t("Enregistrée dans le trousseau (laisser vide pour la garder)") : t("Colle ta clé ici")}
              onChange={(e) => setKey(e.target.value)}
            />
          </>
        )}
      </div>
      {msg && <p className="muted small">{msg}</p>}
      <div className="row end">
        {existing?.hasKey && needsKey && (
          <button className="btn small ghost" disabled={busy} onClick={() => api.aiProviderSave(p, "").then(onSaved)}>
            {t("Oublier la clé")}
          </button>
        )}
        <button className="btn small ghost" onClick={onCancel}>
          {t("Annuler")}
        </button>
        <button
          className="btn small primary"
          disabled={busy || !p.name.trim()}
          onClick={async () => {
            const d = await save();
            if (d) onSaved(d);
          }}
        >
          {t("Enregistrer")}
        </button>
      </div>
    </div>
  );
}
