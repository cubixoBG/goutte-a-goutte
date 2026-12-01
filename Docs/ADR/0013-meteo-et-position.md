# 0013. Météo à partir de la position du jardin

- **Date** : 2026-12-01
- **Statut** : Acceptée
- **Source** : demande de l'utilisateur (météo avec la localisation du téléphone)

## Contexte
L'utilisateur veut la météo à partir de la position de son téléphone. Elle sert aussi à reporter l'arrosage automatique s'il va pleuvoir. Mais le téléphone n'est pas toujours au jardin : utiliser sa position en continu donnerait la météo du mauvais endroit. Une position précise pourrait aussi révéler l'adresse de l'utilisateur ou ses déplacements.

## Décision
- **Position lue une seule fois**, quand l'utilisateur touche « Utiliser ma position » et confirme qu'il est au jardin. Pas de suivi ni de localisation en arrière-plan.
- **Arrondie à deux décimales (environ 1 km)** sur le téléphone, puis de nouveau par l'API. La localisation précise (`ACCESS_FINE_LOCATION`) est bloquée dans l'APK.
- **Une position par terminal**, jamais renvoyée par l'API ni écrite dans le journal : l'application sait seulement si elle est enregistrée (`hasLocation`). `GARDEN_LAT` et `GARDEN_LON` servent seulement si aucune position n'est enregistrée pour le terminal.
- **L'API appelle Open-Meteo**, l'application ne parle qu'à l'API. La même météo sert à l'affichage et à la règle d'arrosage. Elle est gardée 30 min (5 min après un échec), et les demandes simultanées sont regroupées.
- **Position supprimée** à la demande, quand le terminal est dissocié ou quand le compte de son propriétaire est supprimé.
- **Lien vers Open-Meteo** affiché avec la météo, comme le demande la licence CC BY 4.0.

## Conséquences
- **Positives** : la météo reste celle du jardin, même quand l'utilisateur est ailleurs ; peu de données personnelles ; fonctionne dans Expo Go, sans clé d'API.
- **Négatives / risques** :
  - si l'utilisateur confirme alors qu'il n'est pas au jardin, la météo sera fausse jusqu'à la mise à jour ou la suppression de la position ;
  - la position arrondie est envoyée à Open-Meteo, un service extérieur. Son offre gratuite est réservée à un usage non commercial ;
  - sans météo, l'arrosage automatique continue comme si aucune pluie n'était prévue ;
  - Expo Go a ses propres autorisations et peut proposer la position précise : l'application l'arrondit quand même avant l'envoi ;
  - `expo-location` contient du code natif : il faut l'inclure dans l'APK avant de publier une mise à jour à distance qui l'utilise (ADR 0008).

## Alternatives écartées
- **Suivre la position du téléphone** : météo du mauvais endroit, et données personnelles inutiles.
- **Appeler Open-Meteo depuis l'application** : contraire à la règle « les interfaces ne parlent qu'à l'API », et la règle d'arrosage en aurait aussi besoin côté serveur.
- **Saisir une adresse ou des coordonnées** : moins simple ; une adresse demanderait aussi un service pour la convertir.
