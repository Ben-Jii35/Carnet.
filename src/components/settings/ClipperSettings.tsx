import { useState } from "react";
import { usePrefs } from "../../stores/prefs";
import { useApp } from "../../stores/app";
import { clipperToken, renewClipperToken } from "../../stores/clipper";
import { clipUrl } from "../../stores/webClip";
import { openExternal } from "../common/openExternal";

const EXTENSION_HELP = "https://github.com/Ben-Jii35/Carnet.-/tree/main/clipper#readme";

/** Paramètres → Web clipper : enregistrer une adresse, et l'extension de navigateur. */
export function ClipperSettings() {
  const { clipper, setClipper } = usePrefs();
  const toast = useApp((s) => s.toast);
  const [token, setToken] = useState(() => clipperToken());
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <section className="card">
        <h3>Enregistrer une page web</h3>
        <p className="muted small">
          Carnet télécharge la page, garde l'article sans publicités ni menus, et range ses images dans le coffre. La page arrive dans le
          dossier « Pages web ». Aussi dans <kbd>Ctrl K</kbd> → « Enregistrer une page web ».
        </p>
        <form
          className="row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!url.trim()) return;
            setBusy(true);
            const ok = await clipUrl(url);
            setBusy(false);
            if (ok) setUrl("");
          }}
        >
          <input className="input grow" type="url" inputMode="url" placeholder="https://…" aria-label="Adresse de la page" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn primary" disabled={busy || !url.trim()}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </button>
        </form>
      </section>
      <section className="card">
        <h3>Extension de navigateur</h3>
        <p className="muted small">
          Un bouton dans Firefox, Chrome, Edge ou Brave envoie la page ouverte (ou le texte sélectionné) à Carnet, connexion comprise : idéal
          pour les articles réservés aux abonnés. Carnet doit être ouvert ; rien ne passe par internet.
        </p>
        <label className="check">
          <input type="checkbox" checked={clipper} onChange={(e) => setClipper(e.target.checked)} />
          Recevoir les pages de l'extension
        </label>
        {clipper && (
          <>
            <p className="muted small">Colle ce jeton dans les options de l'extension :</p>
            <div className="row">
              <code className="token-box" aria-label="Jeton de l'extension">
                {token}
              </code>
              <button
                className="btn"
                onClick={() => {
                  void navigator.clipboard.writeText(token);
                  toast("Jeton copié");
                }}
              >
                Copier
              </button>
              <button className="btn ghost" onClick={async () => setToken(await renewClipperToken())} title="L'ancien jeton cesse de fonctionner">
                Nouveau jeton
              </button>
            </div>
          </>
        )}
        <p className="small">
          <a
            href={EXTENSION_HELP}
            onClick={(e) => {
              e.preventDefault();
              void openExternal(EXTENSION_HELP);
            }}
          >
            Installer l'extension
          </a>
        </p>
      </section>
    </>
  );
}
