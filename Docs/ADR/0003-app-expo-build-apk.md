# 0003. App mobile Expo distribuée en APK (development build)

- **Date** : 2026-11-09
- **Statut** : Acceptée
- **Source** : choix de l'utilisateur (J1) + contrainte du sujet (p. 5)

## Contexte
Expo Go ne gère plus les notifications push sur Android, alors que les push déclenchées par une règle valent 4 points et sont vérifiées en démo. Le téléphone de démo est sous Android.

## Décision
App Expo (TypeScript, expo-router) installée sur le téléphone sous forme d'**APK** : un development build pendant le développement (EAS Build ou `npx expo run:android`), puis un build APK installable pour le rendu final. Le development build est lancé dès **J3**.

## Conséquences
- **Positives** : push fonctionnelles, APK exigé au rendu de toute façon, accès possible aux modules natifs (widget, actions depuis la notification, utiles pour le bonus mobile).
- **Négatives / risques** : premier build long (file d'attente EAS ou Android SDK à installer en local). Il faut refaire un build quand on ajoute un module natif.

## Alternatives écartées
- Expo Go seul : pas de push sur Android.
