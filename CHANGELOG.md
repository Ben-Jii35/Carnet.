# Changelog

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Versions selon [SemVer](https://semver.org/lang/fr/).

## [Non publié]

## [1.6.0] — 2026-12-30

### À savoir avant de mettre à jour

- Une fois ouvert dans cette version, un coffre ne s'ouvre plus dans une version plus ancienne de Carnet. Fais une sauvegarde avant.
- Une nouvelle ligne de base se nomme sur place, dans le tableau : elle n'ouvre plus de fenêtre.
- Le raccourci global ouvre maintenant une petite fenêtre de saisie. Si tu l'utilisais déjà, il continue d'ouvrir Carnet en entier (Paramètres → Général pour changer).

### Ajouté

- **Onglets et deux pages côte à côte** : clic droit sur une page → « Ouvrir dans un nouvel onglet » (`Ctrl T`, `Ctrl W`, `Ctrl Tab`) ou « Ouvrir à côté ». Les onglets n'apparaissent qu'à partir de deux pages.
- **Un seul mot de passe** pour tout ce que tu verrouilles : pages, **bases** et **dossiers entiers**, y compris ce que tu y ajoutes ensuite. Une page peut garder le sien, et tes pages déjà verrouillées ne changent pas.
- **Bases de données** :
  - collage depuis Excel ou un autre tableur, déplacement et saisie au clavier ;
  - vue **Chronologie**, barres à déplacer et à étirer ;
  - relations affichées **des deux côtés**, et colonnes de **total** sur les fiches liées ;
  - colonnes Fichier ou image, Créée le, Modifiée le ;
  - **modèles de fiche** (clic droit sur une fiche → « Garder comme modèle de fiche ») ;
  - un tableau de page se transforme en base de données.
- **Dates des bases dans le calendrier**, l'accueil et les rappels : bouton « Dates de mes bases » à droite du calendrier, coupé au départ.
- **Excel et Word** : import d'un classeur `.xlsx` (une base par feuille), export d'une vue en Excel et d'une page en Word.
- **Dossier de code de l'ordinateur** : ouvre un vrai dossier et modifie ses fichiers sur place. Il reste hors du coffre et de ses sauvegardes. Un fichier changé des deux côtés n'est jamais écrasé, un fichier supprimé va dans la corbeille du système.
- **Mini-fenêtre de capture** : une tâche, un événement ou une idée depuis n'importe quelle application.
- **Carnet au démarrage de l'ordinateur** (Paramètres → Général), près de l'horloge, sans ouvrir de fenêtre.
- **Reporter un rappel** : 10 minutes, 1 heure ou demain matin.
- **Dessin ou carte mentale dans une page** : menu `/`.
- **Recherche précise** : `"expression exacte"`, `-mot` pour exclure, et le texte des fichiers Word, Excel et PowerPoint joints.
- **Historique plus clair** : « Voir ce qui a changé depuis » montre les différences. Les bases ont aussi leur historique.
- **Assistant IA** : il garde les conversations (réglable), et peut lire tes tâches et ton agenda si tu l'actives. Les notes de tâche ne partent jamais.

### Modifié

- Les agendas abonnés se mettent à jour toutes les heures, sans ouvrir le calendrier.

### Corrigé

- `Ctrl Z` ne marchait plus après la suppression d'un tableau aux cases vides.
- Les pièces jointes manquaient dans l'export Markdown du coffre.
- Extension de navigateur : elle restait « hors ligne » dans Firefox. Elle porte aussi le logo actuel de Carnet. Il faut la réinstaller pour en profiter.
- Une ligne ajoutée à la note du jour depuis l'accueil pouvait se perdre si la note était ouverte.
- Aperçu d'un dossier de code : les boutons ordinateur, tablette et téléphone sont alignés avec les autres.

## [1.5.1] — 2026-12-30

### À savoir avant de mettre à jour

- Une fois ouvert dans cette version, un coffre ne s'ouvre plus dans une version plus ancienne de Carnet.

### Ajouté

- **Dossier de code** (« + » → « Dossier de code (HTML) ») : un vrai dossier de l'arborescence, avec ses fichiers et sous-dossiers dépliés dans la barre latérale. Un clic sur un fichier l'ouvre dans l'éditeur, un clic sur le dossier ouvre son interface :
  - explorateur : créer, renommer sur place (`F2`), dupliquer, glisser d'un dossier à l'autre ou depuis l'ordinateur, supprimer avec « Annuler » ;
  - éditeur à onglets, coloré pour une centaine de langages, avec un `Ctrl Z` par fichier ;
  - `Ctrl P` ouvre un fichier par son nom, `Ctrl Maj F` cherche et remplace dans tous les fichiers, `Ctrl B` cache l'explorateur, `Ctrl /` commente ;
  - aperçu qui suit la frappe, en largeur d'ordinateur, de tablette ou de téléphone, ou dans ton navigateur ;
  - console : messages, erreurs qui mènent à leur ligne, et essai de JavaScript dans la page ;
  - tout le dossier s'enregistre sur le disque.
- **L'assistant IA écrit des pages HTML** : demande un minuteur, un tableau de bord ou un mini-site, il crée le dossier de code puis le modifie. « Annuler » rétablit tout. L'aperçu est isolé : il ne voit ni tes notes ni les ressources d'internet.
- **Vues Diagramme et Camembert** des bases de données : compte les lignes ou additionne une colonne, découpées par statut, texte, relation ou mois.
- **Couvertures fournies** : 15 images prêtes à l'emploi, en plus des tiennes.
- **Ligne entre le titre et le texte** d'une page (à masquer dans Paramètres → Général → Apparence).
- **Le « + » d'un dossier crée tout directement dedans** : base, dessin, carte mentale, dossier de code, modèle, import et page web.
- **Notes de tâche verrouillées** : « Verrouiller » au-dessus des notes les chiffre. Un seul mot de passe pour toutes tes tâches, défini dans Paramètres → Pages verrouillées. Elles se referment après le même délai que les pages.
- **Page liée d'une tâche** : se choisit dans l'arborescence du coffre, avec recherche, et affiche son dossier.
- **Colonnes d'une base** : glisse un en-tête pour déplacer la colonne ; son menu trie, déplace et masque.
- **Vues d'une base** : le « … » à côté des onglets duplique une vue, la déplace ou change sa forme en gardant filtres et tris.
- **Grouper par n'importe quelle propriété** (mois d'une date, texte, relation) dans un tableau ou une liste, replier un groupe, et y ajouter une ligne avec le « + ».

