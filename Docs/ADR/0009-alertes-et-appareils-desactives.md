# 0009. Alertes réglables et appareils désactivés

- **Date** : 2026-11-30
- **Statut** : Acceptée
- **Source** : liste d'alertes validée par l'utilisateur

## Contexte
L'utilisateur veut être prévenu des problèmes du jardin et du matériel, sans recevoir dix fois la même alerte. Il ne veut pas voir les capteurs de mouvement et d'ouverture du kit (pas d'abri dans le jardin). Un capteur inconnu doit pourtant toujours apparaître sans modifier le code.

## Décision
- **Une seule logique pour les alertes suivies dans le temps** (`apps/api/src/rules/alerts.ts`) : condition vraie, fausse ou **inconnue**, durée minimale, marge autour du seuil, délai entre deux alertes. « Arrosage terminé » est un événement ponctuel, envoyé quand la prise confirme l'arrêt.
- **« Inconnu » n'est jamais « résolu »** : un capteur muet ou un redémarrage de l'API ne peut pas annoncer que la pompe est arrêtée. Seul un état OFF envoyé par la prise le confirme.
- **État en base** (`alert_states`) : un redémarrage ne renvoie pas les alertes déjà signalées.
- **« La pompe ne s'arrête pas » ne peut pas être désactivée.**
- Chaque utilisateur peut activer ou désactiver une alerte ; seul un admin change les seuils.
- **Désactivation par appareil** (adresse `ieee`), et non par type : un autre capteur du même type apparaîtra normalement.

## Conséquences
- **Positives** : la logique des alertes se teste sans matériel ; la désactivation d'un appareil est réversible.
- **Négatives / risques** :
  - les réglages sont communs à toute l'installation ;
  - les demandes d'arrêt sont gardées en mémoire : après un redémarrage de l'API, l'alerte de la pompe se base sur l'heure de fin prévue ou sur la durée maximale (15 min) ;
  - l'API doit fonctionner pour détecter une panne du Raspberry ;
  - il reste deux types de capteurs (air et sol), alors que le sujet en demande trois.

## Alternatives écartées
- **Masquer les capteurs de mouvement et d'ouverture par type** : contraire à la généricité demandée.
- **Supprimer les appareils en base** : ils reviendraient à la synchronisation suivante.
