# 0002. Actionneur : pompe sur prise connectée avec mesure de consommation

- **Date** : 2026-11-09
- **Statut** : Acceptée
- **Source** : choix de l'utilisateur (J1)

## Contexte
Le sujet exige un actionneur pilotable depuis l'app. Le produit veut arroser à distance et suivre les dépenses d'eau et d'électricité.

## Décision
Une pompe d'arrosage 230 V branchée sur une **prise Zigbee qui mesure la puissance et l'énergie** (`power`, `energy` dans les exposes Zigbee2MQTT). La prise sert à la fois d'actionneur (ON/OFF) et de capteur de consommation.

## Conséquences
- **Positives** : un seul appareil pour commander et mesurer. La puissance confirme que la pompe tourne vraiment (retour d'état réel exigé par le sujet) et permet de détecter une marche à sec (puissance anormalement basse).
- **Négatives / risques** : eau et 230 V côte à côte pendant la démo en salle → petite pompe d'aquarium dans un bac fermé, prise hors de portée des éclaboussures. Toujours prévoir une **durée maximale** d'arrosage côté règle, pour éviter l'inondation si un message se perd.

## Alternatives écartées
- Électrovanne Zigbee sur robinet : mesure l'eau directement, mais demande un robinet, donc impossible à démontrer en salle.
- Lampe de culture / ventilateur : pas de lien avec l'arrosage.