### Modifié

- Page Tâches : champ d'ajout en premier, filtres et réglage sur une seule ligne, exemples à cliquer quand la liste est vide. « Afficher toutes les tâches » s'appelle « Avec les cases de mes pages ».
- « Nouvelle page » est en bas des raccourcis de la barre latérale. Un ordre choisi par toi ne change pas.

### Corrigé

- Annuler la suppression d'une tâche la remet telle qu'elle était, avec sa date de création.
- La liste de la fenêtre « Importer » dépassait du cadre.
- « Grouper » n'avait aucun effet dans la vue Liste.
- Tâches : le filtre « Toutes » s'affichait seul quand aucune tâche n'avait de catégorie. Il indique maintenant le nombre de tâches, et n'apparaît que s'il sert.
- Revenir tout de suite sur une page quittée pouvait montrer une version sans les dernières frappes.
- Une version restaurée depuis l'historique s'affiche sans repasser par l'ancien contenu.
- Tâches : le panneau d'une tâche restait ouvert en passant de « À faire » à « Terminées ».
- Enregistrer une page web recréait un dossier « Pages web » à la racine quand il avait été rangé ailleurs.

## [1.5.0] — 2026-12-23

### À savoir avant de mettre à jour

- Une page qui affiche une base de données ne doit pas être rouverte dans une ancienne version de Carnet.
- **IA** : le contenu des bases de données est maintenant envoyé à l'assistant quand ta demande porte sur une base ou sur tout le carnet. Les fiches et les pages verrouillées ne sont jamais envoyées.

### Ajouté

