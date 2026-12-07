# Chantier tutoriels et notifications : rapport de l'étape 2

Branche : `feature/tutoriels-notifications` (locale, non poussée).
Date : 7 décembre 2026.

Rien n'a été poussé sur GitHub, fusionné ni déployé. Aucune migration n'a été appliquée sur
Supabase distant et la production n'a pas été modifiée.

## 1. Fonctionnalités terminées

### Lot A : visites guidées

Une visite guidée existe désormais pour chacun des écrans suivants.

| Écran                  | Visite                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| Tableau de bord        | Visite générale de l'espace équipe : menu, notifications, thème, puis les panneaux de l'Aperçu |
| Produits et stock      | `admin-stock`                                                                                  |
| Inventaire d'ouverture | `admin-inventaire`                                                                             |
| Statistiques           | `admin-analyse`                                                                                |
| Commandes et paiements | `admin-commandes`, plus `admin-commande` pour le détail d'une commande                         |
| Catalogue              | `admin-catalogue`                                                                              |
| Marketing              | `admin-marketing` (nouvelle)                                                                   |

Aucune étape n'a été inventée pour la vente au comptoir, la caisse, les dépenses ou le personnel.
Ces écrans n'existent pas encore.

Problèmes repérés à l'écran, puis corrigés :

- **Étape « Aperçu »** : elle visait le logo au lieu de l'entrée « Aperçu » du menu.
- **Grands panneaux sur mobile** : la bulle les recouvrait. Elle se place maintenant en bas de
  l'écran et la page défile pour montrer le haut du panneau.
- **Bulle hors de l'écran** : la cause était le bouton « ? », qui faisait déborder l'en-tête
  mobile de 10 px. Sur mobile, ce bouton flotte maintenant au-dessus de la barre d'onglets.
  L'en-tête ne déborde plus entre 360 et 1024 px.
- **Cible cachée** par la barre d'onglets du bas : la place de cette barre est maintenant
  réservée.
- **Visite proposée trop tôt**, avant le chargement des données : elle est retentée après 1,5 s,
  4 s et 8 s.

### Lot B : page `/admin/marketing`

**Liste des campagnes.** Pour chaque campagne :

- le nom et le titre ;
- le statut (brouillon, programmée, envoyée ou annulée) ;
- la date de création et la date d'envoi ;
- le nombre réel de destinataires ;
- les résultats réels.

Un filtre par statut permet de trier la liste.

**Création et modification.**

- Titre limité à 60 caractères et message à 180, avec un compteur pour chacun.
- Image facultative, choisie parmi les images déjà publiées dans Contenus.
- Page ouverte au toucher : une page du site public ou une fiche produit.
- Catégorie : Nouveautés, Offres, Salon et rendez-vous, ou Conseils.
- Audience : les abonnées, ou l'équipe avec un choix de rôles.
- Aperçu sur téléphone.

**Gestion d'une campagne.**

- Enregistrer en brouillon.
- Programmer l'envoi :
  - entre 8 h et 21 h, à l'heure de Douala ;
  - au moins 5 minutes et au plus 60 jours à l'avance ;
  - au moins 20 h entre deux campagnes de la même audience.
- Remettre en brouillon, tant que l'envoi n'a pas commencé.
- Annuler, avec une confirmation.
- Consulter une campagne passée.

**Audience.** Le nombre affiché est calculé par la base. Seuls les appareils qui ont donné leur
accord pour la catégorie sont comptés ; rien n'est estimé. Pour annoncer un nouveau produit,
choisir la catégorie « Nouveautés » et sa fiche comme page de destination.

**Sécurité.**

- La page est réservée à la propriétaire et à l'administration, à l'écran comme dans la base.
- La sécurité de la base (RLS) est respectée.
- La clé VAPID privée ne quitte jamais le serveur.
- Aucun envoi réel n'est fait.

**Affichage de l'état d'envoi.** Un bandeau « Envoi Push non activé » reste affiché tant que la
fonction serveur n'est pas en service. Si la migration n'est pas appliquée, la page affiche
« Module marketing non installé » et le bouton de création est désactivé.

Une entrée « Marketing » a été ajoutée au menu de l'espace équipe, dans un commit séparé. C'est la
seule modification de `LayoutAdmin.tsx` dans cette étape : sans elle, la page n'est pas
accessible.

## 2. Fonctionnalités testées

| Vérification                                                            | Résultat                                        |
| ----------------------------------------------------------------------- | ----------------------------------------------- |
| `npm run -s check` : typage, lint, format, tests, build, secrets        | Réussi                                          |
| Tests unitaires et de composants                                        | 302 sur 302 réussis                             |
| Tests de la page marketing                                              | 8 nouveaux tests réussis                        |
| Tests d'accès à `/admin/marketing`                                      | 2 nouveaux tests réussis                        |
| Tests SQL locaux (`scripts/test-db.sh`)                                 | Tous réussis, marketing compris                 |
| Retour arrière (`scripts/test-rollback.sh` et test propre au marketing) | Réussis ; schéma identique après retour arrière |
| Fonction serveur : typage, lint, tests                                  | Réussis (6 tests)                               |

Les 8 tests de la page marketing couvrent :

- l'affichage de la liste ;
- le filtre par statut ;
- le retour en brouillon ;
- l'annulation, qui demande une confirmation ;
- l'absence d'actions sur une campagne envoyée ;
- la création d'une campagne ;
- le refus d'un formulaire incomplet ;
- le refus d'une heure d'envoi de nuit.

Les 2 tests d'accès vérifient que la page est refusée au rôle « ventes » et ouverte à la
propriétaire avant l'installation du module.

