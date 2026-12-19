# Changelog

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Versions selon [SemVer](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté
- Build macOS : `.dmg` universel (Intel + Apple Silicon) produit par la CI.
- Barre latérale flottante : carte détachée des bords, repliable (`Ctrl \`), réapparaît au survol du bord gauche.

### Modifié
- Icônes de l'interface en SVG au trait à la place des emojis.

## [0.1.0] — V1 — 2026-12-19

### Ajouté
- Application Tauri 2 (Linux, Windows) avec front React + TypeScript.
- Assistant de premier lancement : création d'un coffre (emplacement + nom) ou ouverture d'un coffre existant, liste des coffres récents, bascule entre coffres.
- Structure de coffre : `vault.db`, `vault.json`, `files/{images,documents,drawings,attachments}`, `backups/`.
- Base SQLite avec migrations versionnées (schéma 1) et recherche plein texte FTS5 insensible aux accents.
- Barre latérale : arborescence de pages, sous-pages, renommage, glisser-déposer, favoris, icônes, corbeille (restauration, suppression définitive, vidage).
- Éditeur par blocs TipTap : texte, titres 1-3, listes, cases à cocher, citations, code coloré, séparateurs, images ; menu `/` et raccourcis Markdown.
- Enregistrement automatique continu.
- Images stockées par hash SHA-256 avec comptage de références ; suppression du disque synchronisée avec la corbeille ; outil de nettoyage (orphelins, fichiers inconnus ou manquants, références cassées).
- Sauvegardes automatiques configurables (intervalle, à la fermeture, dossier, rotation), sauvegarde manuelle, restauration avec sauvegarde de sécurité préalable.
- Thème clair / sombre / système.
- CI GitHub Actions : tests, puis paquets `.deb`, AppImage, `.rpm`, `.exe` et `.msi`.