- **L'assistant IA agit sur toutes les pages** : bases de données (lignes, colonnes, formules, vues), dessins (formes, textes, flèches) et cartes mentales. « Annuler » et `Ctrl Z` rétablissent tout.
- **Un seul champ pour l'assistant** : choisis « Cette page », « Tout le carnet » ou « Nouvelle page », puis écris ta demande. Il répond, modifie ou crée la page qui convient. Résumer, traduire ou reformuler se demandent en toutes lettres, les anciens boutons disparaissent.
- L'assistant peut modifier plusieurs pages du carnet d'un coup, même fermées, et donne un lien vers chacune.
- **Glisser n'importe quel fichier dans une page** : un document Word, un texte ou une archive devient une pièce jointe. Coller un fichier copié marche aussi.
- **`Ctrl K` trouve les tâches et les événements**, sans tenir compte des accents. Une série donne sa prochaine date.
- **Répétitions sur mesure** pour les tâches et les événements : tous les 3 jours, un mardi et un jeudi sur deux… avec un dernier jour facultatif.
- **Dupliquer une base de données**, avec ses colonnes, ses vues et ses fiches. « Dupliquer » est aussi dans le clic droit de la barre latérale.
- **Menu d'un bloc** : clique (ou clic droit) sur les points à gauche d'un bloc pour le transformer, le copier, le dupliquer, le déplacer ou le supprimer. Avec plusieurs blocs sélectionnés, l'action porte sur tous.
- **Une base de données dans une page** : tape « / » puis « Base de données ». La page garde la vue choisie, et les exports Markdown et HTML y mettent un tableau.
- **Un rappel pour chaque événement** : 10 minutes, une heure ou la veille, ou aucun. Les journées entières préviennent aussi, le matin. Les alarmes des fichiers `.ics` sont lues et écrites.
- Catégories d'un événement dès sa création.
- « Mettre à la corbeille » dans le menu « … » d'une page.
- **Colonnes du Kanban** : le « … » d'une colonne, ou un clic droit, change sa couleur et son nom, la déplace ou la supprime. Ses fiches sont gardées, et la suppression s'annule. Le « + » au bout du tableau ajoute une colonne.
- **Menu d'une fiche** (clic droit, ou « … » au survol) dans toutes les vues d'une base : ouvrir, renommer, dupliquer, mettre à la corbeille, et changer de colonne dans le Kanban.
- **Choix des propriétés de page** (Paramètres → Propriétés des pages) : un choix ajouté, renommé ou recoloré arrive aussi dans les colonnes du même nom des bases et Kanban. Un bouton y ajoute ceux qui manquent déjà. Rien n'est retiré des bases. Une nouvelle base reprend les choix de « Statut ».
- Couleur, nom et suppression d'une option (« … » ou clic droit) depuis la liste de choix, y compris dans une fiche ouverte.

### Modifié

- Le contenu des bases de données est maintenant transmis à l'IA quand la demande porte dessus ou sur tout le carnet. Les fiches et pages verrouillées ne le sont toujours jamais.

### Corrigé

- La poignée des blocs était presque invisible.
- Le titre qu'on venait de taper pouvait redevenir l'ancien dans la barre latérale.
- Cliquer à côté de la fenêtre d'un événement ne perd plus ce qui était saisi.
- Un événement ajouté juste avant son rappel ne prévenait pas toujours.
- Un fichier lâché à côté d'une page ne s'ouvre plus à la place de Carnet.
- Une base utilisée comme modèle donnait une page vide.
- Une page dupliquée ou créée depuis un modèle perdait ses catégories, ses propriétés et sa couverture. Une fiche dupliquée perdait ses colonnes.
- Ajouter une catégorie à un événement fermait sa fenêtre.
- `Échap` dans le choix des catégories fermait aussi la fenêtre de l'événement.
- Calendrier : la première heure affichée en vue Semaine et Jour n'est plus coupée.
- Kanban, liste et galerie : choisir une option sur une carte n'ouvre plus la fiche.
- Une nouvelle option prend une couleur pas encore utilisée.
- Mettre à la corbeille la page ouverte ramène à la page qui la contient, au lieu de l'accueil.

## [1.4.0] — 2026-12-22

_La 1.3.0 n'a pas été publiée : ses nouveautés sont incluses ici._

### À savoir avant de mettre à jour

- Quitte Carnet avant d'installer une mise à jour par-dessus une version restée en arrière-plan (icône près de l'horloge → Quitter).
- Une page avec des colonnes ne doit pas être rouverte dans une ancienne version de Carnet.
- Une sauvegarde protégée par un mot de passe ne s'ouvre pas dans une version plus ancienne de Carnet.

