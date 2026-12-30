import { useEffect } from "react";
import { create } from "zustand";
import { useApp } from "../../stores/app";
import { Modal } from "./Modal";
import { t } from "../../i18n";

/** À changer à chaque lot de nouveautés qui mérite d'être montré. */
const NEWS_ID = "2026-12-v1.6.0";
const KEY = "carnet.newsSeen";

const NEWS: { title: string; text: string }[] = [
  { title: t("Onglets et deux pages côte à côte"), text: t("Clic droit sur une page → « Ouvrir à côté » ou « Ouvrir dans un nouvel onglet » (Ctrl T). Les onglets n'apparaissent qu'à partir de deux pages.") },
  { title: t("Un seul mot de passe"), text: t("Le mot de passe commun ouvre tout ce que tu verrouilles : pages, bases et dossiers entiers.") },
  { title: t("Bases de données"), text: t("Collage depuis Excel, saisie au clavier, vue Chronologie, relations dans les deux sens, totaux, fichiers dans les colonnes et modèles de fiche.") },
  { title: t("Excel et Word"), text: t("Importe un classeur Excel, exporte une vue en Excel ou une page en Word.") },
  { title: t("Dates des bases dans le calendrier"), text: t("À activer avec le bouton « Dates de mes bases », à droite du calendrier.") },
  { title: t("Noter en un instant"), text: t("Le raccourci global ouvre une petite fenêtre, sans quitter ce que tu fais. Carnet peut aussi démarrer avec l'ordinateur (Paramètres).") },
  { title: t("Dossier de code de ton ordinateur"), text: t("« + » puis « Dossier de code de l'ordinateur… » : tu modifies les vrais fichiers, sur place.") },
  { title: t("Historique plus clair"), text: t("« Voir ce qui a changé depuis » montre les différences, et les bases ont maintenant leur historique.") },
];

const useNews = create<{ open: boolean }>(() => ({ open: false }));
export const openWhatsNew = () => useNews.setState({ open: true });

export function WhatsNewHost() {
  const open = useNews((s) => s.open);
  const vault = useApp((s) => s.vault);
  useEffect(() => {
    if (!vault) return;
    try {
      if (localStorage.getItem(KEY) !== NEWS_ID) useNews.setState({ open: true });
    } catch {
      /* stockage indisponible : on ne montre rien */
    }
  }, [vault?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, NEWS_ID);
    } catch {
      /* rien */
    }
    useNews.setState({ open: false });
  };
  return (
    <Modal title={t("Quoi de neuf dans Carnet")} onClose={close}>
      <div className="news-list">
        {NEWS.map((n) => (
          <div key={n.title} className="news-item">
            <strong>{n.title}</strong>
            <span className="muted">{n.text}</span>
          </div>
        ))}
      </div>
      <div className="row end">
        <button className="btn primary" onClick={close}>
          {t("C'est parti")}
        </button>
      </div>
    </Modal>
  );
}
