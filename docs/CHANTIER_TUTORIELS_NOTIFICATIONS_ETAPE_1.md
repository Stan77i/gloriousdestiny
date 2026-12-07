# Chantier parallèle tutoriels & notifications — étape 1

Date : 7 décembre 2026
Branche : `feature/tutoriels-notifications` (locale, **non poussée**)

## 1. Point de départ

| Élément           | Valeur                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Dépôt             | `Stan77i/gloriousdestiny`                                                                                                 |
| Branche de départ | `main`, propre, aucune modification en cours                                                                              |
| Commit de départ  | `531d898` (« Reste à encaisser harmonisé… »), identique à `origin/main`                                                   |
| Point d'attention | `main` contient déjà `20261209090000_caisse_prix_statistiques.sql`, marquée « préparée, non appliquée » (non touchée ici) |

## 2. Isolation

- Branche `feature/tutoriels-notifications` créée depuis `main`.
- Aucun worktree nécessaire : le dépôt était propre.
- Aucune autre branche modifiée, rien de supprimé, aucun reset.
- Aucun push, aucune fusion, aucun déploiement, aucune migration appliquée à Supabase distant.

## 3. Lots 5.1 à 5.5

Introuvables : aucune branche distante, aucun message de commit ni aucun document du dépôt ne les mentionne.
Branches existantes : `lot-2-0-encaissements`, `lot-2-1-1-vercel-routes`, `lot-2-1-inventaire-ouverture`,
`lot-2-x-sql-caisse-statistiques`, `phase-1-fondation-commerciale` (toutes déjà dans `main`) et
`lumiere-produits` (1 commit hors de `main`).
S'ils sont en cours dans d'autres sessions, ils n'ont pas encore été poussés.

## 4. Commits de la branche

| Commit    | Contenu                                                                            |
| --------- | ---------------------------------------------------------------------------------- |
| `9b5c604` | Lot A : moteur de visite guidée réutilisable et première visite de l'espace équipe |
| `4697072` | Lot A : bouton « Visite guidée » dans la barre de l'espace équipe (LayoutAdmin)    |
| `11d8a3f` | Lot B : architecture marketing locale (migration préparée, non appliquée)          |

## 5. Lot A — aide contextuelle et visite guidée

Fichiers (tous nouveaux sauf LayoutAdmin) :

- `src/features/aide/types.ts` — étapes, visites, progression.
- `src/features/aide/moteur.ts` — filtrage des étapes, choix de la cible, position de la bulle.
- `src/features/aide/progression.ts` — mémoire locale par personne (`gd-visites:<id du compte>`).
- `src/features/aide/VisiteGuidee.tsx` — calque de mise en lumière et bulle.
- `src/features/aide/BoutonVisite.tsx` — bouton « ? » et proposition automatique à la première venue.
- `src/features/aide/visites/visiteAdmin.ts` — première visite de l'espace équipe.
- Tests : `moteur.test.ts`, `progression.test.ts`, `BoutonVisite.test.tsx`.
- `src/layouts/LayoutAdmin.tsx` — un import et une ligne.

Fonctionnement :

- Une étape n'apparaît que si le rôle y a accès **et** si l'élément visé est affiché à l'écran :
  la visite ne montre jamais une fonction absente ou interdite.
- Les cibles sont les éléments existants (liens du menu, boutons de la barre du haut) : aucun
  attribut ajouté dans les fichiers partagés.
- Progression propre à chaque personne, sur l'appareil ; rien n'est envoyé au serveur.
- Proposée une seule fois d'elle-même ; ensuite uniquement via le bouton « ? ». Une nouvelle
  version de la visite la repropose.
- Règle de l'antagoniste : le bouton « ? » ouvre, la croix de la bulle ferme.
- Clavier : flèches pour naviguer, Échap pour fermer. Animations coupées si l'appareil demande
  un mouvement réduit.

## 6. Lot B — notifications et marketing

Existant (non refait) : centre de notifications de l'équipe (`CentreEquipe.tsx`) avec préférences,
notifications des clientes sur l'appareil, alertes « Prévenez-moi », tables `abonnements_push` et
`preferences_notifications`.

Ajouté :

- `supabase/migrations/20261220090000_marketing_campagnes.sql` (+ `supabase/rollback/…down.sql`)
  - `abonnements_push_publics` : visiteuses sans compte, consentement obligatoire, désabonnement
    par le même appareil, aucune donnée personnelle.
  - `campagnes_marketing` : brouillon → programmée ↔ brouillon, annulée ; jamais supprimée ;
    lien uniquement vers une page publique du site.
  - `envois_campagne` : « envoyé » **seulement** avec un code 201 du service push ; 404/410 →
    abonnement expiré et révoqué automatiquement.
  - Accès réservé à la propriétaire et à l'administration (`private.a_role(array[])`) ; écritures
    d'envoi réservées au serveur (`service_role`).
- `supabase/tests/marketing.test.sql` — consentement, rôles, gestes inverses, statut 201, expiration.
- `src/domain/marketing.ts` (+ tests) — validation, gestes permis, bilan en chiffres réels.
- `src/services/marketing.service.ts` — appels aux fonctions ; ils échouent franchement tant que la
  migration n'est pas appliquée. Rien n'est simulé.

Aucune notification ne part aujourd'hui : il manque la fonction serveur d'envoi (clé VAPID privée
côté serveur), qui n'est ni écrite ni déployée.

## 7. Vérifications

| Vérification                     | Résultat                                                      |
| -------------------------------- | ------------------------------------------------------------- |
| `npm run check`                  | OK : 273 tests, types, lint, format, build, aucun secret      |
| `bash scripts/test-db.sh`        | OK sur PostgreSQL 16 local jetable, dont `marketing.test.sql` |
| Défaut trouvé par les tests SQL  | Annulation d'une campagne programmée bloquée — corrigé        |
| Contrôle visuel 390 px / 1440 px | **Non fait** : l'espace équipe exige une connexion            |

## 8. Conflits et risques d'intégration

- `LayoutAdmin.tsx` : seule modification d'un fichier partagé, isolée dans le commit `4697072`.
- Non touchés : `public/sw.js`, authentification, synchronisation, `private.peut()`,
  `src/domain/roles.ts`, `src/test/setup.ts`.
- Pas de nouvelle permission `marketing.envoyer` : l'ajouter imposerait de modifier `private.peut()`
  et `roles.ts`, partagés avec les autres lots.
- Ordre des migrations : `20261220090000` à vérifier avant fusion si un autre lot ajoute une
  migration plus tardive.
- `src/types/database.ts` : à régénérer après application de la migration (le service marketing
  appelle les fonctions sans typage généré en attendant).
- Test instable préexistant : `src/pages/errors/PageErreurRoute.test.tsx` échoue parfois, même seul,
  sans lien avec ce chantier.
- `CLAUDE.md` demande de pousser sur `main` ; la consigne de ce chantier l'interdit, elle a été suivie.

## 9. Prochaines actions

1. Contrôler la visite dans un navigateur (390 px et 1440 px) avec une session simulée.
2. Page `/admin/marketing` : liste, création, programmation ↔ retour en brouillon, annulation,
   audience réelle, message clair tant que l'envoi n'est pas activé.
3. Fonction serveur d'envoi préparée en local dans `supabase/functions/`, sans déploiement.
4. Inscription des visiteuses aux nouveautés (consentement au bon moment, désabonnement) — touchera
   `public/sw.js` pour recevoir le push : à coordonner avec les autres chantiers.
