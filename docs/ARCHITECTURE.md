# Carnet. — Architecture

Application de notes de bureau, 100 % locale et mono-utilisateur : éditeur par blocs façon Notion, dessins (Excalidraw) et cartes mentales, dans des « coffres » stockés sur disque.

## 1. Choix techniques

| Couche | Choix | Pourquoi |
|---|---|---|
| Shell applicatif | **Tauri 2** (Rust) | Binaire léger (~10 Mo), WebView système, génère nativement `.deb`, `.rpm`, AppImage, `.msi`/NSIS. |
| Front | **React 19 + TypeScript + Vite** | Écosystème le plus large pour TipTap, Excalidraw, React Flow. |
| Éditeur par blocs | **TipTap 3** (ProseMirror, MIT) | Contrôle total du schéma (indispensable pour les futurs blocs base de données, carte mentale intégrée, équations…). BlockNote est plus « clé en main » mais une partie de ses paquets est sous GPL/licence commerciale ; TipTap reste MIT de bout en bout. Menu `/`, poignée de glisser-déposer et raccourcis Markdown sont fournis par des extensions TipTap ou écrits par nous. |
| État front | **Zustand** | Simple, peu de code, suffisant pour une app mono-utilisateur. |
| Données | **SQLite via `rusqlite`** (feature `bundled`) | SQLite embarqué (même version partout, FTS5 inclus), API de backup en ligne. |
| Recherche | **FTS5** (`unicode61 remove_diacritics 2`) | Recherche plein texte rapide, insensible aux accents. |
| Migrations | Migrations SQL versionnées, `PRAGMA user_version` | Aucune évolution de schéma sans migration ; testées à chaque build. |
| Fichiers | Stockage par **hash SHA-256 + extension** | Noms stables, sans conflit, dédoublonnage gratuit. |
| Sauvegarde | API backup SQLite + archive ZIP (`zip`) | Copie cohérente même pendant une écriture. |
| Plus tard | Excalidraw (`@excalidraw/excalidraw`, MIT), React Flow (`@xyflow/react`, MIT) + `elkjs`/`d3-hierarchy`, `argon2` + `chacha20poly1305`, `keyring` | Voir §6. |

**Rust fait autorité sur les données.** Le front ne touche jamais au disque ni à SQLite : il appelle des commandes Tauri typées (`invoke`). Cela permet le chiffrement côté Rust (la clé ne quitte pas le processus natif) et garantit l'intégrité du coffre.

## 2. Arborescence du projet

```
Carnet.-/
├── src/                         # Front React
│   ├── main.tsx, App.tsx
│   ├── api/                     # Wrappers typés des commandes Tauri (un seul point d'entrée)
│   ├── stores/                  # Zustand : vault, pages, settings, ui
│   ├── components/
│   │   ├── onboarding/          # Assistant premier lancement
│   │   ├── sidebar/             # Arborescence, favoris, bascule de coffre
│   │   ├── editor/              # Page « document » : TipTap + extensions (menu /, images), autosave
│   │   ├── search/              # Palette de recherche (Ctrl+K)
│   │   ├── trash/               # Corbeille
│   │   ├── settings/            # Réglages, sauvegardes, nettoyage
│   │   └── common/              # Modales, menus contextuels
│   └── styles/                  # Thème clair / sombre (variables CSS)
├── src-tauri/
│   ├── src/
│   │   ├── main.rs, lib.rs      # Bootstrap Tauri, enregistrement des commandes
│   │   ├── commands.rs          # Couche fine : sérialisation, erreurs → front
│   │   ├── vault.rs             # Création / ouverture / structure / vault.json
│   │   ├── db/                  # Connexion, migrations/
│   │   ├── pages.rs             # Pages, arbre, contenu et données dérivées
│   │   ├── trash.rs             # Corbeille
│   │   ├── files.rs             # Import, comptage de références, nettoyage
│   │   ├── search.rs            # FTS5
│   │   ├── backup.rs            # Sauvegarde, rotation, restauration, planificateur
│   │   ├── state.rs             # État partagé + planificateur de sauvegardes
│   │   └── app_config.rs        # Liste des coffres connus (dossier config de l'OS)
│   │                            # (lib.rs sert aussi le schéma `carnet://`)
│   ├── tests/                   # Tests d'intégration Rust (coffre, fichiers, backup)
│   ├── icons/
│   └── tauri.conf.json
├── packaging/                   # linux/ (.desktop, AppStream), aur/ (PKGBUILD)
├── .github/workflows/           # CI : tests + build des paquets
├── docs/ARCHITECTURE.md
├── README.md, CHANGELOG.md, LICENSE
```

## 3. Le coffre sur disque

```
MonCoffre/
├── vault.db          # SQLite (WAL)
├── vault.json        # { "id", "name", "schemaVersion", "createdAt", "settings": {...} }
├── files/
│   ├── images/       # <sha256>.<ext>
│   ├── documents/
│   ├── drawings/
│   └── attachments/
└── backups/          # carnet-<nom>-AAAAMMJJ-HHMMSS.zip
```

La liste des coffres connus et le dernier ouvert sont dans le dossier de configuration de l'OS (`~/.config/app.carnet/` ou `%APPDATA%\app.carnet\`), **pas** dans le coffre : un coffre reste un dossier autonome, déplaçable et sauvegardable tel quel.

Les fichiers sont servis à la WebView par un schéma URI maison `carnet://file/<id>`, et non par chemin direct : plus tard, ce même point d'entrée déchiffrera à la volée les pièces jointes des pages verrouillées.

