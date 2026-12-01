# Démonstration de l'application (5 minutes)

**L'histoire à raconter :** « Mon père a un potager. Il veut savoir si ses plantes vont bien et être prévenu en cas de problème, sans gaspiller d'eau. »

Une fonctionnalité non montrée en direct vaut 0 : mieux vaut montrer peu de choses qui marchent à coup sûr.

## Avant la démo

### La veille
- [ ] **Tester sur le réseau de la salle.** Le PC, le téléphone et le Raspberry doivent pouvoir communiquer. Le Raspberry est pour l'instant branché en Ethernet à la box de la maison : prévoir sa connexion à l'IUT. Si son adresse change, modifier `Z2M_URL` dans `apps/gateway/.env`.
- [ ] Renommer les capteurs dans le back-office (**Parc › Modifier**). Sinon, l'app affiche des noms comme `0xb0e8…`.
- [ ] Remettre la sonde de sol en **celsius** dans Zigbee2MQTT (`temperature_unit`) et vérifier sa température.
- [ ] **Tester la pompe plus de 30 secondes, sans la quitter des yeux** et avec assez d'eau (voir « À régler avant l'oral »).
- [ ] Laisser les capteurs allumés plusieurs heures pour avoir de belles courbes.
- [ ] **Filmer toute la démo** en secours, et la répéter avec un chronomètre.

### 15 minutes avant
- [ ] Brancher le PC sur secteur et désactiver sa mise en veille.
- [ ] Fermer les anciennes fenêtres « Goutte », puis lancer `scripts/demarrer-reel.ps1`. Garder toutes ses fenêtres ouvertes. Avec l'API en ligne, il y en a 3 : Pont, Passerelle et Expo. Le PC doit avoir accès au Raspberry **et à Internet**.
- [ ] Ouvrir dans Expo Go l'adresse affichée par le script, puis **se connecter avec le compte admin**. Ne pas montrer le mot de passe.
- [ ] Brancher la pompe sur sa prise et prévoir assez d'eau. **Garder la prise et les branchements au sec**, et pouvoir débrancher la pompe facilement.
- [ ] Dans **Arrosage**, la démarrer et l'arrêter une fois. Vérifier que la règle d'arrosage automatique est désactivée.
- [ ] Vérifier sur **Jardin** que « Jardin en ligne » et de vraies mesures sont affichés.
- [ ] Dans **Alertes › Choisir**, vérifier que « Risque de gel » est activé.
- [ ] Dans **Réglages › Démonstration › Tester les alertes**, faire un essai, puis **effacer les alertes de démonstration** et **remettre les valeurs normales**.
- [ ] Couper « Ne pas déranger » et les notifications personnelles, monter le son et la luminosité.
- [ ] Garder Expo Go ouvert sur l'onglet **Jardin**.

