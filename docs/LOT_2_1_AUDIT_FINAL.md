# Glorious Destiny — Lot 2.1 : audit final avant mise en production

Date : 7 décembre 2026.

Périmètre :

- branche locale `lot-2-1-inventaire-ouverture`, partie de `main` = `6226cac` (lot 2.0, en production) ;
- rien n'est commité ;
- production `jsaggenlgszbosgjymmz` consultée **en lecture seule** : aucune migration appliquée, aucun stock touché, aucune commande créée, aucun inventaire déclenché.

## Verdict

**La migration peut être appliquée.** Aucune anomalie bloquante.

- Une correction était recommandée (A1, notification des clientes en attente). Elle a été validée et intégrée le 7 décembre 2026 : voir `LOT_2_1_CORRECTION_A1_RAPPORT.md`.
- La base de production est **identique** à celle sur laquelle la migration a été testée, pour tout ce dont elle dépend.
- Tous les contrôles automatiques passent.

---

## 1. Anomalies relevées

| N°  | Gravité                    | Constat                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Moyenne, **corrigée**      | **Clientes en attente d'un article : pas de notification de retour en stock.** Pendant la séance, un article non compté affiche « Épuisé » : une cliente peut donc demander à être prévenue (`demander_alerte_retour_stock`). Quand l'article est compté, la notification « retour en stock » n'est pas envoyée à l'équipe ventes, comme demandé pour les saisies d'inventaire. Résultat : l'équipe n'est pas avertie que des clientes attendent. Rien n'est perdu : l'équipe a déjà reçu « Demande de retour en stock » au moment de la demande, et la cliente apparaît dans la liste « à prévenir » (`alertes_a_prevenir`) dès que l'article est compté. Relevé en production : 0 demande en attente aujourd'hui. |
| A2  | Faible                     | **Types TypeScript écrits à la main** pour les 8 nouvelles fonctions (`src/types/database.ts`). Ils sont cohérents avec la migration, et chaque réponse est de toute façon validée par Zod. Il faut les régénérer depuis la production **après** l'application.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A3  | Aucune (explication)       | Les empreintes de 4 fonctions différaient entre la production et la base de test : `appliquer_mouvement_stock`, `ajuster_stock`, `creer_commande`, `creer_produit`. Cause : la production a enregistré ces fonctions **sans leurs commentaires `--`**. Une fois les commentaires retirés, les empreintes sont identiques (voir § 3).                                                                                                                                                                                                                                                                                                                                                                                |
| A4  | Préexistante, hors lot 2.1 | La protection contre les mots de passe divulgués est désactivée (Supabase Auth). À activer dans le tableau de bord : Authentication → Sign In / Providers → Password.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A5  | Préexistante, sans effet   | Le rôle `anon` a les droits `TRUNCATE`, `TRIGGER` et `REFERENCES` sur la vue `vue_stock`. Une vue ne peut pas être vidée et les données restent inaccessibles : ces droits n'ont aucun effet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

Aucune autre anomalie : rien sur les droits, le stock, les commandes, la publication ou le retour arrière.

---

## 2. Corrections nécessaires

**Avant la mise en production : aucune correction obligatoire.**

**Recommandée (A1), environ 10 lignes SQL dans la migration encore non appliquée :**

- dans `saisir_inventaire_ouverture`, quand la quantité comptée est supérieure à 0 et qu'il existe des demandes de retour en stock non traitées, créer la notification « retour en stock » existante (`private.notifier`, type `retour_stock`, rôle `ventes`) ;
- utiliser la même clé de dédoublonnage que le déclencheur, pour éviter tout doublon ;
- les autres saisies restent silencieuses, comme demandé ;
- ajouter le test correspondant dans `supabase/tests/inventaire_ouverture.test.sql`.

**Mise à jour du 7 décembre 2026 :** correction A1 autorisée et faite en local, sans mise en production. Les 3 contrôles sont passés. Le détail se trouve dans `LOT_2_1_CORRECTION_A1_RAPPORT.md`.

**Après la mise en production :**

- régénérer les types (A2) ;
- activer la protection des mots de passe (A4, hors lot).

---

## 3. Résultats de l'audit

### 3.1 Sécurité

**Droits réels par rôle**

| Fonction (nouvelle)                               | Visiteur (`anon`) | Personnel (`authenticated`) | Contrôle interne                                   |
| ------------------------------------------------- | ----------------- | --------------------------- | -------------------------------------------------- |
| `inventaire_en_cours()`                           | oui               | oui                         | aucun : renvoie seulement vrai ou faux             |
| `inventaire_ouverture_a_compter()`                | non               | oui                         | `est_staff()`                                      |
| `inventaire_ouverture()`                          | non               | oui                         | propriétaire et administration                     |
| `ouvrir_…`, `saisir_…`, `cloturer_…`, `rouvrir_…` | non               | oui                         | propriétaire et administration (`a_role(array[])`) |
| `private.proteger_inventaire_ouverture()`         | non               | non                         | déclencheur seulement                              |

