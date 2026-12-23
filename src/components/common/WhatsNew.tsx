import { useEffect } from "react";
import { create } from "zustand";
import { useApp } from "../../stores/app";
import { Modal } from "./Modal";
import { t } from "../../i18n";

/** À changer à chaque lot de nouveautés qui mérite d'être montré. */
const NEWS_ID = "2026-12-v15";
const KEY = "carnet.newsSeen";

const NEWS: { title: string; text: string }[] = [
  { title: t("L'assistant IA fait plus"), text: t("Un seul champ : « Cette page », « Tout le carnet » ou « Nouvelle page ». Il modifie aussi les bases, les dessins et les cartes mentales, et Ctrl Z annule tout.") },
  { title: t("Une base dans une page"), text: t("« / » puis « Base de données » : la base s'affiche au milieu de ton texte, avec la vue de ton choix.") },
  { title: t("Kanban plus pratique"), text: t("Le « … » d'une colonne change sa couleur, son nom ou sa place. Clic droit sur une fiche pour la renommer, la dupliquer ou la déplacer.") },
  { title: t("Menu d'un bloc"), text: t("Clique sur les points à gauche d'un bloc pour le transformer, le copier, le dupliquer, le déplacer ou le supprimer.") },
  { title: t("Répétitions sur mesure"), text: t("Tous les 3 jours, un mardi et un jeudi sur deux… pour les tâches et les événements, avec un dernier jour si tu veux.") },
  { title: t("Rappels des événements"), text: t("10 minutes, une heure ou la veille, au choix pour chaque événement.") },
  { title: t("Fichiers et recherche"), text: t("Glisse n'importe quel fichier dans une page. Ctrl K trouve aussi les tâches et les événements.") },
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