### Au début de l'oral
Mettre la sonde dans un pot de terre **plus humide ou plus sèche** que là où elle était. Elle envoie ses mesures quand elle le décide (environ 1 à 11 minutes d'écart lors de nos essais) : la nouvelle valeur aura ainsi plus de chances d'arriver avant la démo. Ne pas mouiller sa partie électronique.

## Le déroulé

### 1. L'état du jardin (0:00 à 0:45) : onglet Jardin
**Faire :** montrer la jauge d'humidité du sol, le message en dessous, les températures, l'humidité de l'air et l'heure des mesures.

**Dire :** « En un coup d'œil, mon père sait si son sol a besoin d'eau. Ce sont de vraies mesures : le capteur les envoie en Zigbee au Raspberry, elles passent par ma passerelle et mon API, puis arrivent dans l'app en temps réel. Si une mesure n'est pas disponible, l'app affiche N/A, jamais une fausse valeur. »

*Si la valeur du sol a changé depuis le début de l'oral, le faire remarquer. Sinon, montrer l'heure de la dernière mesure et continuer.*

### 2. Les capteurs et leur historique (0:45 à 1:45) : onglet Capteurs
**Faire :** ouvrir la sonde de sol, montrer la courbe sur **24 h**, puis **7 jours**, le seuil d'arrosage, le minimum, le maximum et la batterie.

**Dire :** « L'app n'a pas un écran différent pour chaque modèle. Zigbee2MQTT décrit ce que sait mesurer chaque capteur, et l'app construit sa fiche à partir de ça. Un capteur inconnu peut donc apparaître sans modifier le code. »

### 3. L'arrosage (1:45 à 2:30) : onglet Arrosage
**Faire :** montrer rapidement les deux règles et l'historique des arrosages. **Ne pas activer l'arrosage automatique pendant la démo.**

**Dire :** « L'arrosage automatique se base sur l'humidité du sol et peut être reporté si de la pluie est prévue. Il est désactivé par défaut. La pompe a aussi des sécurités : au plus 15 minutes d'arrosage, et un arrêt si elle semble tourner à sec. »

**Puis piloter la pompe :** choisir 5 min, lancer l'arrosage, attendre « Arrosage en cours », puis **l'arrêter tout de suite et vérifier que la pompe s'arrête vraiment**. Dire : « L'app n'affiche la pompe allumée que lorsque la prise le confirme. » **Ne la laisser tourner que quelques secondes**, sans la quitter des yeux. Si elle ne s'arrête pas, la débrancher en gardant les mains sèches. Si cette étape prend du retard, passer l'étape 6.

**Si la prise ne répond pas le jour J :** ne pas insister ni faire semblant. Débrancher la pompe, le dire au jury, puis montrer l'historique ou la vidéo de secours en précisant que l'essai a été fait avant. Ne pas compter sur un essai passé pour remplacer la démonstration en direct.

### 4. Choisir ses alertes (2:30 à 3:00) : onglet Alertes
**Faire :** ouvrir **Choisir**, faire défiler la liste, puis désactiver **Risque de gel**.

**Dire :** « Mon père choisit les alertes qui l'intéressent. Celle qui signale que la pompe ne s'arrête pas ne peut pas être désactivée, par sécurité. Je coupe l'alerte gel pour montrer que ce choix est bien pris en compte. »

### 5. Le moment fort : déclencher une alerte (3:00 à 4:20)
**Faire :**
1. Aller dans **Réglages › Démonstration › Tester les alertes**.
2. Passer la température de l'air de 20 à **0 °C** (4 appuis sur −), puis appuyer sur **Déclencher dans 5 s** : « Aucune alerte » s'affiche.
3. Revenir dans **Alertes › Choisir** et **réactiver Risque de gel**.
4. Retourner sur la page de démonstration. Vérifier que la température est toujours à **0 °C** (sinon, la remettre), puis appuyer de nouveau sur **Déclencher dans 5 s**.
5. Rester sur la page et attendre la notification **« Démo : Risque de gel »**.
6. Ouvrir **Alertes › Dernières alertes** pour montrer qu'elle y est aussi.

**Dire :** « Je ne peux pas faire geler la salle, alors j'envoie une fausse température à l'API. Elle utilise les mêmes règles et les mêmes seuils que pour les vraies mesures. La première fois, rien ne se passe, car l'alerte est désactivée. Je la réactive et elle se déclenche. Pour la démo, l'API n'attend pas les délais habituels. Les valeurs de démo ne sont pas enregistrées comme mesures et ne peuvent pas démarrer la pompe. »

**À préciser :** « Dans Expo Go, c'est le téléphone qui programme cette notification. L'alerte, elle, vient bien de l'API. Pour recevoir les notifications envoyées par le serveur, il faut l'application installée. »

*En retard ? Sauter les actions 2 et 3 : réactiver l'alerte à la fin de l'étape 4, régler 0 °C et déclencher une seule fois.*

### 6. Sans connexion (4:20 à 4:50) : onglet Jardin
**Faire :** activer le **mode avion** et vérifier que le **Wi-Fi est bien coupé**. Montrer le bandeau **« Hors ligne »** et les valeurs **N/A**, puis rétablir la connexion. **Ne pas recharger ni fermer l'app.** Le retour des mesures peut prendre environ 30 secondes : ne pas l'attendre pour conclure.

**Dire :** « Sans connexion, l'app ne fait pas passer d'anciennes mesures pour des mesures actuelles. »

### 7. Conclusion (4:50 à 5:00)
« Mon père peut voir l'état de son potager, choisir ses alertes et savoir quand quelque chose ne va pas. »

## Si quelque chose ne marche pas

| Problème | Solution |
|---|---|
| La mesure ne change pas | C'est normal : le capteur n'a peut-être rien envoyé. Montrer l'heure de la mesure et l'historique. |
| Pas de notification | Regarder le volet des notifications, puis **Alertes › Dernières alertes**. |
| « Aucune alerte » | Vérifier que l'air est à 0 °C (à 5 °C, il n'y a pas d'alerte) et que « Risque de gel » est activé. |
| Le bouton de démonstration n'apparaît pas | Se déconnecter, puis se reconnecter avec le compte admin. |
| Toutes les valeurs sont en N/A | Vérifier Internet sur le téléphone et le PC, puis https://api-jardin.morgan-bonne.fr/health, les fenêtres Pont et Passerelle, et le Raspberry. |
| L'app ne s'ouvre plus | Vérifier la fenêtre Expo, puis passer à la vidéo de secours en disant que c'est un enregistrement. |

**Ne pas débrancher le Raspberry pendant les 5 minutes :** l'alerte n'arrive qu'après 5 minutes et le redémarrage prend du temps. Pour le montrer, présenter une vidéo ou une alerte « Raspberry hors ligne » déjà reçue, en précisant quand le test a été fait.

## Questions possibles

- **Les données sont-elles vraies ?** « Oui, partout sauf sur la page de démonstration, qui affiche clairement "Valeurs fictives". Ses alertes commencent par "Démo :". »
- **Les données arrivent-elles en temps réel ?** « Oui, dès que le capteur les envoie. Mais il fonctionne sur pile et choisit quand envoyer ses mesures. L'app recharge aussi les données toutes les 30 secondes, au cas où elle aurait manqué un message. »
- **Pourquoi l'app ne parle-t-elle pas directement au Raspberry ?** « Elle passe par l'API, qui vérifie les comptes et les droits. Le Raspberry ouvre lui-même la connexion vers l'API : il n'y a pas de port à ouvrir sur la box pour ça. » *(Pendant la démo, la passerelle tourne sur le PC : le préciser.)*
- **Que se passe-t-il si Internet coupe ?** « La passerelle garde les mesures qu'elle reçoit et les envoie au retour de l'API. L'API évite les doublons. Aujourd'hui, la passerelle est sur mon PC : si elle perd sa connexion au Raspberry, elle ne reçoit plus ses mesures. Elle doit être installée sur le Raspberry dans la version finale. »
- **Comment évitez-vous de recevoir trop d'alertes ?** « Selon l'alerte, j'utilise une durée minimale, une marge autour du seuil et un délai avant de renvoyer la même alerte. »
- **Et si un capteur ne répond plus ?** « Sa mesure devient inconnue, ce qui ne veut pas dire que le problème est réglé. Par exemple, l'app n'annonce "Pompe arrêtée" que si la prise le confirme. »
- **Où sont les mots de passe ?** « L'API garde seulement une version hachée avec scrypt et un sel. Le téléphone garde un jeton de connexion dans son stockage sécurisé, pas le mot de passe. »
- **Avez-vous utilisé l'IA ?** Répondre honnêtement, en accord avec la déclaration du README, et savoir expliquer le code. À relire en priorité : `apps/api/src/rules/alerts.ts` (alertes), `apps/api/src/rules/engine.ts` (arrosage) et `apps/api/src/routes/demo.ts` (démonstration).

## À régler avant l'oral

Cette démo ne couvre que l'application. Le sujet demande aussi :
- [x] **une prise appairée et testée** : le 1er décembre, elle a confirmé 6 démarrages et 6 arrêts ;
- [ ] **un essai de la pompe de plus de 30 secondes**, sous surveillance et avec assez d'eau. Pendant les essais courts, la prise a mesuré jusqu'à 0,06 A, mais toujours 0 W. Si elle reste sous 2 W pendant 30 secondes, l'API coupera la pompe en pensant qu'elle tourne à sec. Vérifier aussi l'arrêt automatique à la fin de la durée choisie ;
- [ ] **au moins 3 types de capteurs** : le capteur d'ouverture a été réactivé, en plus de l'air et du sol. Vérifier que ses vraies mesures arrivent ;
- [ ] **l'appairage en direct d'un capteur jamais appairé**, depuis **Parc › Appairer un capteur**. Répéter avec un autre capteur que celui gardé pour l'oral. Un appareil désactivé n'apparaît pas dans l'app : le réactiver dans **Parc** ;
- [ ] **le back-office** (https://admin-jardin.morgan-bonne.fr) : il est développé. Répéter **une règle créée en direct → une alerte** avec un vrai capteur. Cette étape n'est pas dans le déroulé ci-dessus : réduire les étapes 2 à 4 pour l'ajouter sans dépasser 5 minutes ;
- [ ] **le site vitrine** : il est sur https://jardin.morgan-bonne.fr, mais il reste à ajouter la vidéo ;
- [ ] **une version installée de l'app** (development build) et les notifications envoyées par l'API. Expo Go ne suffit pas pour cette partie ;
- [ ] **la passerelle sur le Raspberry**, et non sur le PC ;
- [ ] **relire la déclaration d'utilisation de l'IA** : elle est déjà dans les README de l'API, de la passerelle et de l'app.