Accès aux nouvelles tables :

- `revoke all` pour `anon` et `authenticated`, puis lecture seule pour le personnel ;
- RLS activé, lecture réservée à la propriétaire et à l'administration ;
- aucune écriture directe possible.

En production, les privilèges par défaut du schéma `public` réduisent déjà `anon` et `authenticated` à `TRUNCATE`, `TRIGGER` et `REFERENCES` sur toute nouvelle table. La migration les retire explicitement.

Déclencheur `ensure_rls` présent en production : il active RLS sur toute nouvelle table. C'est sans conflit, la migration le fait aussi.

**Protection SQL du stock hors inventaire**

- `private.appliquer_mouvement_stock` est le **seul** `update public.stocks` de toutes les migrations. Ni `anon` ni `authenticated` n'ont le droit `UPDATE` sur `stocks` (vérifié en production).
- Le déclencheur `BEFORE UPDATE` couvre donc chaque chemin : écran Stock, réception, perte, vente en boutique, commande, retour, annulation, et la tâche planifiée d'expiration.
- Testé : refus pour le rôle stock, pour la propriétaire, pour une vente, et aucun mouvement créé.

**Drapeau `gd.inventaire_ouverture`**

- Il n'est posé que par `ouvrir_…` et `saisir_…`, limité à la transaction (`set_config(…, true)`), puis retiré.
- Aucune fonction de production n'utilise `set_config` aujourd'hui.
- Aucune fonction exposée n'exécute de SQL fourni par l'utilisateur. Seule exception : `rls_auto_enable`, fonction de plateforme, non exécutable par `anon`.
- PostgREST ne permet pas de poser une variable arbitraire. `authenticator` n'a aucun réglage `gd.*`.

**Concurrence**

- `ouvrir` verrouille toutes les lignes de stock **dans l'ordre `variante_id`**.
- `creer_commande` et `enregistrer_vente` réservent aussi dans un ordre stable (`order by` identifiant de variante). Il n'y a donc pas d'interblocage structurel.
- Dans le pire cas (verrou, ou attente au-delà de `lock_timeout = 8 s` en production), PostgreSQL annule proprement **une** des deux transactions : aucune donnée partielle.
- 8 courses testées, toutes passées, dont :
  - ouverture contre commande ;
  - deux ouvertures simultanées : une seule séance, aucune double remise à zéro ;
  - saisie contre commande, dans les deux ordres.

**Cohérence réservations et physique**

- Ouverture refusée s'il existe une réservation, une commande nouvelle ou confirmée, ou du stock hors de l'emplacement principal.
- Saisie refusée sous le stock réservé (`SOUS_RESERVE`).
- Nouvelle saisie refusée si l'article a bougé depuis son comptage (`MOUVEMENTS_POSTERIEURS`).
- Tâche planifiée `gd-expirer-commandes` (toutes les 15 min) : elle ne libère que des réservations. Or seuls les articles **comptés** peuvent en avoir pendant la séance. Elle ne peut donc ni échouer, ni contourner la protection.
- Tâche `gd-notifications` (toutes les heures) : elle ne lit ni n'écrit le stock.

**Exposition publique**

- Seule `inventaire_en_cours()` (vrai ou faux) est ajoutée aux fonctions accessibles aux visiteurs.
- Aucune quantité, aucun coût, aucun nom de personne n'est exposé.

**Alertes de sécurité Supabase (avant la migration)**

- 15 avertissements « fonction SECURITY DEFINER exécutable par `anon` » et 73 « par `authenticated` » : conception voulue, chaque fonction contrôle le rôle en interne.
- La migration ajoutera 1 et 6 avertissements du même type, attendus.
- 1 avertissement préexistant (A4).

### 3.2 Commercial

