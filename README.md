<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/carnet-logo-dark.svg">
    <img src="docs/brand/carnet-logo.svg" alt="Carnet." width="320">
  </picture>
</p>

<p align="center">
  <b>Tes notes, tes tâches et ton agenda au même endroit. 100 % local, open source.</b><br>
  Linux · Windows · macOS — en français
</p>

<p align="center">
  <a href="https://github.com/Ben-Jii35/Carnet.-/releases/latest"><b>⬇ Télécharger Carnet</b></a>
  ·
  <a href="https://github.com/Ben-Jii35/Carnet.-/releases/latest"><img src="https://img.shields.io/github/v/release/Ben-Jii35/Carnet.-?label=version" alt="Dernière version"></a>
</p>

<p align="center">
  <img src="docs/screenshots/01-accueil.jpg" alt="Page d'accueil de Carnet">
</p>

# Carnet.

Carnet est une application de prise de notes **qui garde tout sur ton ordinateur** : pas de compte, pas de cloud, pas d'abonnement. Un éditeur par blocs façon Notion, une note du jour, des tâches, un calendrier, des bases de données, des dessins et des cartes mentales, reliés entre eux par des liens `[[…]]`. Tes données vivent dans un simple dossier (SQLite + fichiers), sauvegardé automatiquement.

