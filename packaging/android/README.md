# App Android (expérimentale)

L'APK est construit par `.github/workflows/android.yml` à partir du même code que l'application
de bureau (Tauri 2), avec une mise en page téléphone (`src/experimental/mobile`).

`carnet-test.jks` est une **clé de signature de test**, volontairement publique (mot de passe
`carnet-test`) : elle permet d'installer les nouvelles versions de test par-dessus les anciennes.
Pour une vraie publication, il faudra une clé privée rangée dans les secrets du dépôt
(`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`), que le workflow utilise en priorité.

Retirer l'app mobile : supprimer ce dossier, le workflow `android.yml`,
`src-tauri/tauri.android.conf.json` et `src/experimental/mobile`.
