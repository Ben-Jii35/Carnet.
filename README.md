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

- **Éditeur par blocs** : menu `/`, Markdown à la frappe, tableaux, code, équations, images, PDF annotables.
- **Pages reliées** : liens `@` ou `[[…]]`, rétroliens, graphe des pages.
- **Note du jour**, revue de la semaine et modèles.
- **Tâches et calendrier** : saisie en langage naturel (« Appeler Léa demain 14h »), rappels même fenêtre fermée, `.ics`.
- **Bases de données** : tableau, kanban, liste, galerie, calendrier, import et export CSV.
- **Cartes mentales et dessins** (Excalidraw).
- **Pages verrouillées**, chiffrées sur le disque (Argon2id + XChaCha20-Poly1305). Le titre et l'icône restent visibles, et les sauvegardes faites avant le verrouillage gardent la version en clair.
- **Import** Notion, Obsidian, Markdown ; **export** Markdown, HTML, PDF.
- **Tout au clavier** avec `Ctrl K`, mode focus, thème sombre.
- Assistant IA optionnel (Anthropic, OpenAI, Mistral ou modèle local) : discute avec lui, il modifie la page, même si tu passes à autre chose pendant qu'il travaille.

<table>
  <tr>
    <td><img src="docs/screenshots/03-page.jpg" alt="Une page"></td>
    <td><img src="docs/screenshots/07-calendrier.jpg" alt="Calendrier"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/10-base-kanban.jpg" alt="Base de données en kanban"></td>
    <td><img src="docs/screenshots/11-carte-mentale.jpg" alt="Carte mentale"></td>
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
| `Ctrl Maj J` | Note du jour |
| `Ctrl Maj F` | Mode focus |
| `Ctrl \` | Replier la barre latérale |
| `Ctrl /` | Voir et modifier les raccourcis |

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