> Version actuelle : **1.0.0**. Voir le [CHANGELOG](CHANGELOG.md) et le [plan des versions](docs/ARCHITECTURE.md#7-plan-des-versions).

## Aperçu

### Accueil : ton poste de pilotage

Capture rapide en langage naturel (« Appeler Léa demain 14h ! », « Sport tous les lundis »), agenda de la semaine, mini-calendrier, aperçu de la note du jour, pages récentes et favoris. Chaque bloc se masque, et l'app existe aussi en thème sombre.

<p align="center"><img src="docs/screenshots/02-accueil-sombre.jpg" alt="Accueil en thème sombre"></p>

### Un éditeur qui ne gêne pas

Menu `/` pour insérer un bloc, Markdown à la frappe, typographie française automatique, sommaire et statistiques, sections repliables, liens vers une page ou vers un titre (`[[Page#Titre]]`).

<p align="center"><img src="docs/screenshots/03-page.jpg" alt="Une page avec son sommaire"></p>

### Note du jour

`Ctrl Maj J` ouvre la page du jour, avec les événements et les tâches en tête. Les cases non cochées de la veille se reprennent en un clic, et la **revue de la semaine** fait le bilan.

<p align="center"><img src="docs/screenshots/04-note-du-jour.jpg" alt="Note du jour"></p>

### Tout au clavier avec `Ctrl K`

Ouvrir une page, chercher dans le contenu (sans souci d'accents), créer une tâche ou une sous-page, aller à un titre, trier une liste… et toutes les actions de l'app.

<p align="center"><img src="docs/screenshots/05-palette.jpg" alt="Palette de commandes"></p>

### Tâches et calendrier

Sous-tâches, priorités, répétitions écrites en toutes lettres, rappels, cases à cocher des pages réunies. Calendrier mois et semaine, glisser-déposer, import et abonnement `.ics` (Google Agenda, Apple, Outlook).

<table>
  <tr>
    <td><img src="docs/screenshots/06-taches.jpg" alt="Tâches"></td>
    <td><img src="docs/screenshots/07-calendrier.jpg" alt="Calendrier"></td>
  </tr>
</table>

### Bases de données

Propriétés typées (texte, nombre, date, sélection, relation, formule…), vues tableau, kanban, liste, galerie et calendrier. Filtres, tris, groupes, recherche rapide, import et export **CSV**. Chaque ligne est une page.

<table>
  <tr>
    <td><img src="docs/screenshots/09-base-tableau.jpg" alt="Base de données en tableau"></td>
    <td><img src="docs/screenshots/10-base-kanban.jpg" alt="Base de données en kanban"></td>
  </tr>
</table>

### Cartes mentales et dessins

Cartes mentales au clavier (`Tab`, `Entrée`), couleurs par branche, conversion depuis une liste. Tableau blanc Excalidraw pour les schémas. Export PNG et SVG.

<table>
  <tr>
    <td><img src="docs/screenshots/11-carte-mentale.jpg" alt="Carte mentale"></td>
    <td><img src="docs/screenshots/12-dessin.jpg" alt="Dessin"></td>
  </tr>
</table>

### Graphe des pages

`Ctrl Maj G` montre toutes tes pages et leurs liens, colorées par catégorie, avec filtre et mise en évidence des voisins.

<p align="center"><img src="docs/screenshots/08-graphe.jpg" alt="Graphe des pages"></p>

### Écrire sans distraction, protéger ce qui compte

Mode focus avec compteur de mots, objectif par page et défilement « machine à écrire ». Pages verrouillées par mot de passe, chiffrées sur le disque (Argon2id + XChaCha20-Poly1305).

<table>
  <tr>
    <td><img src="docs/screenshots/14-mode-focus.jpg" alt="Mode focus"></td>
    <td><img src="docs/screenshots/15-page-verrouillee.jpg" alt="Page verrouillée"></td>
  </tr>
</table>

### Des réglages rangés

Apparence (thème, couleur d'accent, taille, police), barre latérale personnalisable, accueil, rappels, raccourcis, coffre et sauvegardes, catégories, sécurité, assistant IA.

<p align="center"><img src="docs/screenshots/13-parametres.jpg" alt="Paramètres"></p>

## Fonctionnalités

**Écrire**
- Éditeur par blocs : titres, listes, cases à cocher, citations, encadrés, blocs dépliables, tableaux, code avec coloration, équations LaTeX, images, pièces jointes, intégrations (vidéos, cartes, pages web), table des matières.
- Barre de mise en forme sur la sélection (couleurs, surlignage, lien, tâche depuis le texte, sortir le passage dans une sous-page).
- Rechercher / remplacer (`Ctrl F`, `Ctrl H`), lecture seule par page (`Ctrl Maj L`), collage sans mise en forme (`Ctrl Maj V`), Markdown collé mis en forme.
- Historique des versions par séance d'écriture, restauration réversible.

**Relier**
- Liens `@` ou `[[` vers une page, un titre ou une date (`@demain`), rétroliens et mentions non liées (« Tout lier »), aperçu au survol, graphe.
- Catégories de couleur et propriétés libres sur les pages, tâches et événements.

**S'organiser**
- Note du jour, revue de la semaine, modèles (réunion, projet, lecture, recette, voyage…) et modèles personnels.
- Tâches et calendrier avec rappels, navigation au clavier, `.ics` en import, abonnement et export.
- Capture rapide depuis n'importe quelle application : `Ctrl Alt N` (à activer dans Paramètres).

**Garder la main sur ses données**
- Un coffre = un dossier autonome (`vault.db`, `files/`, `backups/`), plusieurs coffres possibles.
- Sauvegardes automatiques en ZIP, rotation et restauration depuis l'interface. Nettoyage des fichiers inutilisés.
- Import / export Markdown (page ou coffre entier, Obsidian et Notion compris), export HTML et PDF, CSV pour les bases.
- Assistant IA optionnel (`Ctrl J`) : Anthropic, OpenAI, Mistral ou modèle local (Ollama, LM Studio). Les pages verrouillées ne lui sont jamais envoyées.

## Raccourcis clavier

| Raccourci | Action |
|---|---|
| `Ctrl K` | Rechercher |
| `Ctrl N` | Nouvelle page |
| `Ctrl ,` | Paramètres |
| `Ctrl /` | Liste des raccourcis |
| `Ctrl Alt N` | Capture rapide depuis une autre application (à activer dans Paramètres) |
| `Ctrl Maj J` | Note du jour |
| `Ctrl Maj G` | Graphe des pages |
| `Ctrl [` / `Ctrl ]` | Page précédente / suivante |
| `Ctrl F` / `Ctrl H` | Rechercher / remplacer dans la page |
| `Ctrl Maj O` | Sommaire de la page |
| `Ctrl Maj F` | Mode focus |
| `Ctrl Maj L` | Lecture seule pour la page |
| `Ctrl \` | Replier / épingler la barre latérale |
| `/` | Insérer un bloc |
| `@` ou `[[` | Lien vers une page (ou une date : `@demain`) |
| `:` + mot | Emoji (`:cafe` → ☕) |
| `Alt ↑` / `Alt ↓` | Monter / descendre un bloc |
| `Ctrl Maj D` | Dupliquer un bloc |
| `Ctrl Entrée` | Cocher / décocher une case |
| `Entrée` dans le titre | Aller au contenu |

## Installation

**[⬇ Télécharger la dernière version](https://github.com/Ben-Jii35/Carnet.-/releases/latest)** (Linux, Windows, macOS) : les fichiers sont dans la section *Assets* de la release.

Chaque tag `vX.Y.Z` publie automatiquement une release avec tous les paquets.

- **Debian / Ubuntu** : `sudo apt install ./Carnet_1.0.0_amd64.deb`
- **AppImage** : `chmod +x Carnet_1.0.0_amd64.AppImage && ./Carnet_1.0.0_amd64.AppImage`
- **Fedora / openSUSE** : `sudo dnf install ./Carnet-1.0.0-1.x86_64.rpm`
- **Arch Linux** : `PKGBUILD` AUR dans `packaging/aur/` (`makepkg -si`).
- **Windows** : installateur `.exe` (NSIS) ou `.msi`.
- **macOS** (10.15+, Intel et Apple Silicon) : ouvrir le `.dmg` et glisser Carnet dans Applications. L'app n'est pas encore signée par Apple : au premier lancement, clic droit sur Carnet → **Ouvrir**, ou `xattr -dr com.apple.quarantine /Applications/Carnet.app`.

## Développement

Prérequis : [Rust](https://rustup.rs) stable, Node.js 22, et sous Linux les bibliothèques WebKitGTK :

```bash
# Debian / Ubuntu
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf
```

Sous macOS, il suffit des outils Xcode en ligne de commande (`xcode-select --install`). Sous Windows, WebView2 est déjà présent sur Windows 10/11 ; il faut les *Build Tools* de Visual Studio (C++).

```bash
npm install
npm run tauri dev        # lance l'application en mode développement
```

### Tests

```bash
npm run typecheck        # TypeScript
npm test                 # tests front (vitest)
cd src-tauri && cargo test   # tests Rust : coffre, fichiers, corbeille, recherche, sauvegarde
```

### Construire les paquets

```bash
npx tauri build --bundles deb,appimage     # Linux
npx tauri build --bundles nsis,msi         # Windows
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx tauri build --bundles app,dmg --target universal-apple-darwin   # macOS
```

Les paquets sont dans `src-tauri/target/release/bundle/`.

## Architecture

Tauri 2 (Rust) + React / TypeScript / Vite, éditeur TipTap, SQLite (FTS5). Le cœur Rust est seul à lire et écrire la base et les fichiers ; le front passe par des commandes typées (`src/api/`). Détails, schéma de la base et plan des versions : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```
src/           front React (composants, stores, éditeur)
src-tauri/     cœur Rust (coffre, base, fichiers, sauvegardes) + tests
docs/          architecture
```

**Règle d'or** : toute évolution du schéma passe par une nouvelle migration dans `src-tauri/src/db/migrations/`. On ne modifie jamais une migration publiée.

## Licence

MIT — voir [LICENSE](LICENSE).
