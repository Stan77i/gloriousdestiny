# Rapport — fonctionnement hors connexion

**Date :** 8 décembre 2026
**Branche :** `reprise-phase-5-operations`

## Réalisé

- Conservation des opérations non confirmées à la déconnexion : `viderCacheCompte` efface les lectures du compte mais laisse la file d’opérations intacte.
- Verrou par compte dans `synchroniserCompte` pour empêcher deux reprises concurrentes de traiter la même opération.
- Mise en file des réceptions fournisseur via `receptionner` avec `cle_idempotence` et exécuteur de reprise.
- Mise en file des versements via `ajouter_paiement` avec `cle_idempotence` et exécuteur de reprise.
- Messages des modales et du bandeau ajustés pour distinguer les domaines pris en charge des commandes/rendez-vous qui restent en ligne uniquement.
- Documentation PWA et passations mises à jour.

## Vérifications

- Typecheck : réussi.
- Tests ciblés hors ligne : **10/10** dans 5 fichiers.
- Les tests couvrent la persistance d’une opération après effacement du cache, le verrou de synchronisation, les dépenses, les réceptions et les versements.
- Le check complet est vert : 63 fichiers et 482 tests, typecheck, lint, formatage, build et contrôle des secrets.
- Aucun compte de test authentifié n’étant disponible, aucun parcours navigateur connecté ni synchronisation réelle contre Supabase n’est déclaré validé.

## Limites conservées

Les ventes, commandes, sorties de stock et rendez-vous ne sont pas mis en file hors ligne : leur idempotence serveur et leurs politiques de conflit n’ont pas été démontrées dans ce chantier. Aucun changement Supabase, aucune migration, aucun déploiement et aucun push GitHub n’ont été effectués.
