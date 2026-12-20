<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/carnet-logo-dark.svg">
    <img src="docs/brand/carnet-logo.svg" alt="Carnet." width="320">
  </picture>
</p>

# Carnet.

Application de prise de notes **100 % locale**, open source (MIT) : éditeur par blocs façon Notion, et bientôt dessins (Excalidraw) et cartes mentales. Tes données restent dans un dossier sur ton ordinateur.

> Version actuelle : **0.8.0 (V8)**. Voir le [CHANGELOG](CHANGELOG.md) et le [plan des versions](docs/ARCHITECTURE.md#7-plan-des-versions).

## Fonctionnalités

- **Accueil « poste de pilotage »** : capture rapide (tâche, événement ou note du jour en langage naturel), agenda de la semaine, mini-calendrier, aperçu de la note du jour, pages récentes, favoris, bloc-notes. Chaque bloc se masque.
- **Note du jour** (`Ctrl Maj J`) : une page par jour dans le dossier Journal, flèches veille / lendemain, modèle au choix, événements et tâches du jour en tête de page, reprise en un clic des cases non cochées de la veille. **Revue de la semaine** générée (notes, pages travaillées, tâches faites et en retard).
- **Capture rapide depuis n'importe où** : raccourci global `Ctrl Alt N` (à activer dans Paramètres).
- **Palette de commandes** (`Ctrl K`) : pages, recherche dans le contenu et toutes les actions (`>` pour les actions seules).
- **Coffres** : un coffre = un dossier autonome (`vault.db`, `vault.json`, `files/`, `backups/`). Création, ouverture, bascule entre plusieurs coffres.
- **Pages imbriquées** dans la barre latérale : créer, renommer (double-clic), déplacer par glisser-déposer ou « Déplacer vers… », dupliquer, favoris, icônes (recherche d'emojis), corbeille avec restauration. Barre latérale personnalisable (modules masquables et réordonnables).
- **Historique des versions** : une version par séance d'écriture, aperçu et restauration réversible.
- **Éditeur par blocs** : texte, titres, listes à puces / numérotées, cases à cocher, citations, code avec coloration, séparateurs, images.
  - Menu **`/`** pour insérer un bloc.
  - **Typographie française** à la frappe : « guillemets », tiret long, …, espaces insécables (désactivable).
  - Raccourcis Markdown : `#`, `##`, `###`, `-`, `1.`, `[ ]`, `>`, ` ``` `, `---`, `**gras**`, `*italique*`, `` `code` ``.
  - **Barre de mise en forme** sur la sélection : gras, italique, souligné, barré, code, lien, couleur et surlignage, type de bloc.
  - **Rechercher / remplacer** dans la page (`Ctrl F`, `Ctrl H`), **sommaire** et statistiques (`Ctrl Maj O`), **mode focus** (`Ctrl Maj F`).
  - **Sections repliables** sous chaque titre, **lecture seule** par page (`Ctrl Maj L`), image en grand au double-clic, collage sans mise en forme (`Ctrl Maj V`).
  - **Pour écrire long** : objectif de mots par page, compteur et défilement « machine à écrire » en mode focus, sélection déplacée dans une sous-page en un clic, liens vers un titre (`[[Page#Titre]]`), tri d'une liste.
- **Blocs avancés** : table des matières, sous-pages, encadrés, blocs dépliables, tableaux, équations LaTeX, pièces jointes, intégrations (vidéos, cartes, pages web), glisser-déposer des blocs avec la poignée à gauche.
- **Liens entre pages** : tape `@` ou `[[` pour lier une page (ou en créer une), ou une date (`@demain`, `@25 déc`) pour lier la note de ce jour. Chaque page affiche ses rétroliens et ses **mentions non liées** (bouton « Lier »). **Vue graphe** (`Ctrl Maj G`) de toutes les pages et de leurs liens.
- **Couvertures, icônes et modèles** : modèles fournis (journal, réunion, projet, revue de la semaine, fiche de lecture, recette, voyage) et pages personnelles réutilisables comme modèles (« Nouvelle page → Depuis un modèle… »).
- **Import / export Markdown** (avec les images), **export de tout le coffre** en dossier Markdown, **import d'un dossier** (Obsidian, export Notion, Logseq) **export HTML** autonome (images incluses) et **export PDF** (menu ⋯ de la page → Exporter en PDF / imprimer).
- **Bases de données** : propriétés typées (texte, nombre, date, sélection, multi-sélection, case, URL, relation, formule), vues tableau, kanban, liste, galerie et calendrier, filtres, tris, groupes et recherche rapide. Chaque ligne est une page. **Import CSV** (Excel, Notion…) avec types de colonnes devinés, **export CSV** d'une vue.
- **Dessins** : pages tableau blanc Excalidraw (formes, flèches, texte, main levée, images), export PNG / SVG.
- **Cartes mentales** : ajout au clavier (`Tab` enfant, `Entrée` sœur, `F2`, flèches, `Espace` pour replier), couleurs par branche, glisser-déposer pour réorganiser, mise en page automatique, collage d'un plan, export PNG / SVG / Markdown, conversion liste à puces ↔ carte.
- **Pages verrouillées** : menu ⋯ → « Verrouiller avec un mot de passe ». Contenu, images et pièces jointes chiffrés (Argon2id + XChaCha20-Poly1305), reverrouillage automatique après inactivité. ⚠️ Un mot de passe oublié rend la page **irrécupérable**.
- **Assistant IA** (`Ctrl J`) : résumer, reformuler, traduire, continuer, questions sur la page ou le coffre, carte mentale générée. Anthropic, OpenAI, Mistral ou modèle local (Ollama, LM Studio, serveur compatible OpenAI), à régler dans Paramètres → Assistant IA. Les clés API vont dans le trousseau du système. Les pages verrouillées ne sont **jamais** envoyées à l'IA.
- **Dossiers** pour ranger les pages (menu « Nouvelle page » → Dossier).
- **Tâches et calendrier** en haut de la barre latérale : saisie rapide (« demain 14h ! », « tous les lundis »), navigation au clavier, sous-tâches, tâches répétées, cases à cocher des pages réunies dans Tâches, vues mois et semaine, répétitions, glisser-déposer, **rappels** (notifications du système). Import, abonnement (`webcal://`) et export **.ics** compatibles Google Agenda, Apple Calendrier, Outlook et Thunderbird.
- **Catégories et propriétés** : étiquettes de couleur sur pages, tâches et événements, champs libres (texte, nombre, date, case, lien, choix) sur n'importe quelle page, gérés dans Paramètres.
- **Enregistrement automatique** en continu (pas de bouton « Enregistrer »).
- **Images** : collage, glisser-déposer ou `/image`. Copiées dans `files/images/<sha256>.<ext>`. Une image retirée de toutes les pages part dans la corbeille ; elle est effacée du disque quand on vide la corbeille. Un fichier utilisé par plusieurs pages n'est supprimé qu'au retrait de la dernière référence.
- **Nettoyage** (Paramètres → Coffre et sauvegardes) : détecte fichiers inutilisés, fichiers inconnus, fichiers manquants et références cassées.
- **Sauvegardes** : automatiques (intervalle en minutes / heures / jours, à la fermeture), dossier au choix, rotation, restauration depuis l'interface. Archive ZIP horodatée contenant une copie cohérente de la base (API backup SQLite) et `files/`.
- **Recherche plein texte** (`Ctrl K`), insensible aux accents.
- **Thème** clair / sombre / système. Interface en français.

### Raccourcis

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

Les paquets sont produits par la CI à chaque commit sur `main` (onglet **Actions** → dernier run → *Artifacts*) et attachés aux releases.

- **Debian / Ubuntu** : `sudo apt install ./Carnet_0.8.0_amd64.deb`
- **AppImage** : `chmod +x Carnet_0.8.0_amd64.AppImage && ./Carnet_0.8.0_amd64.AppImage`
- **Fedora / openSUSE** : `sudo dnf install ./Carnet-0.8.0-1.x86_64.rpm`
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
