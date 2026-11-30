# 0008. Mises à jour de l'application à distance (EAS Update)

- **Date** : 2026-11-30
- **Statut** : Acceptée
- **Source** : choix de l'utilisateur

## Contexte
L'application est installée en APK, hors Play Store (ADR 0003). Sans mise à jour à distance, chaque correction d'écran oblige à télécharger et à réinstaller un APK.

## Décision
- **expo-updates + EAS Update** : l'app cherche les mises à jour à son ouverture, les télécharge en arrière-plan et les applique au démarrage suivant. Réglages permet aussi d'en chercher une et de redémarrer pour l'appliquer ; l'app ne redémarre jamais seule.
- **Règle `appVersion`** : une mise à jour ne s'installe que sur les APK de la même version (`version` dans `app.json`).
- **Un seul profil, `preview`** : APK en distribution interne, avec le canal et l'environnement EAS du même nom.
- **Variables d'environnement EAS** pour l'APK et les mises à jour, jamais le `.env.local` du PC (garanti par `--environment`, obligatoire depuis le SDK 55).

## Conséquences
- **Positives** : une correction en JavaScript, un texte ou une image arrivent sans réinstallation ; un retour en arrière est possible.
- **Négatives / risques** :
  - un changement natif (module natif, version d'Expo, permission, icône…) demande d'augmenter `version` **puis** un nouvel APK. L'oublier pourrait envoyer une mise à jour incompatible ;
  - l'APK exige une API en HTTPS : la fonction ne sera utilisable qu'une fois l'API en ligne ;
  - toute personne qui accède au compte Expo peut modifier l'application installée : la double authentification est nécessaire ;
  - sans effet dans Expo Go et en développement.

## Alternatives écartées
- **Nouvel APK à chaque correction** : plus lourd pour l'utilisateur, qui risque de rester sur une ancienne version.
- **Règle `fingerprint`** : détecte automatiquement les changements natifs, mais elle est plus difficile à expliquer, et son empreinte peut différer entre Windows et les serveurs de build.