- **Parcours d'achat inchangé.** Aucun fichier du panier, de la commande, de WhatsApp ou du catalogue n'est modifié (liste des fichiers au § 4). La migration ne redéfinit aucune fonction existante : elle ne touche ni à WhatsApp, ni aux prix, ni aux prestations, ni aux paiements. `creer_commande` a la même empreinte en local et en production.
- **Toutes les commandes passent par WhatsApp. Aucun paiement en ligne.** La recherche de mots liés au paiement en ligne dans l'ensemble du lot ne donne aucun résultat. Seul « Wave » apparaît, dans un message de test existant du lot 2.0, qui concerne un encaissement manuel.
- **Prix, produits, prestations et comptes intacts.** La migration ne modifie aucune de ces tables. Relevé de référence en production, à comparer après application :

  | Élément                      | Valeur      |
  | ---------------------------- | ----------- |
  | Variantes actives            | 24          |
  | Produits publiés             | 19          |
  | Prestations                  | 8           |
  | Somme des prix des variantes | 40 500 FCFA |
  | Profils                      | owner : 1   |
  | Stock physique / réservé     | 1 000 / 0   |
  | Mouvements de stock          | 31          |
  | Commandes                    | 0           |
  | Notifications                | 0           |
  | Coûts connus                 | 0           |