### Modifié

- Rien ne s'affiche plus par défaut sous le titre d'une page. « Ajouter une catégorie » et « Ajouter une propriété » apparaissent au survol du titre et dans le menu « … ». Ce qui est déjà rempli reste visible.
- Fiche d'une base de données : les catégories et propriétés ajoutées à la page se rangent avec celles de la base, sans second bloc.
- Verrouillage : le long texte explicatif est retiré de la fenêtre.
- Indice du mot de passe : il peut maintenant partager des mots avec le mot de passe. Seul un indice qui le contient en entier est refusé, y compris quand on change de mot de passe.
- Fenêtre étroite : la barre latérale se replie d'elle-même et revient quand il y a la place. Ouverte, elle passe par-dessus la page.
- Calendrier du mois en fenêtre étroite : les titres ont toute la place, sans l'heure.
- Un filtre dont la valeur n'est pas encore choisie ne cache plus les lignes.
- « Quoi de neuf dans Carnet » présente les nouveautés de cette version.

### Ajouté

- **Sauvegardes protégées par un mot de passe** (Paramètres → Coffre et sauvegardes), pour les copies gardées sur une clé USB ou dans le cloud. Les sauvegardes automatiques ne demandent rien ; restaurer sur un autre ordinateur demande le mot de passe. Un mot de passe oublié rend ces sauvegardes illisibles, pour tout le monde. Une version plus ancienne de Carnet ne sait pas les ouvrir.
- **Plusieurs pages à la fois** dans la barre latérale : `Ctrl` + clic pour en ajouter une, `Maj` + clic pour une plage, puis déplace-les ou mets-les à la corbeille ensemble. Glisser l'une d'elles les emmène toutes. Déplacer des pages s'annule d'un clic.
- **Filtres de recherche** dans `Ctrl K` : type de page, catégorie et date de modification. Sans texte, ils listent toutes les pages qui correspondent.
- **Vue « Jour »** du calendrier (touche `J`), aussi en cliquant sur un jour de la semaine.
- **Carnet reste actif quand tu fermes la fenêtre** : les rappels sonnent, les sauvegardes et l'IA continuent. Une icône près de l'horloge rouvre Carnet ou le quitte vraiment. Paramètres → Général → « En fermant la fenêtre » permet de revenir à une fermeture complète.
- **Nouvelles versions signalées** dans la barre latérale. Carnet lit la liste des versions sur GitHub au lancement puis une fois par jour, sans rien envoyer de tes notes ni rien installer. Ça se coupe dans Paramètres → À propos.
- **`Ctrl Z` dans les bases de données** (`Ctrl Maj Z` pour rétablir) : valeurs, noms, lignes, propriétés, filtres et vues, y compris une propriété supprimée avec ses valeurs. L'historique dure jusqu'à ce que tu quittes Carnet.
- **Sélection de plusieurs lignes** dans un tableau : cases à gauche des noms, `Maj` + clic pour une plage. Change une propriété sur toutes d'un coup, ou mets-les à la corbeille (`Suppr`).
- **Colonnes redimensionnables** : glisse le bord d'un en-tête. Un double-clic revient à la largeur automatique. Les largeurs sont gardées par vue.
- Alerte quand une sauvegarde automatique échoue, avec la raison et un bouton « Réessayer ». Elle reste jusqu'à la prochaine sauvegarde réussie. Un échec à la fermeture s'affiche au lancement suivant.
- `Ctrl K` cherche aussi dans les colonnes des bases de données : textes, nombres, dates, liens, choix et pages liées.
- **L'IA continue en arrière-plan** : changer de page, fermer le panneau, réduire ou fermer la fenêtre n'interrompt plus une demande. Un repère en bas de la fenêtre montre qu'elle tourne, permet de l'arrêter, puis ramène à la réponse d'un clic. Les modifications vont toujours dans la page d'où part la demande, sans toucher à ce que tu y as écrit entre-temps. Quitter Carnet ou changer de coffre arrête les demandes en cours.
- **Icônes au trait pour les pages**, en plus des emojis, avec la couleur de ton choix. Elles s'affichent partout où la page apparaît.
- Sélecteur d'icônes : environ 250 icônes au lieu de 48, rangées par groupe, avec une recherche. Il est commun aux pages, aux catégories et aux propriétés.
- Environ 1 500 emojis au lieu de 120, avec recherche en français et en anglais.
- Deux fois plus de couleurs pour les catégories, les propriétés et les calendriers, et une couleur libre.
- Menu « / » : un aperçu montre le bloc choisi, tel qu'il apparaîtra dans la page.
- **Blocs côte à côte** : « / » puis « 2 colonnes » ou « 3 colonnes », ou glisser un bloc au bord droit d'un autre (4 colonnes au plus). La largeur se règle en tirant l'espace entre deux colonnes. Les exports Markdown et HTML gardent les colonnes. Dans une fenêtre étroite, elles s'empilent. Une version plus ancienne de Carnet ne connaît pas ces blocs : n'y ouvre pas une page qui en contient.
- **Formules plus simples** dans les bases de données : écris `[Prix] * [Quantité]`, `si(…)`, `arrondi(…)`, `joursEntre(…)`. L'éditeur propose des exemples faits avec tes colonnes, les propriétés à cliquer, et montre le résultat pendant la saisie. L'ancienne écriture (`prop("Prix")`) marche toujours.
- **Totaux** au bas des colonnes d'un tableau (« Calculer ») : somme, moyenne, médiane, minimum, maximum, cases cochées, cellules remplies… avec un sous-total par groupe. Ils suivent les filtres et la recherche.
- Résultat d'une formule en euros ou en pourcentage, et filtres adaptés à ce résultat (nombre, date, case).
- « + » au bout des colonnes demande le type de la propriété et ouvre ses réglages.
- **Modifier une seule date d'un événement répété** : en ouvrant l'événement, choisis « Seulement cette date » ou « Toute la série ». Glisser une date dans le calendrier ne déplace qu'elle. Une date modifiée s'annule d'un clic.
- **Durée à la souris** : tire le bord du bas d'un événement dans les vues Semaine et Jour.
- **Tâches sans heure** : une notification le matin avec les tâches du jour, à 9 h par défaut. L'heure se change, ou le rappel se coupe, dans Paramètres → Rappels.
- **Filtres des bases** : périodes comptées depuis aujourd'hui (« cette semaine », « avant aujourd'hui »…), et choix entre « tous les filtres » et « au moins un ».
- **Export du coffre complet** : les bases de données sortent en CSV, leurs fiches avec leurs valeurs en tête, et les dessins en SVG.
- **Récupérer une seule page d'une sauvegarde** : Paramètres → Coffre et sauvegardes → « Restaurer », puis « Récupérer une seule page ». Elle revient avec ses images, sans remplacer quoi que ce soit.
- **Événements sur plusieurs jours** en une seule barre, dans le mois et la semaine.
- **Calendrier au clavier** : `Tab` va d'un événement à l'autre, `Entrée` l'ouvre.
- Calendrier en fenêtre étroite : un bouton « Calendriers » rouvre la liste pour en masquer un.
- Historique des versions : aperçu des cartes mentales.

