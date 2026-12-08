# Glorious Destiny — rapport global de reprise

**Date :** 8 décembre 2026  
**Branche :** `reprise-phase-5-operations`  
**Commit de référence offline :** `b00e25f05bd4504c68cbd40ccbfcb9ef3576e6c3`

## État général

Les développements hors connexion ont été finalisés localement et validés par la chaîne complète de contrôle. Le dépôt est fonctionnel au niveau du code et des tests, mais le commit n’a pas été poussé ni déployé. La version actuellement visible par les clientes dépend donc du dernier déploiement déjà effectué.

Le dernier changement offline n’a pas supprimé ni désactivé les fonctionnalités existantes : Push, Notifications, Marketing, Tutoriels, fidélisation, ventes, stock, paiements et réservations sont toujours présents dans le dépôt.

## Fonctionnement hors connexion livré

- Service Worker applicatif enregistré en production.
- Cache versionné de la coquille publique, des assets Vite, icônes, polices et manifeste.
- Page autonome `public/offline.html` lorsque le réseau est indisponible et qu’aucune page publique n’est déjà disponible.
- Repli vers les pages publiques déjà visitées.
- Parcours `/admin` explicitement exclu du cache ; il reste dépendant du réseau.
- Aucune donnée Supabase, stock, commande, rendez-vous ou donnée sensible mise en cache par le Service Worker.
- Bandeau réseau affiché lorsque le navigateur signale une coupure.
- Aucune file d’attente métier hors connexion : commandes, réservations et actions administratives exigent le retour du réseau.
- Mises à jour du Service Worker toujours coordonnées avec les saisies et opérations en cours.

## Notifications Push et notifications applicatives

Le code existant Push et Notifications est conservé. Le Service Worker Push séparé `public/sw-push.js` n’a pas été modifié par le chantier offline.

La réception hors application n’est toutefois pas automatique pour toutes les personnes utilisant l’application. Elle nécessite, pour chaque appareil :

1. un navigateur compatible ;
2. l’autorisation de notifications ;
3. l’activation de la catégorie de notifications souhaitée ;
4. un abonnement Push encore valide et enregistré côté serveur ;
5. une PWA installée lorsque la plateforme l’exige, notamment sur iPhone.

Un abonnement Push peut devenir invalide lorsque les permissions sont retirées, que la PWA ou les données du navigateur sont supprimées, que le navigateur renouvelle l’abonnement ou que l’appareil révoque l’autorisation. Une erreur serveur `404` ou `410` signifie généralement que l’ancien abonnement doit être désactivé ou supprimé, puis recréé en rouvrant la PWA.

Les tests automatisés Push existants passent. Une réception visible sur téléphone Android et iPhone n’a pas été simulée ni validée physiquement dans cette reprise.

## Marketing et serveur

Le code frontend Marketing et les éléments serveur déjà configurés ont été conservés. Le chantier offline n’a modifié ni les migrations Supabase, ni les secrets, ni Vault, ni la fonction Edge, ni la planification marketing.

Les campagnes marketing automatiques ne doivent pas être considérées comme actives simplement parce que le code est présent. `MARKETING_ENVOI_ACTIF` reste volontairement absent ou désactivé et aucun envoi réel n’a été déclenché dans cette reprise.

## Tutoriels, fidélisation, ventes, stock et paiements

Ces fonctionnalités restent présentes dans le code et n’ont pas été modifiées par le commit offline. Les tests correspondants de la suite globale passent, notamment les parcours de ventes, stock, marketing, Push et domaines métier.

Cette validation confirme la compilation et les tests automatisés du dépôt. Elle ne remplace pas un test utilisateur complet en production ni une validation physique sur appareil.

## Tests exécutés

La commande suivante a réussi :

```text
npm run check
```

Résultats :

- TypeScript : réussi.
- ESLint : réussi.
- Prettier : réussi.
- Vitest : **60 fichiers, 475 tests réussis**.
- Build Vite : réussi.
- Contrôle des secrets : aucun secret détecté.
- Syntaxe du Service Worker : valide.
- Parsing HTML de `offline.html` : valide.

La suite affiche quelques avertissements jsdom préexistants (`scrollTo`, `scrollBy`, canvas et certains `act`), mais aucun test n’échoue.

## Limites restantes

- Le commit offline est local : aucun push GitHub et aucun déploiement frontend n’ont été effectués.
- Le fonctionnement offline doit être vérifié sur un hébergement HTTPS réel.
- La réception Push doit être testée réellement sur Android et iPhone avec permissions accordées et PWA installée si nécessaire.
- Les données non déjà chargées en ligne ne sont pas accessibles hors connexion.
- Les commandes, réservations et opérations administratives ne sont pas mises en file d’attente et ne sont pas exécutables hors connexion.
- La présence du code et le passage des tests ne garantissent pas que chaque utilisateur a déjà un abonnement Push valide.

## Actions manuelles indispensables

Après autorisation de déploiement :

1. Déployer la branche ou le commit sur l’hébergement HTTPS autorisé.
2. Sur Android : ouvrir la PWA, autoriser les notifications, s’abonner, fermer l’application, puis envoyer un Push de validation contrôlé.
3. Sur iPhone : ouvrir le site dans Safari, l’ajouter à l’écran d’accueil, ouvrir la PWA installée, autoriser les notifications, s’abonner, fermer la PWA, puis effectuer le même test contrôlé.
4. Vérifier dans les journaux serveur que l’abonnement utilisé est valide et qu’aucune erreur `404`/`410` ne persiste.
5. Tester le mode offline : ouvrir une page publique, couper le réseau, recharger et naviguer vers une page publique déjà visitée ; vérifier que `/admin`, les commandes et les réservations restent bloqués sans réseau.

Aucun changement Supabase n’est nécessaire pour la finalisation offline.

## Git

- Branche : `reprise-phase-5-operations`
- Commit offline : `b00e25f05bd4504c68cbd40ccbfcb9ef3576e6c3`
- Le commit offline est local et n’a pas été poussé.
- Le présent rapport est ajouté séparément afin de conserver une trace documentaire explicite de l’état global.
