import { useEffect } from "react";
import { create } from "zustand";
import { useApp } from "../../stores/app";
import { Modal } from "./Modal";

/** À changer à chaque lot de nouveautés qui mérite d'être montré. */
const NEWS_ID = "2026-12-v10";
const KEY = "carnet.newsSeen";

const NEWS: { title: string; text: string }[] = [
  { title: "Plus rapide, plus lisible", text: "Les gros coffres s'enregistrent bien plus vite, le graphe reste fluide avec des milliers de pages. Contrastes renforcés et navigation au clavier améliorée partout." },
  { title: "Garder une page web", text: "Colle une adresse dans Ctrl K : l'article arrive dans « Pages web », sans publicités, images comprises. L'extension pour Firefox et Chrome envoie la page ou la sélection d'un clic (Paramètres → Web clipper)." },
  { title: "Lire et annoter les PDF", text: "Glisse un PDF dans une page : il s'affiche, se surligne et s'annote. Son texte et tes notes sont trouvés par Ctrl K. Clic sur une image puis « Extraire le texte » : reconnaissance hors ligne, aussi pour les PDF scannés." },
  { title: "Venir de Notion ou d'Obsidian", text: "Nouvelle page → Importer. L'archive .zip de Notion arrive telle quelle : sous-pages, images, liens et bases de données. D'Obsidian : [[liens]], ![[images]], encadrés et en-têtes YAML. Un CSV devient une base." },
  { title: "Note du jour", text: "Ctrl Maj J ou le module de la barre latérale. Les cases non cochées de la veille se reprennent en un clic. « Revue de la semaine » fait le bilan des 7 derniers jours. Agenda du jour en tête, flèches veille / lendemain, souvenirs et série sur l'accueil." },
  { title: "Dates et liens", text: "@demain, @lundi ou @25 déc lient la note de ce jour. Aperçu d'une page liée au survol, glisser une page dans le texte pour la lier." },
  { title: "Rappels", text: "Notification à l'heure d'une tâche et avant un événement (Paramètres → Rappels)." },
  { title: "Graphe", text: "Ctrl Maj G : toutes les pages et leurs liens, colorées par catégorie, avec filtre et mise en évidence des voisins." },
  { title: "Écrire plus vite", text: "Markdown collé mis en forme, typographie française, :cafe pour un emoji, Alt ↑/↓ pour déplacer un bloc, Ctrl Entrée pour cocher." },
  { title: "Tâches", text: "Sous-tâches, répétitions, cases à cocher des pages réunies, tâche depuis une sélection ou depuis Ctrl K. « Sortir les poubelles tous les lundis 20h » crée une tâche qui se répète." },
  { title: "Modèles et icônes", text: "Semaine, lecture, recette, voyage… Variables {{date}}, {{heure}}, {{semaine}} dans tes modèles. Choix d'icône avec recherche." },
  { title: "Recherche", text: "Un résultat de Ctrl K ouvre la page sur le mot cherché, sans souci d'accents. Ctrl K crée aussi pages, tâches et notes." },
  { title: "Pages longues", text: "Replie une section avec la flèche au bout d'un titre. [[Page#Titre]] mène droit à un titre (clic droit dans le sommaire pour copier le lien). Ctrl K puis « titre » pour sauter à un titre. Sélectionne un passage puis l'icône page pour le sortir dans une sous-page." },
  { title: "Écrire longtemps", text: "Objectif de mots par page (clic sur le compteur du sommaire), compteur discret et défilement machine à écrire en mode focus (Paramètres → Écriture). Ctrl K « trier » range une liste." },
  { title: "Capture rapide", text: "Ctrl Alt N depuis n'importe quelle application (à activer dans Paramètres → Général). Ctrl Maj V colle sans mise en forme. Une liste collée dans Tâches devient plusieurs tâches." },
  { title: "Ranger", text: "Clic droit sur l'onglet d'une vue de base de données : export CSV pour un tableur. Tri A → Z par clic droit, module « Récents » pour la barre latérale, lien [[…]] à copier depuis le menu de la page." },
  { title: "Sécurité", text: "Lecture seule par page, « Annuler » juste après une mise à la corbeille, vidage automatique de la corbeille (Paramètres → Coffre)." },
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
    <Modal title="Quoi de neuf dans Carnet" onClose={close}>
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
          C'est parti
        </button>
      </div>
    </Modal>
  );
}