### Amélioré

- **Grandes bases de données** : un tableau de plusieurs milliers de lignes s'ouvre et se cherche sans attente. Kanban, listes et galeries affichent la suite en défilant.
- Historique des versions : un dessin s'affiche en aperçu.
- Carnet montre au retour les rappels tombés pendant qu'il était fermé ou l'ordinateur éteint (7 jours au plus). Au-delà de trois, une seule notification les résume.
- L'icône d'une page est à gauche de son titre, et non plus au-dessus.
- Barre latérale : plus de flèche devant une page qui n'a pas de sous-page.
- Les boutons « … » et « + » de la barre latérale sont bien plus visibles, et restent affichés sur la page ouverte.
- Menu « / » : des icônes au trait, dans le même style que les autres menus.

### Corrigé

- Calendrier : supprimer un événement, une série ou une seule date peut s'annuler.
- Annuler la suppression d'une tâche lui rend ses catégories.
- Un dessin ou une page sans texte n'avait jamais d'historique des versions.
- Une carte mentale s'ouvre centrée ; l'idée centrale n'est plus cachée par la barre d'outils.
- Tableaux : les cellules de texte étaient décalées d'un pixel.
- Tâches : l'année de l'échéance n'est plus coupée.
- La sauvegarde « à la fermeture » se fait dès que la fenêtre se ferme, et seulement si quelque chose a changé.
- Un même coffre ne peut plus être ouvert deux fois en même temps. Relancer Carnet ramène la fenêtre déjà ouverte.
- Un dossier de sauvegarde introuvable (clé USB retirée) est signalé au lieu d'être recréé ailleurs.
- Menu « / » : « Sous-page » manquait dans la liste.
- Menu « / » : une souris immobile ne change plus le bloc choisi au clavier.
- Accueil : « Rechercher » et « Note du jour » n'y sont plus en double. Leurs boutons ne reviennent que si la barre latérale est repliée ou les masque.
- Paramètres : les champs des sauvegardes sont alignés avec celui de la corbeille.
- Graphe : les icônes au trait et leur couleur s'affichent devant les titres, comme les emojis.
- Correcteur : le menu des corrections ne cache plus la ligne du mot souligné.
- Paramètres : les libellés ne passent plus sur deux lignes contre leur champ (« Vider automatiquement »), et les champs sont alignés d'une carte à l'autre. En fenêtre étroite, le libellé passe au-dessus du champ et les boutons ne débordent plus de la carte.
- Renommer une propriété ne casse plus les formules qui l'utilisent.
- Une formule fausse affiche « Erreur » et sa raison au survol, au lieu d'une cellule vide.
- `today()` donne la date locale, même juste après minuit.
- L'assistant IA connaît les formules et les totaux des bases, et explique comment s'en servir.
- Une image retirée d'une page puis effacée avec la corbeille manquait dans les anciennes versions de la page. Elle est maintenant gardée tant qu'une version de l'historique l'utilise.
- Changer l'heure d'un événement répété ne fait plus revenir les dates supprimées de la série.
- **Enregistrement raté** (disque plein, clé USB retirée) : la page affichait « Enregistré » et rien n'était retenté. Carnet le dit maintenant tant que ce n'est pas réglé, réessaie tout seul, garde ton texte et prévient avant de quitter.
- Changer de coffre juste après avoir tapé ne perd plus les dernières frappes.