## 4. Schéma de la base (V1, migration 001)

```sql
CREATE TABLE pages (
  id           TEXT PRIMARY KEY,           -- UUID v7 (triable dans le temps)
  parent_id    TEXT REFERENCES pages(id),
  kind         TEXT NOT NULL DEFAULT 'document',  -- document | drawing | mindmap | database (futurs)
  title        TEXT NOT NULL DEFAULT '',
  icon         TEXT,                        -- emoji, ou icône au trait : icon:nom[:#rrggbb]
  cover_file   TEXT REFERENCES files(id),
  position     REAL NOT NULL,               -- ordre entre frères (fractionnel : insertion sans renumérotation)
  is_favorite  INTEGER NOT NULL DEFAULT 0,
  is_locked    INTEGER NOT NULL DEFAULT 0,  -- V5 : contenu chiffré
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  trashed_at   INTEGER                      -- NULL = vivante ; non NULL = dans la corbeille
);

CREATE TABLE page_content (
  page_id   TEXT PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  format    TEXT NOT NULL,      -- 'tiptap-json' | 'excalidraw-json' | 'mindmap-json' | 'encrypted'
  data      BLOB NOT NULL,      -- JSON (ou blob chiffré, format « encrypted », en V5)
  text      TEXT NOT NULL DEFAULT ''  -- texte brut extrait, pour la recherche et l'IA
);

CREATE TABLE files (
  id          TEXT PRIMARY KEY,     -- sha256 hex
  category    TEXT NOT NULL,        -- images | documents | drawings | attachments
  ext         TEXT NOT NULL,
  mime        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  original_name TEXT,
  created_at  INTEGER NOT NULL,
  orphaned_at INTEGER                -- plus aucune référence : candidat à la suppression
);

CREATE TABLE file_refs (            -- comptage de références
  page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES files(id),
  PRIMARY KEY (page_id, file_id)
);

CREATE TABLE page_links (           -- liens [[ ]] / @ et rétroliens (V2)
  source_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  PRIMARY KEY (source_id, target_id)
);

CREATE VIRTUAL TABLE pages_fts USING fts5(
  title, text, page_id UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);  -- réglages internes (JSON)
```

**Pourquoi le contenu est un document JSON par page et non une ligne par bloc ?** L'éditeur (ProseMirror) manipule un document ; découper en lignes à chaque frappe coûte cher et complique l'annulation. Les besoins « par bloc » (recherche, liens, fichiers, IA) sont couverts par des **tables dérivées** recalculées à chaque enregistrement (`page_content.text`, `file_refs`, `page_links`, `pages_fts`). Les bases de données Notion (V3) auront, elles, leurs propres tables relationnelles (`db_properties`, `db_rows`, `db_views`).

### Bases de données (migration 003)

Une base est une page `kind = 'database'` ; chaque ligne est une page enfant (on l'ouvre comme n'importe quelle page). `db_properties` décrit les colonnes (type + options JSON : choix, base liée, expression de formule, format), `db_values` stocke une valeur JSON par (ligne, propriété), `db_views` les vues (type + configuration JSON : filtres, tris, groupe, propriété date, colonnes masquées). Filtres, tris, groupes et formules sont évalués côté interface (`src/components/database/logic.ts`, `formula.ts`), testés unitairement. Les totaux de colonne (`totals.ts`) sont recalculés à l'affichage ; seul le calcul choisi est gardé, dans la configuration de la vue (`totals`). Une formule cite les propriétés par leur nom : `renameRefs` met à jour les formules quand une propriété est renommée. Annuler (`history.ts`) garde en mémoire, par base, l'écriture inverse de chaque changement ; `db_restore_property` et `db_restore_view` remettent une propriété ou une vue avec le même identifiant. La largeur des colonnes est dans la configuration de la vue (`widths`).

