# Carnet Web Clipper

Extension de navigateur (Firefox, Chrome, Edge, Brave) qui envoie la page ouverte, ou le texte sélectionné, à l'application Carnet.

- L'article est simplifié dans le navigateur ([Readability](https://github.com/mozilla/readability), comme le mode lecture de Firefox) : les pages réservées aux abonnés passent donc telles que tu les vois.
- La page part directement vers Carnet sur ton ordinateur (`127.0.0.1:47321`). Rien ne transite par internet.
- Carnet range la page dans le dossier « Pages web » et télécharge ses images dans le coffre.

## Installer

**Chrome, Edge, Brave** : `chrome://extensions` → activer le « Mode développeur » → « Charger l'extension non empaquetée » → choisir ce dossier `clipper/`.

**Firefox** (140 ou plus récent) : `about:debugging#/runtime/this-firefox` → « Charger un module complémentaire temporaire » → choisir `clipper/manifest.json`. Firefox l'oublie à chaque redémarrage, tant que l'extension n'est pas signée par Mozilla.

Pour la garder, il faut la faire signer, gratuitement : [addons.mozilla.org/developers](https://addons.mozilla.org/developers/) → « Soumettre un nouveau module » → « Par vous-même » → envoyer `carnet-clipper.zip`. Mozilla rend un fichier `.xpi`, à glisser dans Firefox une fois pour toutes. Mozilla demande quelles données partent de l'extension : le contenu de la page que tu enregistres, vers Carnet, sur ton ordinateur.

L'archive `carnet-clipper.zip` est aussi produite par la CI à chaque version.

**Mettre à jour** : remplace le dossier, puis « Actualiser » dans `chrome://extensions`, ou recharge-la dans Firefox. Le jeton est gardé dans Chrome, Edge et Brave ; dans Firefox, il faut le recoller.

## Relier à Carnet

1. Dans Carnet : **Paramètres → Web clipper** → cocher « Recevoir les pages de l'extension ».
2. Cliquer sur **Copier** à côté du jeton.
3. Dans l'extension : clic droit sur l'icône → **Options** → coller le jeton → Enregistrer.

## Utiliser

- Bouton de l'extension (ou `Alt Maj S`) → « Enregistrer l'article » ou « Enregistrer la sélection ».
- Clic droit dans une page → « Enregistrer la page / la sélection dans Carnet ».

Sans extension, Carnet peut aussi enregistrer une page depuis son adresse : `Ctrl K` → coller l'adresse.

## Sécurité

Le serveur de Carnet est coupé par défaut, n'écoute que sur `127.0.0.1`, exige le jeton, et refuse toute requête venant d'une page web.