- **Article compté = disponible immédiatement :** la saisie met le physique à la quantité comptée dans la même transaction (testé : `disponible` = quantité comptée). Une commande est acceptée aussitôt.
- **Article non compté = indisponible :** stock 0, et toute réservation est refusée (`STOCK_INSUFFISANT`) même si une autre fonction tentait d'en ajouter.
- **Interruption commerciale (inhérente à l'inventaire) :** au démarrage de la séance, les 24 articles passent à 0 et restent « Épuisé » jusqu'à leur comptage. La migration seule ne change **rien** au site : la séance est un geste séparé, à faire hors des heures d'affluence, en comptant d'abord les meilleures ventes.

### 3.3 Migration

- **Compatibilité avec la production :** dernière migration `20261206214423 lot_2_0_encaissements`, PostgreSQL 17.11. Sur 136 éléments comparés (33 fonctions dépendantes, 6 déclencheurs sur `stocks` et `mouvements_stock`, 97 colonnes de 9 tables), il y a 132 empreintes identiques. Les 4 autres sont identiques une fois les commentaires retirés (A3).
- **Aucune dépendance manquante :** chaque fonction appelée existe en production avec la même signature et le même `search_path=''`. Les déclencheurs actuels sur `stocks` sont `stocks_notifier`, `stocks_sans_suppression` et `stocks_updated_at`, tous actifs.
- **Aucun conflit de nom :** aucune table ni fonction `inventaire_ouverture*` et aucun schéma `archive*` en production.
- **Effet de l'application :**
  - création de tables et de fonctions ;
  - recréation du déclencheur `stocks_notifier` avec une condition, sur 24 lignes de stock, verrou de table de quelques millisecondes ;
  - **aucune donnée modifiée** ;
  - la migration s'exécute en une seule transaction : en cas d'échec, rien n'est appliqué.
- **Retour arrière sûr** (`scripts/test-rollback.sh`, passé) :
  - schéma revenu **identique** à celui d'avant le lot 2.1, y compris le déclencheur de notifications d'origine ;
  - avec une séance réelle en cours : tables archivées dans `archive_lot21_<horodatage>`, mouvements et coûts conservés, puis réapplication possible ;
  - le stock provisoire de 1 000 unités n'est **jamais** restauré.
- **Application de la seule migration du lot 2.1 :** possible avec `apply_migration` (§ 5). Pas de `supabase db push`, pas de rejeu.

### 3.4 Publication

- **Workflow `.github/workflows/pages.yml` :**
  - contrôles avant publication : types, lint, format, tests, compilation, recherche de secrets ;
  - publication uniquement si tout passe ;
  - seule la clé publiable est utilisée ;
  - il est inchangé par le lot.
- **GitHub Pages :**
  - `dist/404.html` est une copie de `index.html` ;
  - le routeur utilise `basename = BASE_URL` ;
  - le lien direct `/gloriousdestiny/admin/stock/ouverture` s'ouvre donc correctement.
  - Le service worker ne met jamais en cache les données Supabase : la bannière est toujours à jour.
- **Ordre front et base :**
  - si le front était publié avant la migration, la bannière resterait masquée et les écrans Stock fonctionneraient normalement (lecture en échec, sans blocage) ;
  - si la migration est appliquée avant le front, l'ancien front reste entièrement fonctionnel tant qu'aucune séance n'est ouverte.
  - Ordre retenu : **migration, puis front, puis (plus tard) séance**.
- **Résultats des contrôles (relancés aujourd'hui) :**
  - `npm run -s check` : typecheck, lint et format conformes ; 28 fichiers et 142 tests passés ; compilation réussie ; aucun secret (635 fichiers) ;
  - `bash scripts/test-db.sh` : toutes les suites SQL et les 8 tests de concurrence passés (code retour 0) ;
  - `bash scripts/test-rollback.sh` : passé (code retour 0) ;
  - compilation avec le chemin GitHub Pages (`BASE_PATH=/gloriousdestiny/`) : réussie. Seul avertissement : la taille d'un fichier, déjà présent avant le lot.

---

## 4. Risques résiduels

| Risque                                                            | Probabilité                           | Effet                                                       | Mesure                                                                                                           |
| ----------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Articles « Épuisé » pendant la séance                             | Certaine (voulue)                     | Ventes en ligne impossibles sur les articles non comptés    | Séance hors affluence, bannière publique, comptage des meilleures ventes en premier                              |
| Clientes en attente non signalées au comptage (A1)                | Faible (0 demande aujourd'hui)        | Rappel WhatsApp retardé                                     | Corrigée (A1) : notification « retour en stock » à l’équipe ventes et clientes dans la liste « à prévenir »      |
| Erreur de comptage                                                | Possible                              | Stock faux                                                  | Avant clôture : nouvelle saisie. Après un mouvement : recomptage tracé depuis l'écran Stock. Réouverture motivée |
| Échec de l'ouverture pour cause d'attente (8 s) ou d'interblocage | Très faible (0 commande, 24 articles) | Message d'erreur, rien n'est modifié                        | Relancer ; l'identifiant de séance empêche tout doublon                                                          |
| Article créé pendant la séance                                    | Faible                                | Il suit les règles normales (stock 0, entrée par réception) | Aucune action                                                                                                    |
| Types écrits à la main                                            | Faible                                | Écart de typage                                             | Régénération après application                                                                                   |
| Interrogation de la bannière par le site                          | Certaine                              | 1 appel par minute et par onglet, réponse vrai ou faux      | Négligeable                                                                                                      |

---

## 5. Fichiers concernés

**Base de données**

- `supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql` (nouveau, **à appliquer seul**)
- `supabase/rollback/20261208090000_lot_2_1_inventaire_ouverture.down.sql` (nouveau)
- `supabase/tests/inventaire_ouverture.test.sql` (nouveau)
- `supabase/tests/concurrence.sh`
- `scripts/test-rollback.sh`

**Interface, nouveaux fichiers**

- `src/pages/admin/PageAdminInventaireOuverture.tsx` (et son test)
- `src/pages/admin/PageAdminStock.inventaire.test.tsx`
- `src/features/stock-admin/inventaireOuverture.ts`
- `src/features/inventaire/useInventaireEnCours.ts`
- `src/services/inventaireOuverture.service.ts`
- `src/domain/inventaireOuverture.ts` (et son test)
- `src/components/feedback/BandeauInventaire.tsx` (et son test)

**Interface, fichiers modifiés**

- `src/app/router/routes.tsx`
- `src/layouts/LayoutPublic.tsx`
- `src/layouts/LayoutApp.tsx`
- `src/pages/admin/PageAdminStock.tsx`
- `src/features/stock-admin/FicheArticle.tsx`
- `src/features/stock-admin/ModalesStock.tsx`
- `src/lib/errors/ErreurApp.ts`
- `src/lib/errors/versErreurApp.ts`
- `src/types/database.ts`

**Documentation**

- `docs/MIGRATIONS_PRODUCTION.md`
- `LOT_2_1_PHASE_A_RAPPORT.md`
- `LOT_2_1_CORRECTIONS_RAPPORT.md`
- `LOT_2_1_AUDIT_FINAL.md` (ce rapport)

**Non touchés :** panier, commande, WhatsApp, catalogue, prix, prestations, comptes, encaissements (lot 2.0), workflow de publication.

---

## 6. Procédure exacte de mise en production

Chaque étape attend **votre autorisation explicite**. Les étapes 3 à 9 se font d'une traite, de préférence en dehors des heures d'affluence.

**Étape 0 — Décision (vous)**

- Correction A1 : validée et intégrée le 7 décembre 2026.
- Validation finale : `LOT_2_1_VALIDATION_FINALE.md`.
- Reste à donner : l'autorisation explicite de la sauvegarde et de la mise en production.

**Étape 1 — Sauvegarde (vous, avec mon aide)**

1. Dans le tableau de bord Supabase (projet `jsaggenlgszbosgjymmz`) : **Database → Backups**. Notez la date de la dernière sauvegarde automatique, qui doit dater de moins de 24 h.
2. Depuis votre ordinateur, faites une sauvegarde complète conservée hors de Supabase. Copiez la chaîne de connexion depuis le bouton **Connect** du tableau de bord, en mode « Session pooler » ou « Direct connection ». Placez-la dans une variable d'environnement de votre terminal. Ne la collez jamais dans la conversation ni dans un fichier du dépôt.

   ```bash
   read -rs GD_DB_URL   # coller la chaîne de connexion (rien ne s'affiche), puis Entrée
   export GD_DB_URL
   pg_dump "$GD_DB_URL" --no-owner --format=custom --file gd-avant-lot-2-1.dump
   ```

3. Vérifiez la sauvegarde. La liste doit contenir les tables `stocks`, `mouvements_stock`, `commandes`, `ventes`, `paiements`, `variantes`, `produits`, `services` et `profiles`.

   ```bash
   pg_restore --list gd-avant-lot-2-1.dump | grep -E "TABLE DATA public (stocks|mouvements_stock|commandes|ventes|paiements|variantes|produits|services|profiles) "
   ```

4. Je relève en lecture seule les valeurs de référence du § 3.2 (comptes par table et sommes) juste avant l'application.

**Étape 2 — Contrôle juste avant (moi, lecture seule)**

- Dernière migration toujours `20261206214423`.
- Empreintes identiques (même requête que cet audit).
- 0 réservation, aucun conflit de nom.
- Rien n'a changé depuis l'audit.

**Étape 3 — Application de la migration seule (moi, sur votre « go »)**

- Outil `apply_migration`, projet `jsaggenlgszbosgjymmz`, nom `lot_2_1_inventaire_ouverture`.
- Contenu : le fichier `supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql`, à l'identique.
- Aucune autre migration. Pas de `db push`.

**Étape 4 — Contrôles après application (moi, lecture seule)**

- `list_migrations` : une seule ligne de plus, `lot_2_1_inventaire_ouverture`.
- Les 8 fonctions et les 3 tables existent.
- `anon` n'exécute que `inventaire_en_cours` parmi les nouvelles fonctions.
- Déclencheurs sur `stocks` :
  - `stocks_notifier` (avec condition) ;
  - `stocks_proteger_inventaire_ouverture` ;
  - `stocks_sans_suppression` ;
  - `stocks_updated_at`.
- **Données inchangées :**
  - stock 1 000 / 0, mouvements 31, commandes 0, notifications 0 ;
  - somme des prix 40 500 FCFA, 8 prestations, profil owner:1 ;
  - `inventaire_en_cours()` vaut faux.
- Alertes de sécurité Supabase : seuls les 7 avertissements attendus sont nouveaux.

En cas d'écart : application du fichier de retour arrière **seul** (étape 10).

**Étape 5 — Types**

- Régénération depuis la production : `generate_typescript_types`, ou `npm run db:types`.
- Comparaison avec les types écrits à la main, puis `npm run -s check`.

**Étape 6 — Documentation**

- Ajout de la version attribuée par la production au tableau de `docs/MIGRATIONS_PRODUCTION.md` (§ 2).

**Étape 7 — Commit, fusion et poussée (sur votre autorisation)**

- Commit sur `lot-2-1-inventaire-ouverture`.
- Fusion en avance rapide dans `main` : `main` n'a pas bougé depuis `6226cac`.
- `git push origin main`.

**Étape 8 — Publication**

- Le workflow « Publication GitHub Pages » se lance. Je suis son exécution jusqu'au vert.

**Étape 9 — Vérification du site en ligne**

- https://stan77i.github.io/gloriousdestiny/ : catalogue, fiche produit, panier, message WhatsApp généré, sans envoi ni commande.
- Pas de bannière.
- Lien direct `/admin/stock/ouverture` : connexion demandée.
- Affichage vérifié à 390 et 1440 px.

**Étape 10 — Retour arrière, seulement si nécessaire**

- Appliquer **seul** `supabase/rollback/20261208090000_lot_2_1_inventaire_ouverture.down.sql`.
  - Il ne supprime aucune donnée commerciale.
  - Il archive les tables de séance si elles contiennent des données.
  - Il ne restaure pas les 1 000 unités.
- Le front publié reste utilisable : bannière masquée, écrans Stock normaux. On peut aussi republier `6226cac`.
- **Restauration complète** de la sauvegarde de l'étape 1, en dernier recours seulement : elle effacerait toute activité postérieure.
  - Supabase : Database → Backups → Restore.
  - Ou depuis votre fichier : `pg_restore --clean --if-exists --no-owner -d "$GD_DB_URL" gd-avant-lot-2-1.dump`, après accord explicite.

**Plus tard, décision séparée — séance d'inventaire**

La séance ne fait **pas** partie de la mise en production. Démarrez-la vous-même, au moment choisi : écran Stock → Inventaire d'ouverture → « Démarrer l'inventaire ».

Préparatifs :

- aucune commande en cours ;
- le salon fermé ou au calme ;
- une liste de comptage par rayon.
