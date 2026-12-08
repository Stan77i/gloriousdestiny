# Glorious Destiny — état actuel et passation

**Date de reprise : 8 décembre 2026**  
**Branche de travail :** `reprise-phase-5-operations`  
**Base vérifiée :** `main` à `2db49f1` (`fix: update catalogue prices 2026-12`)  
**Dépôt :** `https://github.com/Stan77i/gloriousdestiny`

## Règles de reprise

`main` n’a pas été modifiée. Cette reprise n’a exécuté aucun push, déploiement, SQL ou changement de données Supabase. Une lecture seule du projet `jsaggenlgszbosgjymmz` montre toutefois que la migration distante `20261208111231` (`marketing_campagnes`) est déjà appliquée ; le fichier local conservé porte le nom `20261210090000_marketing_campagnes.sql`. Le travail reste local sur `reprise-phase-5-operations` jusqu’à revue explicite. Ne pas réinitialiser, forcer un push, supprimer une branche ou remplacer les travaux des autres chantiers.

Le lot 2.4 est déjà présent dans l’historique de `main` via le merge `6435b09`, avec le commit `543335b` comme parent historique. La référence `phase-5-5-operations` / `dc12559` n’existe pas dans le dépôt vérifié. Le véritable point de départ de cette reprise est donc `2db49f1`.

## Ce qui est réalisé dans cette reprise

- Stockage local natif IndexedDB avec repli mémoire pour les environnements sans IndexedDB.
- Séparation stricte par `compteId` pour le cache de lectures et la file d’opérations.
- Effacement ciblé du compte à la déconnexion via `viderCompte`; le cache local ne constitue jamais une autorité d’accès.
- File d’opérations avec les statuts `en_attente`, `en_cours`, `confirmee`, `refusee` et `a_reessayer`.
- Synchronisation séquentielle, arrêt/reprise sur erreur réseau, et confirmation uniquement après la réponse de l’exécuteur serveur.
- Verrou par `compteId` : deux déclencheurs simultanés ne peuvent pas synchroniser le même compte en double.
- Déclencheurs de synchronisation sur `online`, `focus` et intervalle de deux minutes.
- Persistance/restauration du cache TanStack Query sur une liste blanche de données non sensibles.
- Restauration de toutes les clés autorisées, y compris les clés admin imbriquées, avec expiration locale de 24 heures et nettoyage des entrées périmées.
- Service Dépenses en ligne ou hors ligne, réutilisant les catégories, modes de paiement et la RPC existante `enregistrer_depense`.
- Réceptions fournisseur en ligne ou hors ligne via `receptionner`, avec `cle_idempotence` et reprise par exécuteur enregistré.
- Versements en ligne ou hors ligne via `ajouter_paiement`, avec `cle_idempotence` et reprise par exécuteur enregistré.
- Déconnexion sans perte silencieuse : `viderCacheCompte` efface les lectures du compte mais conserve ses opérations non confirmées.
- Écran `/admin/depenses`, protégé par `depenses.enregistrer`, avec montant, catégorie, date, mode et description facultative.
- Écran `/admin/synchronisation`, protégé par l’accès personnel, permettant de visualiser les opérations non confirmées et de relancer la synchronisation.
- Déduplication possible d’une dépense par réutilisation de sa clé d’idempotence; la clé doit être conservée par le client appelant en cas de nouvelle tentative.
- Les tutoriels contextuels et les notifications équipe/cliente existaient déjà dans l’historique repris; ils ont été inspectés et ne sont pas recréés. Leur état détaillé est résumé dans `docs/REPRISE_PROJET.md` et les rapports de chantier.
- Le schéma marketing est effectivement présent dans Supabase avec RLS activé, les contraintes de consentement et les RPC de ciblage/réservation attendues. Il n’y a cependant aucune fonction Edge déployée, aucune planification visible dans le dépôt activée et aucune ligne dans `marketing_moteur`; le Push marketing n’est donc pas opérationnel côté serveur.

## Ce qui reste incomplet ou non validé

- Les ventes comptoir, sorties de stock et rendez-vous ne sont pas branchés à la file hors ligne. Leurs contrats d’idempotence et leurs effets métier doivent être vérifiés avant toute mise en file. Les versements fournisseurs sont, eux, couverts par `ajouter_paiement`.
- Le parcours navigateur réel de `/admin/depenses` n’a pas été déclaré terminé : les tests automatisés couvrent les fonctions et la compilation, mais une vérification manuelle avec un compte de test reste nécessaire.
- Le service worker `public/sw.js` précache surtout la coquille et les assets. Les écrans admin et les données métier ne sont pas rendus entièrement disponibles hors ligne par le service worker; le cache IndexedDB est la brique actuellement utilisée pour les lectures autorisées.
- La restauration du cache reste volontairement limitée aux clés blanches connues. Toute nouvelle requête admin doit être ajoutée explicitement après vérification de son caractère non sensible; il ne faut pas restaurer des droits, profils ou données privées par défaut.
- La durée de cache est actuellement uniforme à 24 heures; une durée métier différente par type de donnée pourra être étudiée si nécessaire. La file d’opérations, elle, doit rester conservée jusqu’à confirmation ou décision explicite de rejet.
- Les tests SQL locaux peuvent être lancés si l’outillage et une base locale sont disponibles; les vérifications Supabase de cette reprise sont restées strictement en lecture seule.