## [1.2.0] — 2026-12-22

### Modifié

- **Modèles** : plus aucun modèle imposé. La fenêtre « Nouvelle page depuis un modèle » ne montre que les tiens, avec un aperçu de leur contenu, et permet d'en créer, d'en modifier ou d'en retirer. La note du jour et la revue de la semaine ne changent pas.

### Ajouté

- **Dictionnaire du correcteur au choix** (Paramètres → Général → Écriture) : français, anglais (US ou UK) ou espagnol, avec une deuxième langue en même temps si tu veux. Un clic droit sur un mot souligné propose des corrections, l'ajoute à ton dictionnaire ou l'ignore. Par défaut, le correcteur du système reste en service.
- Bouton « Utiliser toute la largeur » en haut des pages, retenu page par page. Les bases de données l'utilisent par défaut.
- Kanban : les colonnes se déplacent en glissant leur titre, ou par leur menu « … ». L'ordre est gardé dans la vue.
- Une icône pour chaque catégorie et chaque propriété de page, déduite du nom ou choisie dans une liste.
- Une couleur pour chaque propriété. Couleur et icône se règlent à la création ou plus tard, ou restent automatiques.
- Les classiques sont créés dans chaque coffre, une seule fois : catégories Travail, Perso, Projets, Idées, Famille, Finances ; propriétés Statut, Priorité, Échéance, Type, Responsable, Lien. Rien d'existant n'est modifié, et un coffre qui a déjà 3 catégories ou plus ne reçoit que les propriétés. Paramètres → Catégories et propriétés ajoute ce qui manque.

### Amélioré

- Propriétés à choix : l'étiquette de couleur s'affiche dans la page, et les choix se modifient sur place.

### Corrigé

- Kanban : les colonnes s'adaptent à la place disponible, la dernière n'est plus coupée quand la page est assez large.
- Le texte des boutons et des cartes du Kanban ne se surligne plus en bleu au clic.
- Le menu « … » d'une page s'ouvre sous son bouton.
- Base de données : la barre d'outils passe à la ligne dans une fenêtre étroite au lieu de déborder.
- `Ctrl K` : une souris immobile sous la palette ne change plus le résultat choisi avec Entrée.

