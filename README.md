<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/carnet-logo-dark.svg">
    <img src="docs/brand/carnet-logo.svg" alt="Carnet." width="320">
  </picture>
</p>

<p align="center">
  <b>Notes, tâches et agenda au même endroit. 100 % local, open source.</b><br>
  Linux · Windows · macOS — français et anglais
</p>

<p align="center">
  <a href="https://github.com/Ben-Jii35/Carnet./releases/latest"><b>⬇ Télécharger Carnet</b></a>
  ·
  <a href="https://github.com/Ben-Jii35/Carnet./releases/latest"><img src="https://img.shields.io/github/v/release/Ben-Jii35/Carnet.?label=version" alt="Dernière version"></a>
</p>

<p align="center">
  <img src="docs/screenshots/01-accueil.jpg" alt="Page d'accueil de Carnet">
</p>

Carnet garde tout sur ton ordinateur : pas de compte, pas de cloud, pas d'abonnement. Tes notes vivent dans un simple dossier (SQLite + fichiers), sauvegardé automatiquement. Seule connexion faite d'office : regarder sur GitHub, au lancement puis une fois par jour, si une nouvelle version existe (désactivable dans Paramètres → À propos).

## Ce qu'on y trouve

**Écrire**
- **Éditeur par blocs** : menu `/` avec aperçu du bloc, Markdown à la frappe, tableaux, code, équations, images, encadrés, blocs côte à côte.
- **PDF dans la page**, annotations et reconnaissance de texte hors ligne.
- **Correcteur** au choix : français, anglais ou espagnol, deux langues à la fois, suggestions au clic droit.
- **Onglets** et deux pages côte à côte, dessins et cartes mentales dans la page.
- Pleine largeur page par page, mode focus, sections repliables, historique des versions qui montre ce qui a changé.

**Ranger et relier**
- **Pages reliées** : liens `@` ou `[[…]]` vers une page, un titre ou une date, rétroliens, graphe.
- **Icônes et couleurs** : environ 250 icônes au trait et 1 500 emojis pour les pages, catégories et propriétés.
- **Catégories et propriétés** prêtes à l'emploi (Travail, Perso, Projets… ; Statut, Priorité, Échéance…), à garder ou modifier.
- **Tes modèles**, avec aperçu, plus la note du jour et la revue de la semaine.

**S'organiser**
- **Accueil** : capture rapide en langage naturel (« Appeler Léa demain 14h », « Sport tous les lundis »), agenda de la semaine, aperçu de la note du jour.
- **Tâches et calendrier** : sous-tâches, répétitions sur mesure, rappels propres à chaque événement, fichiers `.ics`.
- **Bases de données** : tableau, kanban, liste, galerie, calendrier, chronologie, diagramme et camembert, sur leur propre page ou affichées dans une autre. Formules simples (`[Prix] * [Quantité]`), totaux par colonne, relations dans les deux sens, fichiers, modèles de fiche, collage depuis Excel, saisie au clavier, `Ctrl Z`, import et export Excel et CSV. `Ctrl K` cherche aussi dans leurs colonnes. Fluides avec des milliers de lignes.
- **Cartes mentales et dessins** (Excalidraw).
- **Dossiers de code** dans l'arborescence : éditeur à onglets, recherche dans les fichiers, aperçu isolé et console, façon VS Code. Ouvre aussi un vrai dossier de l'ordinateur, modifié sur place. L'assistant IA peut les écrire pour toi.

