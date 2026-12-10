# Reprise Manus — Glorious Destiny

Date de transmission : 10 décembre 2026  
Dépôt : `Stan77i/gloriousdestiny`  
Branche de transmission : `main`  
Projet Supabase : `jsaggenlgszbosgjymmz`

## 1. État réel à la reprise

Le projet est une application Vite/React/TypeScript avec Supabase, TanStack Query et un Service Worker Push existant. Le dépôt a été repris dans `/home/ubuntu/gloriousdestiny`.

Le moteur Web Push public et équipe existait déjà avant ce chantier. Les campagnes marketing et la fonction Edge `envoyer-campagnes` existaient également. Ils n'ont pas été reconstruits.

Le noyau serveur des notifications clientes intelligentes est maintenant implémenté et déployé. Le centre client sait fusionner les notifications persistantes serveur avec les notifications locales existantes, sans supprimer le mode hors ligne.

La suite complète de validation a réussi après les derniers changements : 69 fichiers de tests, 501 tests, typecheck, ESLint, Prettier, build et contrôle des secrets.

## 2. Fonctionnalités implémentées

### Persistance serveur

La table `public.notifications_clientes` est créée avec :

- cliente, téléphone, type et catégorie ;
- priorité `haute`, `normale` ou `basse` ;
- titre, corps, lien et données JSON ;
- clé de déduplication unique ;
- statut `non_lue`, `lue` ou `annulee` ;
- date de création et date de lecture ;
- index de lecture par cliente et téléphone ;
- RLS activée et accès direct à la table révoqué pour `anon` et `authenticated`.

### RPC publiques

Les deux RPC suivantes sont déployées :

- `public.notifications_clientes_lire(p_telephone, p_limite)` ;
- `public.notifications_clientes_marquer_lues(p_telephone, p_ids)`.

Elles valident le téléphone au format E.164, filtrent les notifications annulées et bornent la lecture à 100 éléments.

### Déclencheurs serveur

Les deux déclencheurs suivants sont déployés :

- `commande_historique_notification_cliente` sur `public.commande_historique` ;
- `rendez_vous_historique_notification_cliente` sur `public.rendez_vous_historique`.

Ils utilisent les événements métier déjà persistés et créent des notifications transactionnelles pour les événements actuellement disponibles : commande créée, confirmée, expédiée, livrée, annulée, expirée ou paiement enregistré ; rendez-vous créé, confirmé, annulé ou prestation terminée.

Les textes utilisent uniquement les informations présentes dans les tables. Aucun achat, rendez-vous ou comportement n'est inventé.

### Protections serveur

La fonction privée `private.creer_notification_cliente` applique :

- déduplication atomique par `cle_dedup` ;
- limite de 20 heures pour les catégories non transactionnelles ;
- abandon silencieux si la cliente est fusionnée ou si le téléphone n'est pas exploitable ;
- priorité distincte pour les notifications transactionnelles ;
- données métier complémentaires dans `donnees`.

Les notifications transactionnelles sont prioritaires et ne sont pas bloquées par la limite marketing de 20 heures.

### Centre client

Le centre client existant est conservé et complété :

- lecture des notifications persistantes par téléphone ;
- fusion avec les notifications calculées localement ;
- conservation du mode hors ligne et du `localStorage` ;
- écoute Realtime de `notifications_clientes` ;
- marquage local et serveur lors de la lecture ;
- filtrage par les préférences locales existantes.

## 3. Fichiers concernés

### Migration et tests SQL

- `supabase/migrations/20261210110000_notifications_clientes_intelligentes.sql`
- `supabase/tests/notifications_clientes_intelligentes.test.sql`

La migration a été appliquée avec succès au projet Supabase `jsaggenlgszbosgjymmz`. La vérification distante a confirmé la présence de la table, des RPC et des déclencheurs.

Le test SQL est transactionnel et se termine par `rollback`. Il couvre la déduplication, la limite de fréquence, la lecture RPC et le marquage comme lu. Il n'a pas été exécuté localement dans cette session, car aucun PostgreSQL local n'était disponible.

### Service serveur

- `src/services/notificationsCliente.service.ts`
- `src/services/notificationsCliente.service.test.ts`

Le service valide les réponses RPC avec Zod, convertit les types serveur vers les types d'affichage existants et expose l'écoute Realtime.

### Centre client

- `src/features/notifications/cliente/useNotificationsCliente.ts`
- `src/features/notifications/cliente/CentreCliente.tsx`
- `src/features/notifications/cliente/CentreCliente.test.tsx`
- `src/features/notifications/cliente/generer.ts` — moteur local existant, conservé
- `src/features/notifications/cliente/memoire.ts` — mémoire locale existante, conservée

### Infrastructure existante à réutiliser

- `src/features/push/push.ts`
- `src/services/push.service.ts`
- `public/sw-push.js`
- `supabase/functions/envoyer-campagnes/index.ts`
- `supabase/functions/envoyer-campagnes/logique.ts`
- `supabase/migrations/20261210090000_marketing_campagnes.sql`
- `supabase/migrations/20261112110000_notifications.sql`

## 4. Migrations Supabase

### Déjà existantes et à ne pas reconstruire

- `20261112110000_notifications.sql` : notifications équipe existantes ;
- `20261210090000_marketing_campagnes.sql` : campagnes marketing et infrastructure associée.

### Appliquée pendant ce chantier

