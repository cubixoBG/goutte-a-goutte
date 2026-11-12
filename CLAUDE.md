# CLAUDE.md

## Règles de travail

Utilise des sous-agents quand ils permettent de séparer le contexte ou de lancer des tâches indépendantes en parallèle. Travaille directement pour les modifications simples, les étapes séquentielles et les tâches qui exigent de garder le même contexte.

## Routage des modèles
- `fable` : architecture, stratégie ambiguë, bugs complexes et revue finale
- `opus` : implémentations complexes, développements multi-fichiers et refactorisations
- `sonnet` : modifications simples, tests, documentation, SEO technique et commits
- `haiku` : recherches rapides, inventaires et résumés
- Passe `model` à chaque appel Agent

## Délégation
- Planifie avant de déléguer
- L'agent principal garde la responsabilité du plan, des décisions finales et de l'intégration
- Lance en parallèle uniquement les tâches réellement indépendantes
- Ne délègue pas en parallèle des modifications qui touchent les mêmes fichiers ou le même système
- Consulte directement les fichiers, références et captures quand la décision en dépend
- Utilise les rapports pour résumer un travail isolé, pas pour remplacer les sources essentielles

Lignes directrices de comportement pour réduire les erreurs de code courantes des LLM. À fusionner avec les instructions propres au projet si besoin.

**Compromis :** ces lignes directrices privilégient la prudence plutôt que la vitesse. Pour les tâches triviales, fais preuve de discernement.

## 1. Réfléchir avant de coder

**Ne suppose rien. Ne cache pas ta confusion. Expose les compromis.**

Avant d'implémenter :
- Énonce explicitement tes hypothèses. En cas de doute, demande.
- S'il existe plusieurs interprétations, présente-les, ne choisis pas en silence.
- S'il existe une approche plus simple, dis-le. Conteste quand c'est justifié.
- Si quelque chose n'est pas clair, arrête-toi. Nomme ce qui pose problème. Demande.

## 2. La simplicité d'abord

**Le minimum de code qui résout le problème. Rien de spéculatif.**

- Aucune fonctionnalité au-delà de ce qui a été demandé.
- Aucune abstraction pour du code à usage unique.
- Aucune « flexibilité » ou « configurabilité » qui n'a pas été demandée.
- Aucune gestion d'erreur pour des scénarios impossibles.
- Si tu écris 200 lignes alors que 50 suffiraient, réécris.

Pose-toi la question : « Un ingénieur senior trouverait-il ça trop compliqué ? » Si oui, simplifie.

## 3. Des modifications chirurgicales

**Ne touche qu'à ce qui est nécessaire. Ne nettoie que ton propre désordre.**

Lors de la modification de code existant :
- N'« améliore » pas le code, les commentaires ou la mise en forme voisins.
- Ne refactorise pas ce qui n'est pas cassé.
- Respecte le style existant, même si tu ferais autrement.
- Si tu remarques du code mort sans rapport, signale-le, ne le supprime pas.

Quand tes modifications créent des orphelins :
- Supprime les imports/variables/fonctions que TES modifications ont rendus inutilisés.
- Ne supprime pas le code mort préexistant, sauf si on te le demande.

Le test : chaque ligne modifiée doit pouvoir être reliée directement à la demande de l'utilisateur.

## 4. Une exécution guidée par les objectifs

**Définis des critères de réussite. Boucle jusqu'à vérification.**

Transforme les tâches en objectifs vérifiables :
- « Ajouter une validation » → « Écrire des tests pour les entrées invalides, puis les faire passer »
- « Corriger le bug » → « Écrire un test qui le reproduit, puis le faire passer »
- « Refactoriser X » → « S'assurer que les tests passent avant et après »

Pour les tâches en plusieurs étapes, énonce un plan succinct :