**Garder la main**
- **Pages, bases et dossiers verrouillés** par un seul mot de passe, chiffrés sur le disque (Argon2id + XChaCha20-Poly1305). Le titre et l'icône restent visibles, et les sauvegardes faites avant le verrouillage gardent la version en clair.
- **Sauvegardes** automatiques, de toutes les heures à tous les X mois, avec une alerte si l'une échoue et, au choix, un mot de passe pour les copies gardées ailleurs. Une page perdue se récupère seule, sans restaurer tout le coffre.
- **Import** Notion, Obsidian, Markdown, Excel, CSV ; **export** Markdown, HTML, PDF, Word, Excel, CSV, et le coffre entier (pages, bases, dessins).
- **[Web clipper](clipper/README.md)** pour Firefox, Chrome, Edge et Brave : l'article part droit dans Carnet, sans passer par internet.
- **Tout au clavier** avec `Ctrl K`, raccourcis personnalisables, thème sombre, interface en français ou en anglais.
- **Assistant IA** optionnel (Anthropic, OpenAI, Mistral ou modèle local) : écris ce que tu veux sur cette page, tout le carnet ou une nouvelle page. Il répond, modifie ou crée des textes, bases, dessins, cartes mentales et pages HTML, même si tu passes à autre chose pendant qu'il travaille. Les pages verrouillées ne lui sont jamais envoyées.
- **Toujours là** : fermer la fenêtre laisse Carnet actif, avec une icône près de l'horloge. Les rappels sonnent, les sauvegardes et l'IA continuent. On peut revenir à une vraie fermeture dans Paramètres → Général.
- Les nouvelles versions sont signalées dans la barre latérale (vérification désactivable, rien de tes notes n'est envoyé).

<table>
  <tr>
    <td><img src="docs/screenshots/03-page.jpg" alt="Une page"></td>
    <td><img src="docs/screenshots/07-calendrier.jpg" alt="Calendrier"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/10-base-kanban.jpg" alt="Base de données en kanban"></td>
    <td><img src="docs/screenshots/11-carte-mentale.jpg" alt="Carte mentale"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/04-note-du-jour.jpg" alt="Note du jour"></td>
    <td><img src="docs/screenshots/02-accueil-sombre.jpg" alt="Accueil en thème sombre"></td>
  </tr>
</table>

## Installation

[Télécharger la dernière version](https://github.com/Ben-Jii35/Carnet./releases/latest), section *Assets* :

| Système | Fichier |
|---|---|
| Debian, Ubuntu | `.deb` : `sudo apt install ./Carnet_*.deb` |
| Fedora, openSUSE | `.rpm` : `sudo dnf install ./Carnet-*.rpm` |
| Toutes distributions Linux | `.AppImage` : `chmod +x` puis lancer |
| Arch Linux | `PKGBUILD` dans `packaging/aur/` |
| Windows 10/11 | `.exe` (installateur) ou `.msi` |
| macOS 10.15+ | `.dmg` universel. Non signé : clic droit → **Ouvrir** au premier lancement |

## Raccourcis utiles

| Raccourci | Action |
|---|---|
| `Ctrl K` | Rechercher, créer, lancer une action |
| `Ctrl N` | Nouvelle page |
| `Ctrl T`, `Ctrl W`, `Ctrl Tab` | Nouvel onglet, le fermer, passer au suivant |
| `Ctrl Maj J` | Note du jour |
| `Ctrl Maj F` | Mode focus |
| `Ctrl J` | Assistant IA |
| `Ctrl \` | Replier la barre latérale |
| `Ctrl /` | Voir et modifier les raccourcis (tous sont personnalisables) |

## Développement

Prérequis : [Rust](https://rustup.rs) stable et Node.js 22. Sous Linux :

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf
```

```bash
npm install
npm run tauri dev                  # lancer l'app
npm run typecheck && npm test      # tests front
npm run e2e                        # tests de bout en bout
cd src-tauri && cargo test         # tests Rust
npx tauri build                    # paquets dans src-tauri/target/release/bundle/
```

Tauri 2 (Rust) + React / TypeScript, éditeur TipTap, SQLite (FTS5). Détails : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Toute évolution du schéma passe par une nouvelle migration dans `src-tauri/src/db/migrations/`.

Historique des versions : [CHANGELOG](CHANGELOG.md).

## Licence

MIT — voir [LICENSE](LICENSE).
