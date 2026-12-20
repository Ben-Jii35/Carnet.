# Changelog

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Versions selon [SemVer](https://semver.org/lang/fr/).

## [Non publié]

## [1.0.0] — V1 — 2026-12-20

### Ajouté

- **Choix du coffre au premier lancement** : écran sobre « Créer un coffre » (nom + emplacement, Documents proposé d'office) ou « Ouvrir un coffre existant », avec les coffres récents (introuvables grisés, retrait de la liste). Changer de coffre : menu du coffre dans la barre latérale (« Gérer les coffres… ») ou Paramètres → Coffre. Option « Au démarrage, demander quel coffre ouvrir ».
- **Version anglaise** : toute l'interface existe en anglais. Carnet suit la langue du système (français si le système est en français, anglais sinon) ; Paramètres → Général → Langue pour choisir. Dates, jours et mois, notes du jour (« Sunday 20 December 2026 »), modèles et correcteur d'orthographe suivent. Les notes du jour déjà créées sont reconnues dans les deux langues.
- Saisie rapide en anglais : « Call Lea tomorrow 2pm », « every monday », « in 3 days », « next week », et `@tomorrow`, `@next mon`, `@25 dec` dans une page. Le français reste compris dans les deux langues.

### Amélioré

- **Gros coffres** : enregistrer une page ne dépend plus du nombre de pages (index de recherche retrouvé directement, environ 20 fois plus rapide sur 5 000 pages) ; un import de 5 000 pages passe d'une minute à quelques secondes. Migration automatique à l'ouverture.
- **Graphe** : la disposition des grands graphes utilise un calcul approché (Barnes-Hut) et reste fluide avec des milliers de pages.
- **Accessibilité** (WCAG 2.1 AA) : contrastes du texte secondaire et de la couleur d'accent renforcés (thème clair), anneau de focus visible au clavier partout, fenêtres qui gardent le focus (Tab) et le rendent à la fermeture, arborescence et éditeur correctement annoncés par les lecteurs d'écran.

### Technique

- Traduction façon gettext : `t("Texte français", …)` avec le français comme clé et un dictionnaire anglais (`src/i18n/en.ts`, ~1 150 textes) ; un test vérifie que chaque traduction garde ses `{0}`. Les messages d'erreur venant du cœur Rust restent en français pour l'instant.
- **Tests de bout en bout** (Playwright) : l'interface tourne avec un faux cœur en mémoire ; scénarios d'écriture, palette, import, web clipper, clavier, audit d'accessibilité automatique (axe) sur 9 écrans et mesures sur un coffre de 5 000 pages. Lancés par la CI (`npm run e2e`).

### Ajouté

- **Web clipper** : enregistre une page web dans Carnet. Colle son adresse dans `Ctrl K` (ou Nouvelle page → Page web) : l'article est gardé sans menus ni publicités, ses images sont rangées dans le coffre, la source et la date sont notées en tête, dans le dossier « Pages web ».
- **Extension de navigateur** (Firefox, Chrome, Edge, Brave, dossier `clipper/`) : un bouton ou un clic droit envoie l'article ou la sélection à Carnet, tel que tu le vois (pages d'abonnés comprises). Liaison par jeton dans Paramètres → Web clipper ; réception coupée par défaut, uniquement sur l'ordinateur (`127.0.0.1`).
- **PDF dans la page** : un PDF joint (menu `/` → Fichier, ou glissé dans la page) s'affiche et se lit sans quitter Carnet : zoom, plein écran, pages chargées à la demande. Un fichier PDF déjà joint s'ouvre ainsi avec « Afficher ».
- **Annoter un PDF** : sélectionne du texte pour le surligner (4 couleurs) et y attacher une note. Le panneau « Annotations » liste tout, mène à la bonne page et copie citations et notes dans la page. Les annotations restent dans le coffre, le fichier n'est pas modifié.
- **Texte des PDF dans la recherche** : `Ctrl K` trouve un mot dans un PDF joint et dans tes notes d'annotation.
- **Reconnaissance de texte (OCR), hors ligne** : sur une image, « Extraire le texte » ajoute le texte reconnu dessous ; un PDF scanné propose « Reconnaître le texte » pour le rendre cherchable. Français et anglais, rien n'est envoyé sur internet.
- **Import Notion** : l'archive `.zip` exportée en « Markdown & CSV » s'importe directement (y compris les exports découpés en plusieurs parties). Les sous-pages restent sous leur page, les images sont copiées, les liens entre pages deviennent de vrais liens et chaque base Notion devient une base Carnet, ses pages remplissant les lignes.
- **Fenêtre « Importer »** (Nouvelle page, `Ctrl K`, Paramètres) : Notion, Obsidian, dossier Markdown, fichiers Markdown ou CSV.
- Import Obsidian : les images intégrées `![[photo.png]]` sont reprises, et les liens Markdown `[texte](Autre note.md)` sont reliés comme les `[[liens]]`.
- Ctrl K « Dupliquer la page ».
- Mentions non liées : bouton « Tout lier » quand plusieurs pages citent la page.
- **Import CSV** (Excel, Notion, LibreOffice…) : le fichier devient une base de données, avec le type des colonnes deviné (nombre, date, case à cocher, lien). Menu « Nouvelle page » ou Ctrl K.
- Bases de données : **export CSV** d'une vue (clic droit sur l'onglet de la vue), lignes filtrées et triées, prêt pour Excel ou LibreOffice ; champ de **recherche rapide** dans la barre d'outils (nom et valeurs, sans souci d'accents, Ctrl F).
- Tâches au clavier : ↑ ↓ pour parcourir, Espace pour cocher, Suppr pour supprimer (avec « Annuler »), Échap pour fermer le détail, N pour une nouvelle tâche.
- Calendrier au clavier : ← → pour changer de période, A pour aujourd'hui, M / S pour le mois ou la semaine, N pour un nouvel événement.
- Ctrl K « Nouvelle page depuis le presse-papiers » : le Markdown copié (ChatGPT, GitHub…) devient une page mise en forme, `[[liens]]` reliés.
- Saisie rapide des tâches : **répétitions en toutes lettres** (« chaque jour », « tous les lundis », « toutes les semaines », « chaque mois »…).
- Clic droit sur un lien de page : ouvrir, copier le lien `[[…]]`, ou retirer le lien en gardant le texte.
- Ctrl K : créer une **sous-page** de la page ouverte en tapant son titre.
- Clic droit sur une tâche : « Dupliquer » et « Ouvrir la page liée ».
- **Déplacer la sélection dans une sous-page** (bouton de la barre de mise en forme) : le texte part dans une nouvelle page, remplacé par un lien.
- Palette : « Aller au titre : … » pour sauter à un titre de la page ouverte.
- Palette : « Copier la sélection en Markdown ».
- Palette : **trier la liste** sous le curseur (A à Z, ou cases cochées en bas).
- Sommaire : nombre de mots de la sélection, et **objectif de mots** par page (clic sur le compteur) avec barre de progression ; compteur discret en mode focus (avec les mots écrits pendant la séance).
- **Défilement machine à écrire** en mode focus (Paramètres → Écriture) : la ligne en cours reste au milieu de l’écran.
- **Liens vers un titre** : `[[Page#Titre]]` mène directement à ce titre (clic droit sur un titre du sommaire pour copier le lien ; aussi reconnu à l’import Obsidian).
- **Coller une liste dans Tâches** : chaque ligne devient une tâche (puces et cases Markdown retirées, dates et priorités comprises).
- Au démarrage : nouvelle option « Ouvrir la note du jour » (Paramètres → Général).
- **Rappel de la note du jour** (Paramètres → Rappels) : une notification à l’heure choisie si la note du jour n’est pas encore créée.
- Réglage « Souligner les fautes d’orthographe » (Paramètres → Général → Écriture).
- **Sections repliables** : la petite flèche au bout d’un titre replie tout ce qui suit jusqu’au titre suivant de même niveau (le document n’est pas modifié, l’impression montre tout). « Replier / Déplier toutes les sections » dans `Ctrl K`.
- Saisie rapide des tâches : comprend aussi « dans 3 jours », « dans 2 semaines », « la semaine prochaine » et les dates « 24/12 ».
- **Ce coffre en chiffres** (Paramètres → À propos) : pages, dossiers, bases, tâches terminées, favoris.
- **Double-clic sur une image** : affichage en grand (clic ou Échap pour fermer).
- **Clic droit sur une tâche** (vue Tâches, accueil et note du jour) : reporter à aujourd’hui, demain ou lundi prochain (l’heure est gardée), retirer l’échéance, priorité haute, supprimer.
- **Export HTML** (menu de la page) : un seul fichier, images incluses, lisible dans n’importe quel navigateur (thème clair ou sombre).
- **Capture rapide depuis n’importe où** : raccourci global `Ctrl Alt N` (`Cmd Option N` sur Mac), à activer dans Paramètres → Général. Il fait apparaître Carnet avec la palette ouverte pour noter une idée, une tâche ou une page.
- **Revue de la semaine** (`Ctrl K` ou « Nouvelle page ») : une page qui réunit les notes du jour, les pages travaillées, les tâches faites et en retard des 7 derniers jours, avec un bilan à remplir.
- **Reprise des cases de la veille** : la note du jour propose de reprendre les cases non cochées de la note précédente (sans doublons).
- « Copier le lien vers la page » (menu de la page) : `[[Titre]]` collé dans une autre page devient un lien.
- **Tri A → Z** : clic droit sur une page (ses sous-pages) ou sur le titre « Pages » (racine), dossiers en tête.
- `Ctrl Maj V` colle le texte tel quel, sans convertir le Markdown.
- **Module « Récents »** pour la barre latérale (à activer dans Paramètres → Barre latérale) : les 5 dernières pages modifiées.
- `Ctrl /` affiche la liste des raccourcis clavier.
- `Ctrl K` : « Ouvrir une page au hasard » pour redécouvrir ses notes, et bascule lecture seule de la page courante.
- **Lecture seule** : `Ctrl Maj L` ou menu de la page → « Lecture seule » pour protéger une note terminée ; un badge permet de rouvrir l’édition.
- Bouton « Annuler » sur la notification après la mise à la corbeille d’une page ou la suppression d’une tâche (sous-tâches comprises).
- **Catégories dans `Ctrl K`** : tape `#` puis un nom pour ouvrir une catégorie.
- **Notes du jour dans le calendrier** : une icône dans la case du mois ouvre la note de ce jour.
- **Vidage automatique de la corbeille** (désactivé par défaut) : après 7, 30 ou 90 jours, réglé par coffre dans Paramètres → Coffre et sauvegardes.
- **Tâches liées en bas de page** : les tâches rattachées à une page s'y affichent, cochables.
- **Barre latérale au clavier** : `↑ ↓` pour parcourir les pages, `→ ←` pour déplier ou replier, `Entrée` pour ouvrir, `F2` pour renommer.
- **Rechercher dans la page sans accents** : `cafe` trouve « café » (sauf avec « Respecter la casse »).
- **Recherche jusqu'au mot** : ouvrir un résultat « Contenu » de `Ctrl K` ouvre la page avec le terme surligné et amené à l'écran.
- **Import Obsidian amélioré** : l'en-tête YAML est retiré et les `[[liens]]` (avec alias ou section) deviennent de vrais liens entre pages, rétroliens et graphe compris.
- **Graphe en couleurs** : chaque page prend la couleur de sa catégorie.
- **Ouvrir les liens web** : `Ctrl` + clic (ou `Cmd` + clic) sur un lien, ou bouton dans la barre de mise en forme.
- **Variables dans les modèles personnels** : `{{date}}`, `{{jour}}`, `{{heure}}`, `{{semaine}}`, `{{iso}}`… remplacées à la création (et dans la note du jour).
- **Encadrés Obsidian / GitHub à l'import** : `> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`… deviennent des encadrés Carnet (import, collage Markdown).
- **Filet de sécurité** : si une vue plante, un message remplace l'écran blanc (Réessayer, Retour à l'accueil) et la barre latérale reste utilisable.
- **Tout reporter à aujourd'hui** : les tâches en retard passent à aujourd'hui en un clic (l'heure est gardée).
- **Quoi de neuf** : une fenêtre résume les nouveautés à la première ouverture après une mise à jour (et via `Ctrl K` → « Quoi de neuf »).
- **Aperçu au survol** d'un lien vers une page : titre, premières lignes et date de modification.
- **Emojis au clavier** : `:cafe`, `:fusee`, `:coeur`… propose les emojis correspondants dans l'éditeur.
- **Créer depuis la palette** (`Ctrl K`) : le texte tapé devient une page, une tâche (« demain 14h » compris) ou une ligne de la note du jour.
- **Module « Note du jour »** dans la barre latérale (masquable comme les autres).
- **Copier en Markdown** : menu ⋯ de la page, pour coller ailleurs (messagerie, GitHub, autre éditeur).
- **Typographie française à la frappe** : « guillemets », tiret long (`--`), points de suspension, espaces insécables avant `? ! ; :`. Retour arrière annule ; désactivable dans Paramètres → Général.
- **Rappels** : notification du système quand une tâche arrive à son heure et quelques minutes avant un événement (Paramètres → Rappels, avec notification d'essai).
- **Tâche depuis une sélection** : bouton de la barre de mise en forme ; « demain 14h » et « ! » dans le texte règlent l'échéance et la priorité, la tâche est liée à la page.
- **Agenda dans la note du jour** : en haut de chaque note du jour, les événements et les tâches de ce jour-là (cochables).
- **Série d'écriture** : « 3 jours d'affilée » à côté de la note du jour sur l'accueil.
- **Souvenirs** : le bloc « Note du jour » de l'accueil propose la note d'il y a une semaine, un mois ou un an quand elle existe.
- **Glisser une page dans le texte** : depuis la barre latérale ou un dossier, une page déposée dans l'éditeur y devient un lien.
- **Déplacer un bloc au clavier** : `Alt ↑` / `Alt ↓` monte ou descend le paragraphe, le titre ou l'élément de liste ; `Ctrl Maj D` le duplique, `Ctrl Entrée` coche la case.
- **Dates dans le texte** : `@demain`, `@lundi`, `@25 déc`, `@14/07`, `@dans 3 jours`… insère un lien vers la note de ce jour (créée au besoin).
- **Graphe** : les titres ne se chevauchent plus (les pages les plus reliées gardent le leur), titres longs tronqués, nom complet au survol.
- **Page d'accueil** : salutation et date, création rapide (page, base, dessin, carte mentale, dossier), bloc « Aujourd'hui » (événements du jour et tâches en retard ou du jour, cochables), pages récemment modifiées et favoris. Chaque bloc peut être masqué.
- **Barre latérale personnalisable** : afficher ou masquer chaque module (Rechercher, Nouvelle page, Accueil, Tâches, Calendrier, Favoris, Catégories, Pages, Corbeille) et changer leur ordre. Clic droit sur un module pour le masquer ou le déplacer. Options pour la pastille des tâches et les compteurs des catégories.
- **Au démarrage** : afficher l'accueil ou reprendre la dernière page ouverte.
- Raccourci `Ctrl ,` pour ouvrir les paramètres.
- **Accueil = poste de pilotage** : capture rapide en trois modes (tâche ou événement en langage naturel, note ajoutée à la note du jour sans quitter l'accueil), compteurs cliquables, « Reprendre », création rapide et note du jour, agenda de la semaine (en retard, jours suivants, tâches sans date) avec report et suppression au survol, événements modifiables en un clic, mini-calendrier (clic = voir ce jour, double-clic = nouvel événement), pages récentes, favoris, bloc-notes transformable en page.
- **Palette de commandes** (`Ctrl K`) : pages récentes, recherche par titre et dans le contenu, et actions (créer, note du jour, naviguer, thème, barre latérale, sections des paramètres). Préfixe `>` pour les actions seules.
- **Sommaire de page** (`Ctrl Maj O`) : titres cliquables avec le titre courant suivi pendant le défilement, nombre de mots et de caractères, temps de lecture, progression des cases à cocher.
- **Rechercher / remplacer dans la page** (`Ctrl F`, `Ctrl H`) : surlignage de toutes les occurrences, navigation, respect de la casse, remplacer un ou tout.
- **Historique des versions** (menu de la page) : une version par séance d'écriture (50 au plus), aperçu, restauration réversible. Jamais pour une page verrouillée : son historique en clair est effacé au verrouillage. Migration de schéma 7 (`page_versions`).
- **Exporter tout le coffre en Markdown** (Paramètres → Coffre et sauvegardes, ou palette) : arborescence conservée, images dans `assets/`, cartes mentales en listes ; les pages verrouillées ne sont jamais exportées.
- **Importer un dossier Markdown** (Obsidian, export Notion, Logseq…) : sous-dossiers recréés, images importées, identifiants Notion retirés des noms, dossiers cachés (`.obsidian`…) ignorés.
- **Dupliquer** une page, un dessin ou une carte mentale (menu de la page).
- **Sous-tâches** (un niveau) avec progression, et **tâches répétées** (chaque jour, semaine, mois, année, jours ouvrés) : cocher fait avancer l'échéance et décoche les sous-tâches. Migration de schéma 8.
- **Vue graphe** (barre latérale, palette, ou « Voir dans le graphe » depuis une page) : les pages et leurs liens disposés par forces, survol = voisins mis en avant, clic = ouvrir, glisser, zoom, filtre par titre, hiérarchie et pages isolées en option.
- **Barre de mise en forme** sur la sélection : type de bloc, gras, italique, souligné, barré, code, lien, couleur du texte et surlignage (6 couleurs lisibles en clair comme en sombre, `Ctrl Maj H` pour surligner).
- **Mentions non liées** sous les rétroliens : les pages qui citent le titre sans lien, avec extrait et bouton « Lier » qui transforme la première mention en lien (code et liens existants ignorés).
- Commandes `/` : **Sous-page** (crée une page rangée dans la page courante et insère le lien), **Table des matières** (toujours à jour, titres cliquables), **Date du jour**, **Heure**.
- **Note du jour** : flèches veille / lendemain et « Aujourd'hui » en haut de chaque note du jour, et choix de son modèle (Paramètres → Accueil) parmi tes modèles.
- **Déplacer vers…** (clic droit dans la barre latérale, menu de la page ou palette) : recherche d'un dossier ou d'une page cible au clavier, ou retour à la racine.
- **Accueil** : bloc « Note du jour » qui montre les dernières lignes de la note d'aujourd'hui (titres, cases cochées ou non) et se met à jour après chaque capture.
- **Tâches → « Dans tes pages »** : toutes les cases à cocher non cochées écrites dans tes pages, groupées par page, cochables sans ouvrir la page (protégé si la page a changé entre-temps).
- Raccourcis `Ctrl Maj J` (note du jour) et `Ctrl Maj G` (graphe).
- **Images redimensionnables** : poignées sur les côtés et dans les coins au survol, proportions conservées.
- **Blocs de code** : choix du langage de coloration et bouton « Copier » au survol.
- **Précédent / suivant** : `Ctrl [` et `Ctrl ]` (ou `Alt ←` / `Alt →`, ou les boutons de la souris) pour revenir aux pages et vues déjà ouvertes.
- **Quatre nouveaux modèles** : revue de la semaine, fiche de lecture, recette, voyage (avec tableau de budget), dans une fenêtre de choix (« Nouvelle page → Depuis un modèle… », bouton « Modèle » de l'accueil) et dans la palette.
- **Icônes de page** : plus de 120 emojis par groupe, recherche en français (« livre », « voyage »…) et n'importe quel emoji collé.
- **Coller du Markdown** (depuis un éditeur de texte, GitHub, une IA…) le met en forme automatiquement : titres, listes, cases, code, liens.
- **Mode focus** (`Ctrl Maj F`, Échap pour quitter) : barre latérale masquée, barre du haut qui n'apparaît qu'au survol.
- **Apparence** : couleur d'accent (7 teintes), taille du texte, largeur et police des pages.

### Corrigé
- Paramètres : espacements resserrés (aide collée à sa case à cocher), choix de police sur une seule ligne.
- La fenêtre « Quoi de neuf » défile au lieu de déborder de l’écran.
- L'assistant IA et le sommaire utilisent toujours l'instance d'éditeur réellement affichée.

### Modifié
- Les animations s’effacent quand le système demande de réduire les mouvements.
- Démarrage plus léger : paramètres, corbeille, calendrier et graphe sont chargés à la première ouverture.
- **Réglages → Paramètres** : vrai menu rangé par catégories (Général, Barre latérale, Accueil, Raccourcis clavier, Coffre et sauvegardes, Catégories et propriétés, Pages verrouillées, Assistant IA, À propos), avec recherche d'un réglage. Mêmes icônes que dans le reste de l'application.

## [0.8.0] — V8 — 2026-12-19

### Ajouté
- **Catégories** : étiquettes de couleur à poser sur les pages, les tâches et les événements (création à la volée depuis le sélecteur). Section « Catégories » dans la barre latérale ; chaque catégorie ouvre la liste de ses pages, tâches et événements. Filtre par catégorie dans les tâches.
- **Propriétés des pages** : champs libres (texte, nombre, date, case à cocher, lien, choix) sur n'importe quelle page, affichés sous le titre. Ils sont communs au coffre : une propriété créée sur une page est proposée sur les autres.
- **Réglages → Catégories / Propriétés des pages** : renommer, changer la couleur ou le type, gérer les choix, supprimer, voir où chaque élément est utilisé.
- Les catégories des événements et des tâches sont lues et écrites dans les fichiers .ics (`CATEGORIES`).
- Migration de schéma 6 (`categories`, `item_categories`, `page_properties`, `page_property_values`).

### Limites connues
- Comme le titre, les catégories et propriétés d'une page verrouillée restent en clair ; elles ne sont plus modifiables tant que la page est verrouillée.

## [0.7.0] — V7 — 2026-12-19

### Ajouté
- **Dossiers** : un nouveau type de page qui sert à ranger. Il affiche son contenu (pages, sous-dossiers), accepte le glisser-déposer et propose de créer page, dossier, base, dessin ou carte mentale à l'intérieur.
- **Tâches** (en haut de la barre latérale) : saisie rapide en langage naturel (« Appeler Léa demain 14h !! » donne l'échéance et la priorité), groupes En retard / Aujourd'hui / Demain / 7 prochains jours / Plus tard / Sans date, priorité, notes, page liée, compteur des tâches du jour.
- **Calendrier** : vues mois et semaine, événements sur la journée ou avec horaires, répétitions (jour, semaine, mois, année, jours ouvrés, et règles RRULE importées), suppression d'une seule occurrence, glisser-déposer des événements et des tâches, note liée à un événement, plusieurs calendriers avec couleurs et masquage.
- **iCalendar (.ics)** : import d'un fichier (événements et tâches VTODO), abonnement par adresse `https://` ou `webcal://` (lecture seule, actualisé à l'ouverture et à la demande), export d'un calendrier ou de tout (événements et tâches). Fuseaux horaires convertis vers l'heure locale.
- Migration de schéma 5 (`tasks`, `calendars`, `events`).

## [0.6.0] — V6 — 2026-12-19

### Ajouté
- Assistant IA (`Ctrl J` ou bouton ✦ d'une page) : résumer, reformuler (ton au choix), traduire, continuer, poser une question sur la page ou sur tout le coffre, générer une carte mentale. Le résultat s'insère dans la page, remplace la sélection, devient une carte mentale ou se copie.
- Fournisseurs : Anthropic (SDK officiel, modèle par défaut `claude-opus-5-5`), OpenAI, Mistral, et en local Ollama, LM Studio ou tout serveur compatible OpenAI. Réponses en continu, bouton « Arrêter ».
- Clés API stockées dans le trousseau du système (Secret Service, Trousseau macOS, Gestionnaire d'identification Windows), jamais dans un fichier.
- Les pages verrouillées ne sont **jamais** envoyées à l'IA : le refus est appliqué côté Rust, y compris pour les questions sur tout le coffre. Les pages à la corbeille et les modèles sont exclus aussi.
- Aucun changement de schéma du coffre ; la liste des fournisseurs est dans la configuration de l'application.

## [0.5.0] — V5 — 2026-12-19

### Ajouté
- Pages verrouillées par mot de passe, réellement chiffrées sur le disque : dérivation **Argon2id** (64 Mio, 3 passes, sel aléatoire), chiffrement authentifié **XChaCha20-Poly1305**. Le mot de passe protège une clé de page aléatoire ; changer de mot de passe ne re-chiffre que cette clé.
- Images et pièces jointes d'une page verrouillée chiffrées elles aussi (`files/attachments/<id>.bin`, type et nom de fichier compris), déchiffrées en mémoire à l'affichage et jamais mises en cache.
- Avertissement explicite à la pose du verrou (mot de passe oublié = contenu perdu), case à cocher obligatoire, indice facultatif.
- Reverrouillage automatique après un délai d'inactivité réglable (10 min par défaut), « Reverrouiller maintenant », « Tout reverrouiller », changement de mot de passe, retrait du verrou.
- Aucune trace en clair : pas d'index de recherche, de liens ni de références pour une page verrouillée ; `secure_delete`, fusion de l'index plein texte et remise à zéro du journal WAL au verrouillage ; les originaux en clair des images sont effacés.
- Migration de schéma 4 (`page_keys`, `locked_files`).

### Limites connues
- Le titre et l'icône d'une page verrouillée restent visibles. Les propriétés d'une ligne de base de données restent en clair.
- Les sauvegardes faites avant le verrouillage contiennent la version en clair.

## [0.4.0] — V4 — 2026-12-19

### Ajouté
- Pages « Dessin » : tableau blanc Excalidraw intégré (formes, flèches, texte, main levée, images), en français, suivant le thème clair ou sombre. Les polices sont embarquées : rien n'est chargé depuis Internet.
- Les images d'un dessin sont des fichiers du coffre (dédupliqués, comptés dans les références, nettoyés comme les autres) et non des données recopiées dans la page.
- Pages « Carte mentale » : mise en page automatique équilibrée, ajout rapide au clavier (`Tab` enfant, `Entrée` sœur, `F2` renommer, flèches pour naviguer, `Espace` replier, `Suppr`), couleurs par branche, glisser-déposer pour rattacher ou réordonner, annuler/rétablir, zoom et déplacement, collage d'un plan à puces.
- Conversion liste à puces ↔ carte mentale (titres et listes d'une page deviennent les branches ; une carte devient une page liste).
- Export PNG et SVG des dessins et des cartes ; export d'une carte en liste Markdown.
- Le texte des dessins et des cartes est indexé par la recherche ; une carte peut contenir des liens vers des pages (rétroliens).
- Aucun changement de schéma : les nouveaux types utilisent les colonnes `pages.kind` et `page_content.format` prévues dès la V1. Le contenu enregistré est validé selon le type de page.

## [0.3.0] — V3 — 2026-12-19

### Ajouté
- Bases de données : une base est une page dont les lignes sont des pages. Propriétés texte, nombre (nombre, %, €), date, sélection, multi-sélection, case à cocher, URL, relation et formule.
- Vues tableau, kanban (glisser-déposer entre colonnes), liste, galerie (couvertures) et calendrier (glisser-déposer entre jours), avec filtres, tris, groupes et propriétés masquées, mémorisés par vue.
- Langage de formules (`prop`, `if`, `concat`, `round`, `dateBetween`, `dateAdd`…).
- Propriétés d'une ligne affichées et modifiables en tête de sa page.
- Packaging : métadonnées AppStream installées par les paquets `.deb`, `.rpm` et AppImage, fichier `.desktop`, `PKGBUILD` AUR (`carnet-bin`) et script de mise à jour. Validation AppStream dans la CI.
- Migration de schéma 3 (tables `db_properties`, `db_values`, `db_views`).

## [0.2.0] — V2 — 2026-12-19

### Ajouté
- Éditeur : encadrés (note, conseil, attention, danger), blocs dépliables, tableaux (lignes, colonnes, en-tête, redimensionnement), équations LaTeX (KaTeX) en bloc et en ligne, pièces jointes, intégrations (YouTube, Vimeo, pages web en cadre isolé), poignée de glisser-déposer des blocs.
- Liens entre pages avec `@` ou `[[`, création de page à la volée, titres suivis en direct, section des rétroliens.
- Image de couverture (comptée dans les références de fichiers).
- Modèles : 3 modèles fournis (journal, réunion, projet) et toute page peut devenir un modèle.
- Import Markdown (images locales copiées dans le coffre) et export Markdown (images dans `assets/`).
- Export PDF via l'impression (feuille de style dédiée).
- Migration de schéma 2 (`is_template`), testée sur un coffre V1.

## [0.1.1] — 2026-12-19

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
