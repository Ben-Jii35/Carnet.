import { useEffect } from "react";
import { create } from "zustand";
import { useApp } from "../../stores/app";
import { Modal } from "./Modal";
import { t } from "../../i18n";

/** À changer à chaque lot de nouveautés qui mérite d'être montré. */
const NEWS_ID = "2026-12-v14";
const KEY = "carnet.newsSeen";

const NEWS: { title: string; text: string }[] = [
  { title: t("Une page perdue ?"), text: t("Paramètres → Coffre et sauvegardes → Restaurer : « Récupérer une seule page » la remet dans le coffre, sans toucher au reste.") },
  { title: t("Sauvegardes avec mot de passe"), text: t("Au choix, pour les copies gardées sur une clé USB ou dans le cloud. Un mot de passe oublié les rend illisibles pour tout le monde.") },
  { title: t("Carnet reste actif"), text: t("Fermer la fenêtre garde les rappels, les sauvegardes et l'IA. Pour quitter : clic droit sur l'icône près de l'horloge. Ça se change dans Paramètres → Général.") },
  { title: t("Calendrier"), text: t("Vue Jour, durée à la souris, longs événements en une seule barre. Un événement répété se modifie pour une seule date ou toute la série.") },
  { title: t("Rappels"), text: t("Le matin, une notification avec les tâches du jour sans heure. Les rappels manqués s'affichent au retour.") },
  { title: t("Bases de données"), text: t("Formules plus simples, totaux, colonnes redimensionnables, sélection de plusieurs lignes, Ctrl Z, et filtres comme « cette semaine » ou « au moins un filtre ».") },
  { title: t("Blocs côte à côte"), text: t("« / » puis « 2 colonnes », ou glisse un bloc au bord droit d'un autre.") },
  { title: t("Retrouver et ranger"), text: t("Ctrl K filtre par type, catégorie ou date, et cherche dans les bases. Ctrl + clic choisit plusieurs pages dans la barre latérale.") },
  { title: t("Icônes et couleurs"), text: t("250 icônes au trait et 1 500 emojis, avec recherche, pour les pages, catégories et propriétés.") },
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
