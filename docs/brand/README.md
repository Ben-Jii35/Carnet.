# Identité visuelle de Carnet.

Un carnet fermé, son élastique, et le C de Carnet en Fraunces : rien de plus. Le point orange vit dans le nom.

| Fichier | Usage |
|---|---|
| `carnet-icon.svg` | Icône de l'application (source de toutes les icônes de `src-tauri/icons/`) |
| `carnet-logo.svg` / `carnet-logo-dark.svg` | Logo complet (icône + nom), fond clair / fond sombre |
| `carnet-wordmark.svg` / `carnet-wordmark-dark.svg` | Nom seul |

## Couleurs

| Rôle | Hex |
|---|---|
| Couverture / texte | `#2b2a28` |
| Élastique / point (accent de l'app) | `#e86f3d` |
| Papier | `#f3efe6` · tranche `#e6dfd0` |
| Texte sur fond sombre | `#e6e4df` |

## Typographie

Le nom est dessiné en **Fraunces SemiBold** (SIL Open Font License), converti en tracés : aucune police à installer.

## Régénérer les icônes

```sh
# rendre carnet-icon.svg en PNG 1024×1024 transparent → src-tauri/icons/source.png, puis :
npx tauri icon src-tauri/icons/source.png
rm -rf src-tauri/icons/android src-tauri/icons/ios
```

## Règles

- Ne pas déformer, recolorer ni ajouter d'effet (ombre, dégradé, contour).
- Garder une marge libre autour du logo au moins égale à la largeur de l'élastique.
- Sous 24 px, utiliser l'icône seule.