Note : un ancien test, `src/pages/errors/PageErreurRoute.test.tsx`, échoue de temps en temps,
indépendamment de ce chantier. Il a réussi lors de la dernière exécution.

## 3. Résultats visuels sur mobile et ordinateur

Les vérifications ont été faites dans le navigateur à 390 px et 1440 px. La session de test
existe uniquement dans les scripts de vérification : le code de l'application ne contient aucun
contournement de la connexion. Les données de démonstration sont fournies par interception
réseau ; le vrai projet Supabase n'est jamais appelé.

- **Page marketing** : liste, formulaire, aperçu, programmation, fiche, confirmation
  d'annulation et état « non installé ». Aucun débordement horizontal et aucune erreur
  JavaScript.
- **Visite marketing** : les 6 étapes se déroulent sans bulle hors de l'écran et la visite se
  ferme correctement, aux deux largeurs.
- **Visites du Lot A** : Tableau de bord (19 étapes sur ordinateur, 16 sur mobile), stock,
  inventaire, statistiques, commandes et catalogue. Toutes se ferment correctement.
- **Détail d'une commande** : sa visite n'a pas été vérifiée à l'écran, faute de données de test.
- **Panneau « Où en est la boutique » sur mobile** : la bulle le recouvre volontairement. Le
  panneau est plus haut que l'écran, donc la bulle reste en bas.

## 4. Fonction serveur : préparée, non déployée

Elle se trouve dans `supabase/functions/envoyer-campagnes/`. Elle n'a jamais été déployée ni
exécutée sous Deno ; seules ses fonctions de logique sont testées.

| Point               | Comportement                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| Appel               | POST uniquement, avec un secret partagé comparé de façon sûre                                               |
| Validation          | Campagne relue et vérifiée avant tout envoi                                                                 |
| Accord              | Seuls les appareils qui ont accepté la catégorie sont visés                                                 |
| Ciblage             | Abonnées, ou équipe active avec alerte du navigateur activée, filtrée par rôle                              |
| Doublons            | Envois réservés un par un ; un envoi bloqué depuis plus de 10 minutes est repris                            |
| Erreurs             | 3 tentatives au plus ; chaque échec est enregistré                                                          |
| Abonnements expirés | Réponses 404 ou 410 : l'abonnement est révoqué                                                              |
| Comptage            | Seule une réponse 201 du service Push compte comme envoyée                                                  |
| Abus                | Au plus un message par appareil toutes les 20 h ; au moins 20 h entre deux campagnes de la même audience    |
| Secrets             | Lus côté serveur uniquement ; rien n'est envoyé si l'interrupteur `MARKETING_ENVOI_ACTIF` ne vaut pas `oui` |

## 5. Points restant à connecter

1. Appliquer la migration `20261210090000_marketing_campagnes.sql`, puis régénérer
   `src/types/database.ts`.
2. Créer les clés VAPID, enregistrer la clé privée comme secret de la fonction, déployer la
   fonction et la planifier.
3. Afficher les notifications Push dans `public/sw.js` (non modifié pendant cette étape, comme
   demandé).
4. Sur le site public, recueillir l'accord des visiteuses par catégorie, avec
   `abonner_push_public` et `desabonner_push_public`.

### Contrôles de cohérence (mission 4)

- **Date de la migration** : renommée de `20261220…` en `20261210090000`, juste après la plus
  récente du dépôt (`20261209090000`).
- **Lots 5.1 à 5.5** : aucune trace dans le dépôt, donc aucune dépendance.
- **Centre de notifications** : l'audience « équipe » reprend les réglages existants
  (`preferences_notifications.push_actif` et `abonnements_push`).
- **Routes et composants partagés** : une route `marketing` a été ajoutée sous `/admin`. Le
  fichier de configuration `setup.ts` des tests et les composants communs n'ont pas été modifiés.

## 6. Fichiers modifiés pendant l'étape 2

- `src/features/aide/` : moteur, bouton « Visite guidée », visites et leurs tests.
- `src/features/marketing/` : `ApercuNotification`, `FormulaireCampagne`, `ModaleProgrammation`,
  `requetes`.
- `src/pages/admin/PageAdminMarketing.tsx` et son test.
- `src/domain/marketing.ts` et son test, `src/services/marketing.service.ts`.
- `src/app/router/routes.tsx` et son test.
- `src/layouts/LayoutAdmin.tsx` : entrée de menu Marketing uniquement.
- `supabase/migrations/20261210090000_marketing_campagnes.sql`,
  `supabase/rollback/20261210090000_marketing_campagnes.down.sql`,
  `supabase/tests/marketing.test.sql`.
- `supabase/functions/envoyer-campagnes/` : `index.ts`, `logique.ts`, `logique.test.ts`,
  `README.md`, `tsconfig.json`, `deno-types.d.ts`.

## 7. Commits locaux et branche active

Branche active : `feature/tutoriels-notifications`, sans aucune modification en attente. Elle
n'existe pas encore sur GitHub.

| Commit    | Contenu                                                  |
| --------- | -------------------------------------------------------- |
| `f990db6` | Entrée Marketing dans le menu de l'espace équipe         |
| `601e165` | Page `/admin/marketing` et sa visite guidée              |
| `b5657c1` | Modèle de données marketing et fonction serveur préparée |
| `06335b2` | Visites des pages et corrections visuelles               |
| `c06d8f4` | Rapport de l'étape 1                                     |
| `11d8a3f` | Architecture marketing locale                            |
| `4697072` | Bouton « Visite guidée »                                 |
| `9b5c604` | Moteur de visite guidée                                  |