- `20261210110000_notifications_clientes_intelligentes.sql` : noyau persistant transactionnel des notifications clientes.

La table Realtime `public.notifications_clientes` a également été ajoutée à la publication `supabase_realtime` lorsque la publication était disponible.

## 5. Validation effectuée

Validation locale finale :

- `npm run typecheck` : réussi ;
- `npm run lint` : réussi, zéro erreur ;
- `npm run format:check` : réussi ;
- `npm test` : 69 fichiers, 501 tests réussis ;
- `npm run build` : réussi ;
- `npm run check:secrets` : réussi, aucun secret détecté dans 801 fichiers ;
- `npm run check` : réussi.

Tests ciblés ajoutés et réussis :

- 3 tests du service persistant ;
- 1 test du centre client affichant et marquant une notification serveur ;
- tests existants du générateur local conservés et réussis.

Validation Supabase distante en lecture seule :

- table `notifications_clientes` trouvée ;
- RPC `notifications_clientes_lire` trouvée ;
- RPC `notifications_clientes_marquer_lues` trouvée ;
- déclencheur commande trouvé ;
- déclencheur rendez-vous trouvé ;
- zéro notification persistante existante au moment de la vérification.

Aucune fausse commande, aucun faux rendez-vous et aucune activité fictive n'ont été créés en production pour fabriquer une preuve d'envoi.

## 6. Point précis où reprendre

### Priorité 1 — finaliser l'envoi Web Push transactionnel persistant

Il faut maintenant relier les notifications présentes dans `public.notifications_clientes` au système Web Push existant, sans recréer le Push.

Étapes attendues :

1. réutiliser les abonnements existants de `abonnements_push_publics` et les fonctions/services Push existants ;
2. déterminer le lien autorisé entre le téléphone de la notification et l'abonnement Push public existant ;
3. respecter les autorisations navigateur, les désabonnements et les catégories choisies ;
4. envoyer les notifications transactionnelles de priorité haute avec une traçabilité d'envoi ;
5. gérer les erreurs, tentatives et abonnements expirés ;
6. ne déclarer le parcours opérationnel qu'après un test réel avec une donnée métier réellement créée, ou documenter explicitement l'absence de scénario réel disponible ;
7. ajouter les tests unitaires, Edge/fonctionnels et SQL nécessaires.

Le Service Worker `public/sw-push.js` et la logique de souscription doivent être inspectés avant toute modification. Ne pas remplacer le protocole ou créer un deuxième système Push.

### Priorité 2 — campagnes programmées

Après validation du Push transactionnel :

1. réutiliser `campagnes_marketing` et `envoyer-campagnes` ;
2. ajouter seulement les scénarios programmables manquants ;
3. rendre les horaires administrables ;
4. ajouter les modèles à variables dynamiques fondés uniquement sur les données disponibles ;
5. intégrer horaires silencieux, préférences, désabonnements, fréquence et statistiques ;
6. tester les campagnes sans dupliquer le moteur marketing existant.

## 7. Décisions techniques à respecter

- Les événements métier réels sont la source de vérité ; le navigateur ne doit pas inventer d'événement transactionnel.
- Les notifications serveur sont persistantes ; les notifications locales restent nécessaires pour le hors ligne et les signaux calculés sur l'appareil.
- Les liens métier utilisent les routes existantes : `/commande/:reference` et `/rendez-vous/:reference`.
- Les liens d'administration sont interdits dans les notifications clientes.
- Les notifications transactionnelles ont une priorité distincte des messages d'engagement ou marketing.
- La déduplication est assurée par une clé unique côté PostgreSQL, pas seulement par `localStorage`.
- Les catégories non transactionnelles sont limitées à une notification par cliente sur 20 heures dans le noyau actuel.
- Les campagnes marketing existantes ne doivent pas être réécrites.
- Le journal d'audit existant ne doit pas être reconstruit ni modifié pour ce chantier.
- Les modifications visuelles doivent rester minimales ; le centre client existant est la base à conserver.
- Ne pas régénérer ou remplacer massivement `src/types/database.ts` sans vérifier la sortie et le statut de la commande. La génération tentée durant la session est restée bloquée ; le fichier a été restauré depuis Git.

## 8. Configurations à vérifier pour la prochaine session

- accès au projet Supabase `jsaggenlgszbosgjymmz` ;
- publication Realtime active pour `notifications_clientes` ;
- secrets/configuration VAPID déjà utilisés par le Web Push existant ;
- fonction Edge `envoyer-campagnes` déployée et autorisée à réutiliser les abonnements existants ;
- présence des politiques et rôles existants pour l'administration des campagnes ;
- disponibilité d'une donnée métier réelle de test pour confirmer un déclencheur et un envoi Push ;
- exécution du test SQL transactionnel dans un environnement PostgreSQL/Supabase de test autorisé.

## 9. Ce qui n'est pas encore implémenté

- envoi Web Push transactionnel automatique à partir de `notifications_clientes` ;
- journal détaillé des tentatives d'envoi et des erreurs Push pour ce nouveau flux ;
- scénarios récurrents administrables ;
- horaires silencieux administrables ;
- modèles à variables administrables ;
- statistiques complètes d'envoi, livraison, ouverture et échec ;
- interface d'administration dédiée à ces nouveaux scénarios.

Ce document constitue le point de reprise. La prochaine session doit commencer par l'audit ciblé du flux Push existant et l'implémentation de son raccordement, pas par une reconstruction de l'infrastructure déjà présente.
