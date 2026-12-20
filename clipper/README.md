# Carnet Web Clipper

Extension de navigateur (Firefox, Chrome, Edge, Brave) qui envoie la page ouverte, ou le texte sélectionné, à l'application Carnet.

- L'article est simplifié dans le navigateur ([Readability](https://github.com/mozilla/readability), comme le mode lecture de Firefox) : les pages réservées aux abonnés passent donc telles que tu les vois.
- La page part directement vers Carnet sur ton ordinateur (`127.0.0.1:47321`). Rien ne transite par internet.
- Carnet range la page dans le dossier « Pages web » et télécharge ses images dans le coffre.

## Installer

**Chrome, Edge, Brave** : `chrome://extensions` → activer le « Mode développeur » → « Charger l'extension non empaquetée » → choisir ce dossier `clipper/`.

**Firefox** : `about:debugging#/runtime/this-firefox` → « Charger un module complémentaire temporaire » → choisir `clipper/manifest.json`. (Une version signée sur addons.mozilla.org est prévue.)

L'archive `carnet-clipper.zip` est aussi produite par la CI à chaque version.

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