## [1.1.0] — 2026-12-22

### Modifié

- L'éditeur affiché par les installateurs et les logithèques est maintenant **DBSoft**.

### Ajouté

- Raccourcis clavier personnalisables (Paramètres → Raccourcis clavier), y compris ceux de l'éditeur et le raccourci global.
- **Assistant IA** : une conversation qui modifie la page ouverte (`Ctrl J`). Demande de corriger un mot, de réécrire un passage, une section, un tableau ou un nouveau titre ; un clic ou `Ctrl Z` annule tout.
- Sauvegarde automatique toutes les X semaines ou tous les X mois (un mois compte pour 30 jours).

### Corrigé

- Une sauvegarde espacée n'est plus retardée par la réouverture du coffre ou la mise en veille.
- L'unité de fréquence ne change plus toute seule pendant la saisie.

### Amélioré

- Plus de barre de titre du système sous Windows et Linux : les boutons réduire, agrandir et fermer sont intégrés à l'interface. La bande du haut déplace la fenêtre, un double-clic l'agrandit.
- Tâches : un interrupteur « Afficher toutes les tâches » ajoute les cases à cocher des pages à la liste. Il est désactivé par défaut, et ton choix est retenu.
- Une icône devant chaque entrée des menus : « Nouvelle page », clic droit sur une page, tâches, calendriers, vues de base…
- Pages de catégorie redessinées : pages en cartes, tâches et événements côte à côte, ajout direct dans la catégorie.
- Barre latérale : la pastille à côté du nom du coffre disparaît.

## [1.0.1] — 2026-12-20

### Corrigé

- La fenêtre se ferme à nouveau avec la croix (elle restait ouverte).
- Les menus du clic droit ne sont plus coupés par la barre latérale.

### Amélioré

- Barre de titre assortie au thème clair ou sombre sous Linux et Windows ; sous macOS, elle se fond dans l'interface.
- README et notes de version raccourcis.

## [1.0.0] — 2026-12-20

Première version stable.

- **Accueil** : capture rapide en langage naturel, agenda de la semaine, note du jour, pages récentes.
- **Éditeur** : palette `Ctrl K`, sommaire, rechercher / remplacer, historique des versions, mode focus, sections repliables.
- **Liens** : `@` ou `[[…]]` vers une page, un titre ou une date, rétroliens, graphe des pages.
- **Organisation** : note du jour, revue de la semaine, modèles, tâches avec sous-tâches et répétitions, rappels.
- **Import** Notion, Obsidian, Markdown et CSV ; export HTML.
- **PDF** dans la page, annotations et reconnaissance de texte hors ligne.
- **Web clipper** et extension de navigateur.
- Interface en **anglais**, choix du coffre au premier lancement.
- Plus rapide sur les gros coffres, accessibilité WCAG 2.1 AA.

## [0.8.0] — 2026-12-19

- Catégories de couleur et propriétés libres sur les pages, tâches et événements.

## [0.7.0] — 2026-12-19

- Dossiers, tâches, calendrier (mois, semaine, répétitions) et fichiers `.ics`.

## [0.6.0] — 2026-12-19

- Assistant IA optionnel (Anthropic, OpenAI, Mistral, modèle local). Les pages verrouillées ne lui sont jamais envoyées.

## [0.5.0] — 2026-12-19

- Pages verrouillées par mot de passe, chiffrées sur le disque (Argon2id + XChaCha20-Poly1305).

## [0.4.0] — 2026-12-19

- Dessins (Excalidraw) et cartes mentales, export PNG et SVG.

## [0.3.0] — 2026-12-19

- Bases de données : vues tableau, kanban, liste, galerie et calendrier, formules.

## [0.2.0] — 2026-12-19

- Encadrés, tableaux, équations, liens entre pages, modèles, import / export Markdown, export PDF.

## [0.1.1] — 2026-12-19

- Build macOS, barre latérale flottante repliable.

## [0.1.0] — 2026-12-19

- Première version : coffres locaux, éditeur par blocs, recherche plein texte, corbeille, sauvegardes automatiques, thème sombre.