## Adaptations nécessaires avant ventes et rendez-vous hors ligne

Avant d’ajouter un exécuteur `vente`, il faut confirmer que l’API serveur accepte une `cle_idempotence` unique et retourne le résultat de la vente existante lorsqu’une même clé est rejouée. La transaction doit englober la vente, les lignes, le paiement éventuel et le mouvement de stock; une seconde exécution ne doit ni recréer la vente ni décrémenter le stock deux fois. Les conflits de stock doivent produire un refus métier explicite et non une nouvelle tentative infinie. L’annulation et le retour doivent avoir leurs propres clés et opérations inverses.

Avant d’ajouter un exécuteur `rendez-vous`, il faut confirmer une clé d’idempotence unique sur la demande de création/modification, une réponse déterministe en cas de rejeu et une validation serveur des créneaux au moment de la synchronisation. Un créneau devenu indisponible doit rester `refusee` avec motif lisible; les modifications et annulations doivent être des opérations distinctes et ordonnées. Aucune migration n’a été créée pour ces domaines.

Pour chaque nouveau domaine, il faudra aussi définir la politique de conflit, le payload minimal non sensible, l’ordre entre opérations dépendantes et l’affichage d’une dernière actualisation sans laisser le cache contourner `RequireStaff` ou les RLS Supabase.

## Vérifications effectuées

Le check complet est vert : 482 tests dans 63 fichiers, typecheck, lint, formatage, build et contrôle des secrets. Les tests ciblés hors ligne passent : 10 tests dans 5 fichiers (`persistance`, `synchronisation`, dépenses, réceptions, versements). Les tests ciblés tutoriels/notifications passent (64/64). Les avertissements jsdom connus (`scrollTo`, `scrollBy`, canvas, `act`, `HydrateFallback`) et l’avertissement de taille de chunk Vite ne sont pas des échecs.

Le contrôle ciblé des routes et de l’écran d’erreur passe également : 49 tests. Les avertissements jsdom connus (`scrollTo`, `scrollBy`, canvas, `act`, `HydrateFallback`) ne sont pas des échecs. Relancer `npm run -s check` après le dernier formatage avant tout commit final; le dernier passage complet avait encore révélé des échecs de tests de navigation causés par une entrée ajoutée dans une barre partagée, entrée retirée depuis.

### Vérification navigateur du 8 décembre 2026

Le serveur Vite local a été ouvert dans le navigateur sandbox avec une configuration publique de test non persistée. Les routes `/admin/depenses` et `/admin/synchronisation` redirigent toutes deux vers `/connexion` sans session, ce qui confirme la protection de l’espace admin dans ce parcours. Le formulaire de connexion et la vitrine se rendent correctement après fourniture des variables publiques de test.

Aucun compte autorisé ni environnement Supabase de test connecté n’était disponible. L’enregistrement d’une dépense, la mise en file réelle depuis l’interface, la synchronisation serveur, les droits par rôle dans un écran authentifié et le centre de notifications après connexion n’ont donc pas pu être vérifiés dans le navigateur. Aucun résultat n’est extrapolé à partir de cette absence d’accès. Le domaine de transfert Vite et le fichier `.env.local` de test ont été supprimés après la vérification.

Commandes de référence :

```bash
npm ci
npm run -s check
npm test -- --run src/features/horsligne/synchronisation.test.ts src/services/depenses.service.test.ts
npm run test:db # seulement si une base locale est explicitement disponible
```

## Fichiers principaux

- `src/features/horsligne/stockage.ts` : IndexedDB/repli mémoire, cache et file.
- `src/features/horsligne/synchronisation.ts` : exécuteurs et synchronisation séquentielle.
- `src/features/horsligne/persistance.ts` : cache TanStack Query persistant.
- `src/app/providers/Fournisseurs.tsx` : branchement du cache et des déclencheurs au cycle de session.
- `src/services/depenses.service.ts` : enregistrement Dépenses en ligne/hors ligne.
- `src/pages/admin/PageAdminDepenses.tsx` : saisie Dépenses.
- `src/pages/admin/PageAdminSynchronisation.tsx` : suivi manuel des opérations.
- `src/app/router/routes.tsx` : routes admin protégées.
- `public/sw.js` : service worker manuel, encore limité pour l’admin hors ligne.

## Instructions pour l’IA suivante

1. Vérifier `git status --short --branch` et rester sur `reprise-phase-5-operations`.
2. Relire ce document, `docs/PWA.md`, `docs/SECURITE_AUTH.md` et les contrats des RPC avant toute extension.
3. Exécuter le check complet et inspecter tout échec réel avant de modifier le code.
4. Ne pas toucher à Supabase distant, ne pas appliquer de migration et ne rien pousser sans autorisation.
5. Pour ventes/rendez-vous, produire d’abord une analyse des contrats et tests d’idempotence; ne pas les déclarer hors ligne sur la seule base du moteur générique.
6. Conserver les commits locaux cohérents et documenter chaque limite non vérifiée.