### Cycle de vie d'un fichier (synchronisation avec le dossier)

1. Import d'une image → hash SHA-256 → copie vers `files/images/<hash>.<ext>` (si déjà présente : dédoublonnage) → ligne `files`.
2. À chaque enregistrement d'une page, Rust extrait les fichiers référencés du JSON et **remplace** les `file_refs` de la page.
3. Un fichier dont le nombre de références tombe à 0 reçoit `orphaned_at` : il apparaît dans la corbeille (restaurable : il suffit de le réutiliser ou d'annuler).
4. Une page mise à la corbeille garde ses références : ses images restent sur disque.
5. **Vider la corbeille** supprime définitivement les pages, leurs références, puis efface du disque tous les fichiers sans référence.
6. **Nettoyage** (manuel) : détecte les fichiers sur disque absents de la base, les lignes `files` dont le fichier a disparu, et les références cassées.

## 5. Enregistrement et sauvegarde

- **Enregistrement continu** : l'éditeur envoie le document 500 ms après la dernière frappe (debounce) et à la perte de focus / fermeture. Écriture dans une transaction unique (contenu + tables dérivées + FTS). SQLite en mode WAL.
- **Sauvegarde** : réglages dans `vault.json` (actif, intervalle en minutes, à la fermeture, dossier, nombre conservé). Un thread Rust planifie les sauvegardes. Chaque sauvegarde : `rusqlite::backup` vers un fichier temporaire → ZIP horodaté avec `vault.db`, `vault.json`, `files/` → rotation.
- **Restauration** : vérification de l'archive → sauvegarde de sécurité de l'état actuel → fermeture de la base → remplacement de `vault.db` et `files/` → réouverture (et migrations si l'archive est plus ancienne).
- **Mot de passe** (`backup_lock.rs`, facultatif) : le ZIP est préparé dans le coffre puis chiffré par blocs (XChaCha20-Poly1305) dans un fichier `.carnet`. La clé aléatoire est en tête du fichier, chiffrée par le mot de passe (Argon2id), et aussi dans `vault.json` pour les sauvegardes automatiques : la protection vaut pour les copies rangées ailleurs, pas pour le coffre.

## 5 bis. Tests

| Niveau | Outil | Où |
|---|---|---|
| Rust (unitaires, intégration) | `cargo test` | `src-tauri/src/**`, `src-tauri/tests/` |
| Front (logique, jsdom) | Vitest (`npm test`) | `src/**/*.test.ts` |
| Bout en bout | Playwright (`npm run e2e`) | `e2e/*.e2e.ts` |
| Gros coffre (5 000 pages) | `cargo test --release --test perf_tests -- --ignored --nocapture` | `src-tauri/tests/perf_tests.rs` |

Les tests de bout en bout lancent le build de production dans Chromium avec un **faux cœur Rust** (`e2e/fake-tauri.js`) qui remplace `window.__TAURI_INTERNALS__` : pages, contenus et recherche sont gardés en mémoire. Ils couvrent les parcours principaux, un audit d'accessibilité automatique (axe, WCAG 2.1 AA, échec sur les violations sérieuses ou critiques) et des seuils de temps sur 5 000 pages.

L'index plein texte `pages_fts` partage son `rowid` avec `pages` (migration 009) : une page y est retrouvée directement, sans parcours. Ne jamais lancer `VACUUM` sans reconstruire cet index (VACUUM peut renuméroter les `rowid`).

## 5 ter. Langues

L'interface est traduite façon gettext : le texte français du code sert de clé. `t("Nouvelle page")` (alias `tl` dans les fichiers où `t` est déjà pris) renvoie la traduction de `src/i18n/en.ts`, ou le français si elle manque ; `{0}`, `{1}`… sont remplacés par les arguments. La langue est lue une fois au démarrage (`localStorage["carnet.lang"]`, sinon langue du système) ; la changer recharge la fenêtre, donc aucun composant n'a besoin de s'abonner. `locale()` donne la locale des dates et nombres, `lang()` le code de langue (titres des notes du jour, `<html lang>`, correcteur). Ajouter un texte : l'écrire en français dans `t(...)` puis ajouter sa traduction dans `en.ts`. Les tests Vitest forcent le français (`src/test-setup.ts`), Playwright tourne en `fr-FR` sauf `e2e/i18n.e2e.ts`.

## 6. Préparé pour la suite

- **Types de page** : `pages.kind` + `page_content.format`. Le front choisira le moteur selon `kind` (un dossier par moteur sous `src/components/`). Ajouter Dessin ou Carte mentale = un nouveau moteur, sans toucher au reste.
- **Chiffrement (V5)** : sel et paramètres Argon2id par page dans une table `page_keys`, contenu chiffré XChaCha20-Poly1305 dans `page_content.data` (`format = 'encrypted'`), `text` vidé et page retirée de `pages_fts`. Les pièces jointes chiffrées sont stockées sous `files/attachments/<uuid>.bin` (le hash du clair ne doit pas fuiter) et déchiffrées par le schéma `carnet://`.
- **IA (V6)** : module Rust `ai/` avec un trait `Provider` (OpenAI-compatible, Anthropic, Ollama/LM Studio). Clés dans le trousseau via `keyring`. Le module refuse toute page `is_locked = 1` au niveau Rust, pas seulement dans l'UI.

## 7. Plan des versions

| Version | Contenu |
|---|---|
| **V1** (livrée, 0.1.0) | Projet Tauri Linux/Windows · assistant premier lancement · créer/ouvrir/basculer de coffre · arborescence (créer, renommer, déplacer, supprimer, corbeille, favoris) · éditeur par blocs de base (texte, titres, listes, cases, code coloré, citations, séparateur, images) avec menu `/` et raccourcis Markdown · enregistrement continu · images dans `files/images/` avec suppression synchronisée + nettoyage · sauvegarde auto + restauration · recherche plein texte · thème clair/sombre · CI qui produit `.deb` + AppImage. |
| V2 (livrée, 0.2.0) | Éditeur complet (callouts, toggles, tableaux, fichiers, embeds, équations KaTeX, glisser-déposer de blocs) · liens `[[ ]]`/`@` et rétroliens · icônes et couvertures · modèles · import/export Markdown, export PDF. |
| V3 (livrée, 0.3.0) | Bases de données (propriétés typées, vues tableau/kanban/liste/galerie/calendrier, filtres, tris, groupes, formules) · packaging complet (`.rpm`, `.msi`/NSIS, PKGBUILD AUR, AppStream). |
| V4 (livrée, 0.4.0) | Pages « Dessin » (Excalidraw) et « Carte mentale » (moteur maison : mise en page auto, clavier, replis, couleurs, glisser-déposer, conversion liste ↔ carte, export PNG/SVG). |
| V5 (livrée, 0.5.0) | Pages verrouillées chiffrées (Argon2id + XChaCha20-Poly1305), fichiers chiffrés, reverrouillage automatique. |
| V9 (en cours) | Paramètres par catégories, barre latérale personnalisable, accueil « poste de pilotage », palette de commandes, apparence, sommaire, rechercher/remplacer, mode focus, historique des versions, duplication, export/import de dossiers Markdown, sous-tâches et tâches répétées (migration 008), vue graphe, mentions non liées, barre de mise en forme, navigation de la note du jour. |
| V8 (livrée, 0.8.0) | Catégories (pages, tâches, événements), propriétés libres des pages, gestion dans les Paramètres. |
| V7 (livrée, 0.7.0) | Dossiers, tâches, calendrier (mois/semaine, répétitions), import / abonnement / export iCalendar. |
| V6 (livrée, 0.6.0) | Assistant IA (Anthropic, OpenAI, Mistral, Ollama, LM Studio, compatible OpenAI), clés dans le trousseau, pages verrouillées jamais envoyées. |

L'ordre V3/V4/V5 pourra être revu selon tes retours.

### Pages dessin et carte mentale (V4)

| Type (`pages.kind`) | Format (`page_content.format`) | Contenu |
|---|---|---|
| `document`, `database` | `tiptap-json` | document TipTap |
| `drawing` | `excalidraw-json` | `{ elements, appState, files }` ; `files.<id>.vaultFileId` pointe vers un fichier du coffre (pas de dataURL dans la page) |
| `mindmap` | `mindmap-json` | `{ root: { id, text, color?, collapsed?, pageId?, children[] } }` |
| `code` | `code-json` | `{ files: [{ path, content, base64? }], folders? }` |

`pages::derive(format, doc)` calcule pour chaque format le texte indexé, les fichiers référencés et les liens. Les positions des nœuds d'une carte ne sont pas enregistrées : la mise en page est recalculée à l'affichage, ce qui garde le format simple et les conversions sans perte. Excalidraw est chargé à la demande et ses polices sont servies par l'application (`/excalidraw/fonts`).


### Pages verrouillées (V5)

```
mot de passe ──Argon2id(sel, 64 Mio, t=3)──▶ KEK ──XChaCha20-Poly1305──▶ clé de page (aléatoire, 256 bits)
clé de page ──XChaCha20-Poly1305──▶ contenu (page_content.format = 'encrypted')
            └────────────────────▶ fichiers  (files/attachments/enc-<uuid>.bin)
```

- `page_keys` : paramètres Argon2, sel, clé de page chiffrée (`nonce || chiffré`), indice facultatif.
- Données associées (AAD) `carnet:<rôle>:<id>` : un bloc chiffré déplacé vers une autre page ou un autre rôle ne se déchiffre pas.
- Les clés déverrouillées vivent dans `Vault.keys` (mémoire, effacées à la destruction via `zeroize`), jamais sur le disque. Un thread reverrouille les pages inactives et émet `pages-locked`.
- Une page verrouillée n'a aucune donnée dérivée en clair (texte, FTS, liens, `file_refs`). Au verrouillage : `PRAGMA secure_delete`, `optimize` de FTS5, `wal_checkpoint(TRUNCATE)`, suppression des originaux d'images non partagés.
- `carnet://localhost/enc-<uuid>` sert un fichier chiffré seulement si sa page est déverrouillée (`Cache-Control: no-store`). L'ouverture dans une autre application est refusée (elle exigerait une copie en clair).
- Le module IA (V6) ne lit jamais le contenu d'une page dont `is_locked` n'est pas 0 : le contrôle est fait côté Rust.

### Assistant IA (V6)

- `src-tauri/src/ai.rs` : fournisseurs (`Provider` sans clé), tâches (`Task`), construction du prompt et clients en continu. Anthropic passe par le SDK Rust officiel (`anthropic`, avec repli côté serveur sur refus) ; les autres par l'API compatible OpenAI (`/chat/completions` en SSE).
- Les clés sont lues et écrites dans le trousseau via `keyring` (service `app.carnet.desktop`, compte `ai:<id>`), dans un thread dédié. La configuration (`config.json`) ne contient que type, nom, URL et modèle.
- Le prompt est toujours construit côté Rust depuis les pages stockées : le front n'envoie que des identifiants de pages et la sélection, vérifiée contre le texte. `page_text` refuse toute page `is_locked = 1` ou au format `encrypted` ; une fiche verrouillée garde son numéro dans sa base, sans nom ni valeurs.
- Portée d'une demande (`Scope`) : `page` (la page affichée et les bases qu'elle affiche), `vault` (jusqu'à 8 pages proches, choisies par `ai_pages::relevant` avec la recherche FTS ; une fiche trouvée par ses colonnes amène sa base) ou `new` (la page affichée sert de source). Pas de tâches prédéfinies : le modèle déduit de la demande s'il doit répondre, modifier ou créer.
- `ai_pages.rs` écrit chaque sorte de page avec des numéros : blocs, lignes, idées, formes. Le modèle répond par du texte et des balises `<edit op="…" page="n">`, un format texte qui marche aussi avec les modèles locaux sans appel d'outils. `src/components/ai/targets.ts` relève les pages avant l'envoi puis applique les balises : `pageEdits.ts` (textes, une transaction), `databaseEdits.ts` (une étape de l'historique de la base), `mapEdits.ts`, `drawingEdits.ts`. La numérotation doit rester la même des deux côtés. Ce que l'utilisateur a changé pendant la réponse n'est pas écrasé, les blocs sans équivalent Markdown ne sont jamais réécrits, et aucune image distante n'est insérée. La conversation reste en mémoire.
- Demandes en arrière-plan : elles vivent dans `src/stores/ai.ts`, pas dans le panneau (une par conversation, donc par page, plusieurs à la fois). À l'arrivée de la réponse, `editPage` (`src/components/editor/livePages.ts`) modifie l'éditeur si la page est affichée, sinon le contenu stocké via un éditeur invisible (`editCanvas` pour les dessins et cartes) ; l'ouverture d'une page attend la fin d'une telle écriture. Une page verrouillée entre-temps arrête la demande et efface la conversation ; lecture seule, corbeille et changement de coffre empêchent toute modification. `AiActivity.tsx` signale les demandes qui ne sont pas à l'écran.
- Commandes : `ai_providers`, `ai_provider_save`, `ai_provider_delete`, `ai_set_active`, `ai_models`, `ai_pages`, `ai_run` (événements `ai-chunk`), `ai_cancel`.

### Dossiers, tâches et calendrier (V7)

- Dossier = page `kind = 'folder'` (contenu TipTap vide, ni verrou ni IA). Aucun changement de schéma pour eux.
- Migration 5 : tables `tasks`, `calendars`, `events`. Les dates sont en heure locale « flottante » (`AAAA-MM-JJ` ou `AAAA-MM-JJTHH:MM:SS`) ; la fin d'une journée entière est exclusive, comme en iCalendar. Un lien vers une page passe à `NULL` quand la page est supprimée définitivement.
- `src-tauri/src/ical.rs` : lecture / écriture iCalendar (dépliage des lignes, échappements, `TZID` via `chrono-tz`, `DURATION`, `EXDATE`, `RECURRENCE-ID`) et calcul des répétitions (`FREQ` jour/semaine/mois/année, `INTERVAL`, `COUNT`, `UNTIL`, `BYDAY`, `BYMONTHDAY`, `BYMONTH`, `BYSETPOS`).
- `src-tauri/src/agenda.rs` : stockage, occurrences d'une plage (`agenda_range`), import, abonnement (lecture seule, remplacé en bloc à l'actualisation, un échec ne vide rien), export. Le téléchargement d'un abonnement n'envoie que l'adresse saisie (http/https uniquement, 20 Mio max).
- Modifier une seule date d'une série (`event_detach`) l'exclut de la série (`exdates`) et crée un événement à part ; les exclusions suivent la série quand elle change d'heure.
- `page_versions.files` (migration 012) liste les fichiers de chaque version : `files::list_orphans` ne propose à l'effacement que ceux qu'aucune page ni version n'utilise.
- `copy.rs` : copie complète d'une page ou d'une base (« Dupliquer » et modèles), avec de nouveaux identifiants.
- `backup_pages.rs` : ouvre une sauvegarde dans `.backup-pages/` (effacé à la fermeture), liste ses pages et en ajoute une au coffre.
- `autosave.ts` : un enregistrement qui échoue reste en attente avec son contenu, repart toutes les 5 s et se signale (`SaveAlert`).

### Catégories et propriétés (V8)

- Migration 6 : `categories` (nom unique sans casse, couleur), `item_categories` (rattachement à une page, une tâche ou un événement ; nettoyé par déclencheurs à la suppression de l'élément, y compris en cascade), `page_properties` (définitions communes au coffre) et `page_property_values` (valeurs JSON validées par type).
- `src-tauri/src/categories.rs` : création, renommage, rattachements, conversion des valeurs quand une propriété change de type (ce qui ne se convertit pas est effacé, après confirmation dans l'interface).
- Migration 10 : `categories.icon` (NULL = icône déduite du nom). L'icône et la couleur d'une propriété sont dans son JSON `options`. Listes, déduction et classiques : `src/components/categories/look.ts`.
- `classics_add` crée les classiques dans la langue de l'interface, une seule fois par coffre (`classicsAdded` dans `vault.json`), sans toucher aux noms déjà pris.
- L'import iCalendar crée ou réutilise les catégories par nom ; l'export écrit `CATEGORIES`.

### Historique des versions (V9)

- Migration 7 : `page_versions` (contenu JSON complet, titre, nombre de mots). Avant chaque enregistrement, `versions::snapshot` garde l'état précédent si la dernière version a plus de 10 minutes : une version par séance d'écriture, 50 au plus par page.
- Restaurer garde d'abord l'état courant : la restauration se défait depuis l'historique.
- Une page verrouillée n'a pas d'historique : ses versions en clair sont effacées dans la transaction du verrouillage.
- Préférences d'interface (barre latérale, accueil, apparence, démarrage) : `localStorage`, propres à l'ordinateur (`src/stores/prefs.ts`).

### Arrière-plan et mises à jour

- Fermer la fenêtre la cache (`window_hide`) si la préférence `keepRunning` est active et qu'un coffre est ouvert ; sinon elle est détruite et Carnet quitte. L'interface (`src/stores/background.ts`) enregistre d'abord ce qui est en attente, puis reverrouille les pages.
- `src-tauri/src/background.rs` : icône près de l'horloge (sous Linux en D-Bus pur, feature `linux-ksni`). « Quitter » envoie `quit-requested` à l'interface, qui enregistre puis appelle `app_quit` ; sans réponse, Carnet quitte au bout de 4 s. Sur un bureau sans zone d'icônes, relancer Carnet rouvre la fenêtre.
- Les minuteurs d'une fenêtre cachée sont ralentis par le système : le cœur émet `background-tick` toutes les 30 s pour les rappels et la vérification des versions.
- `state::backup_on_close` sert à la fermeture de la fenêtre et à la sortie ; il compare `total_changes` de SQLite pour ne pas refaire une sauvegarde identique.
- `update_check` lit la dernière release publiée sur GitHub (pré-versions exclues) et compare les numéros. Rien n'est téléchargé.

### Tâches, liens et graphe (V9)

- Migration 8 : `tasks.parent_id` (sous-tâches, un seul niveau, vérifié dans `agenda::check_parent`) et `tasks.rrule` (`FREQ=DAILY|WEEKLY|MONTHLY|YEARLY`, ou jours ouvrés). Pas de clé étrangère : la suppression en cascade est faite dans le code. Cocher une tâche répétée avance son échéance (`agenda::next_due`) et décoche ses sous-tâches.
- `page_links_all` alimente la vue graphe (disposition par forces côté interface, `src/components/graph/layout.ts`, déterministe).
- `page_unlinked_mentions` cherche le titre exact dans l'index plein texte, hors pages qui ont déjà un lien ; `page_link_mention` remplace la première mention (hors code et liens) par un `pageLink` et réenregistre la page (donc historique et index à jour).

### Grandes bases, sélection de pages, rappels manqués (V12)

- Tableaux : au-delà de 120 lignes, `virtual.tsx` les découpe en `<tbody>` de 40 qui n'existent que près de l'écran (`IntersectionObserver`), ou tous avant une impression. Des lignes invisibles portent le contenu le plus long de chaque colonne : la largeur automatique ne bouge pas au défilement.
- Rappels : l'instant du dernier passage est gardé par coffre dans `localStorage` ; au démarrage, la première vérification couvre l'intervalle (7 jours au plus).
- `event_restore` remet un événement tel qu'il était (même identifiant, dates exclues, catégories) ; il sert au bouton « Annuler ».

### Base dans une page, rappels par événement (V15)

- Bloc `databaseBlock` : seulement `pageId` (la base, donc un lien indexé comme les autres), `viewId` et le nom. Il affiche `DatabaseView` en mode `embedded` ; les données restent dans la base. `src/components/database/embedded.ts` recharge les autres vues de la même base à l'écran et transforme le bloc en tableau pour les exports. L'IA ne reçoit que le nom de la base.
- Migration 13 : `events.reminder`, en minutes avant le début (avant minuit pour une journée entière, donc négatif pour « le jour même à 9 h ») ; NULL suit le réglage général, -1 = aucun rappel. Lu et écrit en `VALARM` dans les `.ics`.

### Dossiers de code, diagrammes (V16)

- Page `kind = 'code'`, format `code-json` : `{ files: [{ path, content, base64? }], folders? }`, où `folders` ne garde que les dossiers vides (`src-tauri/src/code.rs`, même règles de chemin dans `src/components/code/model.ts`). Aucun changement de schéma : historique, verrouillage, recherche, copie et sauvegardes marchent comme pour les autres pages. Les images ajoutées sont en base64 dans le contenu, 10 Mo au plus par dossier.
- Éditeur : CodeMirror 6, chargé à la demande ; les langages rares aussi (`@codemirror/language-data`). `CodeView` s'enregistre avec `registerCanvas`, comme un dessin : l'assistant modifie le dossier affiché ou fermé par le même chemin.
- Arborescence : `src/stores/code.ts` garde les chemins, les onglets et les dossiers repliés de chaque dossier de code. La barre latérale et l'explorateur affichent le même `CodeTree`. Un dossier fermé ne charge que ses chemins (`code_paths`). Toute action (`ops.ts`) passe par `editCode`, que la page soit ouverte ou non ; les fichiers renommés sont transmis à `CodeView` (`hintOf`) pour que l'onglet, le curseur et Ctrl Z suivent.
- `code_open` copie le dossier dans le répertoire temporaire du système (`carnet-apercu/<page>`) et l'ouvre dans le navigateur, sans l'isolation de l'aperçu. Refusé pour une page verrouillée. Ces copies en clair sont effacées au démarrage, à la fermeture, au verrouillage d'une page et à la suppression définitive.
- Aperçu : `carnet://localhost/code/<page>/<chemin>`, lu dans le coffre après chaque enregistrement. **Ce code n'est pas de confiance.** L'iframe et l'en-tête CSP imposent `sandbox` sans `allow-same-origin` : l'origine opaque n'a pas accès à l'interface, et la CSP ne laisse charger que les fichiers du même dossier. Commandes Tauri : par `fetch`, Tauri refuse une origine `null` ; par `window.ipc`, WebView2 ne remet pas les messages d'un sous-cadre (vérifié dans l'application), et ailleurs les scripts de Tauri, donc sa clé d'appel, ne sont donnés qu'au cadre principal. À revérifier à chaque mise à jour de Tauri ou de wry. Une page peut encore naviguer vers un site (lien, `location`) : seul son propre contenu peut sortir. Ne jamais ajouter `allow-same-origin` : `carnet://` compte comme une origine locale pour Tauri.
- `PRELUDE` (`code.rs`) est ajouté sur la première ligne de chaque page HTML : erreurs et console envoyées par `postMessage` (débit limité des deux côtés), code de la console exécuté dans la page, `localStorage` remplacé par une mémoire.
- IA : fichiers écrits avec des numéros de ligne, balises `lines`, `insert`, `file`, `rename-file`, `delete-file` (`codeEdits.ts`). Un fichier modifié par l'utilisateur pendant la réponse n'est pas touché.
- Vue `chart` : `chart` (`bar` ou `pie`), `groupBy` et `measure` dans la configuration ; calcul dans `src/components/database/chart.ts`, tracé en SVG et HTML sans bibliothèque. `splittable` (`logic.ts`) dit quelles propriétés peuvent grouper un tableau, une liste ou un diagramme.
- Couvertures fournies : SVG écrits dans `src/components/covers/covers.ts`, importés comme un fichier du coffre au moment du choix.
- Notes de tâche verrouillées (`task_notes.rs`, migration 14) : `tasks.notes_secret` contient les notes chiffrées et `tasks.notes` est vidé. Une seule clé aléatoire pour le coffre, chiffrée par le mot de passe (Argon2id) dans `settings.noteLock`, puis gardée dans le même trousseau que les pages sous l'identifiant `task-notes` : « Tout reverrouiller » et le délai d'inactivité s'y appliquent. `task_update` et l'import `.ics` ne touchent jamais aux notes d'une tâche verrouillée. `task_delete` renvoie les lignes supprimées, chiffré compris, pour que `task_restore` les remette avec les mêmes identifiants (le chiffré est lié à l'identifiant de la tâche).

### Version 1.6 (migration 15)

- **Onglets, deux pages** : `src/stores/tabs.ts` et `app.ts` (`tabs`, `side`, `pane`). Une page n'est jamais montée deux fois : les brouillons et `Ctrl Z` ont un seul éditeur. Un fichier importé vise une page explicite (`src/api/importer.ts`), pour être chiffré si elle est verrouillée.
- **Mot de passe commun** (`shared_lock.rs`) : `pages.is_locked = 2`. La clé de `task_notes` protège celle de chaque page ; elle seule vit en mémoire, donc la refermer referme tout. Un dossier ou une base sont marqués, et `settle` chiffre ce qu'ils contiennent, y compris ce qui y arrive ensuite (appelé à la création, au déplacement, à l'ouverture de la clé et à chaque lecture de la liste). Les colonnes d'une fiche vont dans `locked_values`, chiffrées avec la clé de la fiche : `db_values` n'en garde rien, donc le calendrier, la recherche et l'IA ne peuvent pas les lire. Le retrait déchiffre les pages d'abord et les marques à la fin : interrompu, le verrou reste entier.
- **Bases** : types `reverse`, `rollup`, `file`, `created`, `modified` et vue `timeline`. `databases::get` joint les bases liées (`linked`) dont ces colonnes ont besoin ; le calcul est fait dans `logic.ts` et `links.ts`. Les fichiers d'une colonne comptent dans `file_refs` comme ceux de la page. Historique : `versions::snapshot_database`, compressé, 20 états au plus.
- **Recherche** : `file_text` garde le texte des documents joints (`doc_text.rs`) ; `pages_fts` gagne la colonne `files`. `search::build_query` comprend les guillemets et `-mot`.
- **IA** : conversations dans `ai_chats`, jamais pour une page verrouillée. L'agenda n'est joint à la demande que si `aiAgenda` est activé, sans les notes des tâches.
- **Office** : `src/components/office` fabrique les parties XML, `zip_write` les assemble. `xlsx.rs` lit les valeurs calculées d'un classeur, sans formule. Aucune bibliothèque ajoutée.
- **Dossier relié** (`code_link.rs`) : l'emplacement est dans la configuration de l'ordinateur (`linkedFolders`), jamais dans le coffre, qui ne garde que `{ files: [], link: "nom" }` : un coffre reçu d'ailleurs ne donne accès à aucun dossier. `page_get_content` et `page_save_content` lisent et écrivent le disque, le reste de l'interface n'y voit pas de différence. Seuls les fichiers changés depuis la dernière lecture sont écrits ; un conflit va dans une copie « (Carnet) », une suppression dans la corbeille du système. Les liens symboliques ne sont pas suivis.
- **Capture** : seconde fenêtre (`capture.html`) avec ses propres droits (`capabilities/capture.json`) ; elle n'écrit rien elle-même et transmet à la fenêtre principale. Démarrage avec l'ordinateur : argument `--arriere-plan`, fenêtre créée invisible.
