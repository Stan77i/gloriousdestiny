# Glorious Destiny — Audit complet et plan d'amélioration

Date : 6 décembre 2026 · Dépôt examiné : `Stan77i/gloriousdestiny` (branche `main`, dernier commit `8241632`)
Statut : **audit uniquement. Aucun fichier du projet modifié, aucune migration lancée.**

---

## 0. Comment l'audit a été mené (et ses limites)

Ce qui a été **réellement vérifié** :

| Vérification                                                                                                 | Résultat                                                                                 |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Lecture de l'architecture, des 35 migrations SQL, des services, des pages publiques et admin                 | Fait                                                                                     |
| Rejouer **toutes les migrations** sur un PostgreSQL local vierge + tous les tests SQL (`scripts/test-db.sh`) | **Tout passe**, y compris les 3 tests de concurrence (stock, rendez-vous, blocage)       |
| Tests de l'application (Vitest)                                                                              | **95 tests / 21 fichiers : tous passent**                                                |
| Typage strict TypeScript + lint (zéro avertissement)                                                         | **OK**                                                                                   |
| Compilation de production                                                                                    | OK. Code principal **706 Ko (213 Ko compressé)** + client Supabase 336 Ko + carte 291 Ko |
| Navigateur réel (Chromium) à 390 px et 1440 px sur 9 pages                                                   | **Aucun débordement horizontal**, aucune erreur JavaScript                               |
| Test hors connexion de l'application compilée                                                                | La coquille s'ouvre, **mais aucune donnée** (voir §6)                                    |

Ce qui **n'a pas pu être vérifié** (statut « À vérifier ») :

- **La base de production Supabase** (`jsaggenlgszbosgjymmz`) : le réseau de mon environnement ne l'atteint pas, et le connecteur Supabase disponible est relié à un **autre compte**. Je n'ai donc pas pu confirmer que les migrations y sont toutes appliquées, ni contrôler les règles RLS **réellement actives**, ni l'état réel du catalogue.
- **L'espace d'administration connecté** : pas de compte de test. Le jugement sur l'admin repose sur le code, pas sur un clic réel.
- Appareils physiques iPhone / Android.

> Pour lever ces réserves : (1) connecter le connecteur Supabase au compte qui possède le projet, (2) me fournir un compte « propriétaire » de test.

---

## 1. Architecture actuelle

```
Navigateur (React 19 + TypeScript strict + Vite 8 + Tailwind 4)
 ├─ Site public  (/, /catalogue, /produits/:slug, /prestations, /panier, /commande…)
 │    └─ deux visages : « site » sur ordinateur, « app » sur téléphone (LayoutAdaptatif)
 ├─ Espace admin (/admin/*), chargé à la demande, protégé par RequireStaff
 ├─ Panier, favoris, thème : localStorage
 └─ public/sw.js : service worker fait main (page d'accueil + fichiers statiques)
        │ HTTPS (clé publishable uniquement)
        ▼
Supabase : PostgreSQL 17 + Auth (e-mail + mot de passe) + Storage (images)
 ├─ 35 tables, RLS partout, ~100 fonctions RPC « security definer »
 ├─ Stock = mouvements append-only + soldes protégés par contraintes
 └─ Aucune Edge Function, aucun envoi push, aucune tâche planifiée vérifiable
Commande finalisée par lien wa.me (WhatsApp ouvert par la cliente)
Publication : GitHub Pages (workflow) — Vercel en cours de branchement
```

**Verdict d'architecte** : la fondation est **saine et au-dessus de la moyenne** — la base est l'arbitre, l'historique est inviolable (triggers), le stock ne peut pas devenir négatif, les doubles réservations sont empêchées par une contrainte d'exclusion, les clés d'idempotence existent déjà. **Il ne faut pas recommencer.** Les manques sont fonctionnels (dépenses, vente comptoir, finances, hors-ligne réel), pas structurels.

Rôles existants : `owner`, `admin`, `ventes`, `stock`, `logistique` — contrôlés **dans la base** (`private.a_role`) et pas seulement dans l'interface.

---

## 2. Tableau des fonctionnalités et état réel

| Domaine     | Fonctionnalité                                                                 | Statut                                           | Remarque                                                                                    |
| ----------- | ------------------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Public      | Vitrine, catalogue, fiche produit, photos                                      | **Fonctionnelle**                                | Rendu propre 390/1440 px                                                                    |
| Public      | Prix effectif + promotions datées (calcul serveur)                             | **Fonctionnelle**                                | Testé en SQL                                                                                |
| Public      | Panier + commande enregistrée puis WhatsApp                                    | **Fonctionnelle**                                | Idempotente (`cle_idempotence`)                                                             |
| Public      | Suivi de commande / de rendez-vous par référence                               | **Fonctionnelle**                                |                                                                                             |
| Public      | Demande de prestation / réservation de créneau                                 | **Fonctionnelle**                                | Anti-chevauchement en base                                                                  |
| Public      | « Prévenez-moi » au retour en stock                                            | **Partiellement**                                | Enregistré, mais l'équipe doit prévenir à la main                                           |
| Public      | Contact (WhatsApp)                                                             | **Fonctionnelle**                                | Pas de formulaire en base                                                                   |
| Public      | Pages À propos / FAQ / Livraison / Mentions légales / Confidentialité          | **Absente**                                      | Prévues dans l'architecture (B13), jamais faites                                            |
| Catalogue   | Respect des « sept produits »                                                  | **Non conforme**                                 | Le code définit **19 produits** dont **Silkening Mist publié** (migration `20261112170000`) |
| Admin       | Connexion e-mail + mot de passe, rôles                                         | **Fonctionnelle**                                | Pas de 2ᵉ facteur, pas de gestion des comptes depuis l'app                                  |
| Admin       | Commandes : confirmer, expédier, livrer, annuler, retour, paiement             | **Fonctionnelle**                                | Paiement « tout ou rien »                                                                   |
| Admin       | **Vente au comptoir (en boutique)**                                            | **Absente**                                      | Toute vente doit passer par une « commande » avec ville/adresse                             |
| Stock       | Entrée (réception fournisseur, coût unitaire)                                  | **Fonctionnelle**                                | Pas de frais annexes, pas de n° facture structuré                                           |
| Stock       | Perte, correction d'inventaire, ajustement motivé, verrou 5 min                | **Fonctionnelle**                                | Très solide                                                                                 |
| Stock       | Historique avant/après de chaque mouvement                                     | **Fonctionnelle**                                |                                                                                             |
| Stock       | Sortie « utilisé en prestation », « don », « endommagé » distincts             | **Partiellement**                                | Seulement `perte` + motif libre ; pas de types distincts                                    |
| Stock       | Prix d'achat sur la fiche produit                                              | **Partiellement**                                | Coût seulement dans les réceptions (dernier coût connu)                                     |
| Stock       | Alertes seuil / épuisé                                                         | **Fonctionnelle**                                | Tableau de bord + notifications équipe                                                      |
| Stock       | Alertes « forte rotation » / « dormant »                                       | **Partiellement**                                | Calculées dans _Analyse_, pas poussées en alerte                                            |
| Ventes      | Modes de paiement                                                              | **Partiellement**                                | Seulement `especes` / `mobile_money` ; pas Wave / Orange Money / MTN distincts              |
| Ventes      | Paiement partiel / reste à encaisser                                           | **Absente**                                      | `non_paye` / `paye` / `rembourse` seulement                                                 |
| Ventes      | Remise manuelle sur une vente                                                  | **Absente**                                      | Seules les promotions existent                                                              |
| Ventes      | Retours / remboursements traçables                                             | **Fonctionnelle**                                | `retourner_commande`, quantité retournée                                                    |
| Finances    | Chiffre d'affaires jour/semaine/mois                                           | **Fonctionnelle**                                | **Uniquement les produits** (voir §7)                                                       |
| Finances    | Encaissements, reste à encaisser                                               | **Partiellement**                                | Compte des commandes non payées, pas de montants partiels                                   |
| Finances    | **Dépenses** (loyer, transport, électricité…)                                  | **Absente**                                      | Aucune table, aucun écran                                                                   |
| Finances    | Coût des marchandises vendues, marge brute                                     | **Partiellement**                                | Estimable via dernier coût de réception, pas présenté simplement                            |
| Finances    | Résultat opérationnel estimé                                                   | **Absente**                                      | Impossible sans dépenses                                                                    |
| Finances    | Rapports jour / semaine / mois, export                                         | **Partiellement**                                | Export CSV dans _Analyse_                                                                   |
| Rendez-vous | Planning jour/semaine, confirmer, reprogrammer, annuler, terminé, absent, note | **Fonctionnelle**                                |                                                                                             |
| Rendez-vous | Horaires, fermetures, blocages de créneaux                                     | **Fonctionnelle**                                |                                                                                             |
| Rendez-vous | Affectation à une coiffeuse précise                                            | **Absente**                                      | Un seul salon, une seule file                                                               |
| Rendez-vous | Prestation terminée → recette dans les finances                                | **Absente**                                      | Le prix de la prestation n'entre pas dans le CA                                             |
| Rendez-vous | Rappels                                                                        | **Partiellement**                                | Message WhatsApp préparé, envoi manuel                                                      |
| Clientes    | Fiche, historique, notes internes                                              | **Fonctionnelle**                                |                                                                                             |
| Marketing   | Promotions produits datées                                                     | **Fonctionnelle**                                |                                                                                             |
| Marketing   | Campagnes (titre, message, image, audience, dates)                             | **Absente**                                      |                                                                                             |
| Marketing   | Notifications push                                                             | **Non fonctionnelle**                            | Table `abonnements_push` existe, **aucune clé VAPID, aucun envoi**                          |
| Marketing   | Désabonnement / préférences                                                    | **Partiellement**                                | Préférences enregistrées, mais rien n'est envoyé                                            |
| PWA         | Manifeste, icônes, installation Android, guide iPhone                          | **Fonctionnelle**                                |                                                                                             |
| PWA         | Ouverture hors connexion                                                       | **Partiellement**                                | Coquille OK, **écrans vides** (squelettes infinis)                                          |
| PWA         | Saisie hors connexion + synchronisation                                        | **Absente**                                      | Choix explicite du projet (docs/PWA.md)                                                     |
| PWA         | Mise à jour de version                                                         | **Partiellement**                                | Rechargement **automatique** sans prévenir (risque de perte de saisie)                      |
| Sécurité    | RLS, rôles en base, aucun secret front, historique inviolable                  | **Fonctionnelle** (code) / **À vérifier** (prod) |                                                                                             |
| Aide        | Infobulles, explications, assistant de démarrage                               | **Absente**                                      | Vocabulaire encore technique (« physique / réservé / disponible »)                          |

---

## 3. Fonctionnalités incomplètes ou simulées

Bonne nouvelle : **je n'ai trouvé aucun faux chiffre ni bouton décoratif** côté données — le principe « rien d'affiché qui ne soit relié au système » est respecté. Les points « simulés » sont plutôt des **promesses implicites** :

1. **Notifications push** — l'interface peut demander l'autorisation et enregistrer un abonnement, mais **aucun serveur n'envoie**. Une cliente qui accepte ne recevra jamais rien. _Priorité : élevée_ (risque de fausse promesse).
2. **« Prévenez-moi au retour en stock »** — la demande est stockée ; la notification à la cliente dépend d'un geste manuel de l'équipe. À afficher honnêtement comme tel dans l'admin. _Moyenne._
3. **Rappels de rendez-vous** — messages préparés, envoi par WhatsApp à la main. Correct, mais à présenter comme une **liste de tâches** « À envoyer aujourd'hui ». _Moyenne._
4. **Hors connexion** — le bandeau dit « les commandes reprendront dès le retour du réseau » : exact, mais l'app affiche ensuite des **squelettes de chargement infinis** au lieu d'un message clair. _Élevée._

---

## 4. Problèmes techniques

| #   | Constat                                                                                                                          | Pourquoi c'est un problème                                                 | Solution                                                                                                               | Priorité               |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| T1  | **Catalogue : 19 produits, Silkening Mist publié** alors que la règle est « 7 produits, jamais Silkening Mist »                  | Contradiction avec la consigne ; `PRODUCT.md` dit l'inverse de votre brief | **Décision à prendre** (voir §11) puis migration de dépublication (jamais de suppression : historique)                 | **Critique**           |
| T2  | Code principal **706 Ko** (213 Ko compressé) chargé par toute visiteuse ; la carte (291 Ko) et le client Supabase (336 Ko) aussi | Lent sur réseau mobile au Cameroun                                         | Découpage : carte et pages lourdes chargées à la demande ; vérifier ce qui gonfle `index`                              | Élevée                 |
| T3  | Mise à jour du service worker → `window.location.reload()` **automatique**                                                       | Une vente en cours de saisie peut être **perdue**                          | Bandeau « Nouvelle version prête — Mettre à jour » ; jamais de rechargement pendant une saisie                         | Élevée                 |
| T4  | Service worker fait main : seule la page d'accueil est gardée, les écrans admin ne sont en cache que s'ils ont déjà été ouverts  | L'admin ne s'ouvre pas hors ligne la première fois                         | Pré-cache de toute la coquille + des écrans admin à l'installation (Workbox / `vite-plugin-pwa` ou manifeste de build) | Critique (pour la PWA) |
| T5  | Aucune persistance du cache de données (TanStack Query en mémoire seulement)                                                     | Hors ligne, rien à afficher                                                | Persistance IndexedDB du cache de lecture                                                                              | Critique (pour la PWA) |
| T6  | Publication liée à `BASE_PATH` GitHub Pages ; `vercel.json` préparé mais **pas encore poussé**                                   | Sur Vercel, `/catalogue` rafraîchi → 404                                   | Pousser `vercel.json` (réécriture SPA)                                                                                 | Élevée                 |
| T7  | Pas de supervision d'erreurs en production                                                                                       | Une panne chez la propriétaire reste invisible                             | Journal d'erreurs léger (table `erreurs_client` ou service gratuit)                                                    | Moyenne                |
| T8  | Pas de tests de parcours bout-en-bout (Playwright prévu mais absent)                                                             | Régressions non détectées                                                  | Scénarios §12 automatisés                                                                                              | Moyenne                |

---

## 5. Problèmes UX / UI

| #   | Constat                                                                                                                                        | Pourquoi                                                                    | Solution                                                                                                               | Priorité |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------- |
| U1  | Menu admin : Aperçu, Commandes, Rendez-vous, Clientes, Stock, Analyse, Catalogue, Contenus — **pas de Ventes, Dépenses, Finances, Promotions** | Ne correspond pas aux gestes quotidiens de la propriétaire                  | Nouvelle organisation (§ Plan phase 8) : 5 onglets bas d'écran + « Plus »                                              | Élevée   |
| U2  | Vocabulaire technique : « physique / réservé / disponible », « verrou », « correction d'inventaire », « ventilation »                          | La propriétaire n'est pas technicienne                                      | Libellés simples + icône ⓘ avec explication et exemple                                                                 | Élevée   |
| U3  | Aucune aide contextuelle, aucun assistant de première utilisation                                                                              | Elle doit deviner                                                           | Aides ⓘ, mini-tutoriels, assistant au premier lancement                                                                | Élevée   |
| U4  | Pas de raccourcis « Enregistrer une vente / Ajouter une dépense »                                                                              | Les gestes les plus fréquents sont enfouis                                  | Gros boutons d'action sur l'accueil admin                                                                              | Élevée   |
| U5  | Version téléphone du site public : fond **menthe/sauge** (`--gd-menthe`, `--gd-sauge`) derrière la boutique                                    | Contredit « jamais de fond vert derrière un produit » et l'identité noir/or | Remplacer par ivoire/noir/or (jeton de couleur, 1 fichier)                                                             | Moyenne  |
| U6  | Hors ligne : squelettes de chargement infinis                                                                                                  | Impression de panne                                                         | État « Hors connexion — dernières données du JJ/MM à HH:MM »                                                           | Élevée   |
| U7  | Quelques cibles tactiles < 32 px (1 à 3 par page mobile, 6 sur ordinateur)                                                                     | Gêne au pouce                                                               | Passer à 44 px minimum                                                                                                 | Faible   |
| U8  | Confirmations : existent pour le stock, pas formulées « en clair » partout                                                                     | Risque d'erreur humaine                                                     | Phrase de confirmation unique : « Vous allez enregistrer la vente de 3 boîtes de colle pour 15 000 FCFA. Confirmer ? » | Moyenne  |

Points forts à **conserver** : identité noir/or premium, typographie, absence de débordement, mode jour/nuit, respect de `prefers-reduced-motion`, version « app » mobile avec barre d'onglets.

---

## 6. Lacunes du fonctionnement hors connexion

Test réel (application compilée, service worker actif, réseau coupé) :

- `/`, `/catalogue`, `/admin` **s'ouvrent** (coquille servie par le cache) ✅
- Le bandeau « Vous êtes hors ligne » s'affiche ✅
- **Le catalogue reste en squelettes** : aucune donnée n'est conservée ❌
- **L'admin ne permet aucune saisie** : pas de file d'attente locale ❌
- La session de connexion est conservée (localStorage) ✅, mais son jeton peut expirer hors ligne → à gérer ❌

Ce qui manque pour atteindre votre exigence :

1. **Cache de lecture persistant (IndexedDB)** : catalogue, stock, rendez-vous, clientes, chiffres du jour, avec date de dernière synchronisation affichée.
2. **File d'opérations locale (IndexedDB)** : vente, entrée/sortie de stock, dépense, rendez-vous. Chaque opération porte un **identifiant unique (UUID) généré sur le téléphone** = clé d'idempotence côté serveur (le mécanisme existe déjà dans la base : on le réutilise).
3. **Moteur de synchronisation** : au retour du réseau (événement `online`, ouverture de l'app, bouton manuel), envoi dans l'ordre ; statut par opération _En attente / Envoyée / Confirmée par le serveur / Refusée (raison)_. **Jamais « Synchronisé » avant la réponse du serveur.**
4. **Conflits** : le serveur reste l'arbitre. Exemple : vente hors ligne de 5 unités mais le serveur n'en a plus que 3 → l'opération est **refusée avec explication**, pas perdue ; la propriétaire choisit (vendre 3, annuler, ou corriger le stock). Les modifications de fiches utilisent une version (`updated_at`) : si elle a changé entre-temps, on montre les deux versions.
5. **Page « Opérations en attente »** + pastille sur l'icône de synchronisation.
6. Les **commandes publiques** (clientes) restent en ligne uniquement : elles réservent du stock, les accepter hors ligne créerait du stock fantôme. _Choix déjà justifié dans le projet, à garder._

---

## 7. Insuffisances de gestion commerciale et financière

1. **Pas de vente comptoir.** C'est le manque le plus pénalisant au quotidien : une cliente achète 3 boîtes en boutique → aujourd'hui il faut créer une « commande » avec ville et adresse. Il faut un écran **« Enregistrer une vente »** en 3 gestes (produits → quantité/prix/remise → paiement), qui crée la transaction, sort le stock (`type = vente`) et alimente les chiffres, en une seule transaction SQL idempotente.
2. **Pas de dépenses.** Sans elles, ni « combien j'ai dépensé », ni résultat estimé. Il faut une table `depenses` (catégorie, montant, date, mode de paiement, note, photo du reçu facultative) — **jamais de suppression**, seulement annulation tracée.
3. **Paiement tout-ou-rien.** Il faut une table `paiements` (plusieurs versements par vente) → statut _Payée / Partiellement payée / Impayée_ et « reste à encaisser ».
4. **Modes de paiement figés** (`especes`, `mobile_money`). Il faut une liste configurable : Espèces, Wave, Orange Money, MTN MoMo, Virement, Autre.
5. **Chiffre d'affaires = produits seulement** (commandes confirmées). Les **prestations réalisées** n'y entrent pas. Il faut une recette de prestation créée quand un rendez-vous est marqué « terminé » (montant modifiable, produits utilisés sortis du stock en `usage_prestation`).
6. **Coût d'achat** : seul le dernier coût de réception est utilisé. Pour une marge juste, **figer le coût unitaire au moment de la vente** (coût moyen pondéré calculé à chaque réception, frais annexes répartis). Ainsi :
   - Chiffre d'affaires = ventes facturées (pas les encaissements)
   - Encaissements = argent réellement reçu
   - Coût des marchandises vendues = Σ quantité vendue × coût figé
   - Marge brute = CA − coût des marchandises vendues
   - Résultat estimé = marge brute − dépenses (**les achats de stock ne sont PAS des dépenses** : ils deviennent un coût seulement quand le produit est vendu)
   - Valeur du stock = Σ quantité × coût moyen
7. **Types de sortie de stock** : ajouter `usage_prestation`, `don`, `endommage` (aujourd'hui tout passe par `perte` + texte libre).
8. **Réception** : ajouter fournisseur obligatoire, frais annexes (transport, douane), n° de facture, total calculé automatiquement (1 000 × 1 500 = 1 500 000 FCFA).

---

## 8. Risques de sécurité

| #   | Constat                                                                                                                      | Risque                                                                            | Solution                                                                                                           | Priorité                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| S1  | RLS et rôles **corrects dans le code** et testés localement                                                                  | —                                                                                 | **Vérifier la production** (accès au projet requis) : chaque table interne doit renvoyer 0 ligne à un visiteur     | **Critique** (à vérifier)   |
| S2  | `produits` et `variantes` lisibles par tous (attendu), y compris `seuil_alerte`, `delai_appro_jours`, `stock_securite_jours` | Fuite mineure d'informations internes                                             | Vue publique limitée aux colonnes vitrine, ou droits par colonne                                                   | Moyenne                     |
| S3  | La disponibilité publique ne donne que _disponible / bientôt épuisé / épuisé_                                                | — (bon choix)                                                                     | Garder ; ne jamais exposer la quantité                                                                             | —                           |
| S4  | Futurs coûts d'achat, dépenses, paiements                                                                                    | Doivent être **staff only en base**, pas seulement masqués                        | RLS `owner/admin` (et `ventes` pour la vente, sans voir les coûts)                                                 | Critique (nouvelles tables) |
| S5  | Connexion staff par mot de passe seul                                                                                        | Téléphone perdu = accès à toutes les finances                                     | Mot de passe fort + verrouillage local par code PIN de l'app + 2ᵉ facteur pour `owner`                             | Élevée                      |
| S6  | Données hors ligne dans IndexedDB du téléphone                                                                               | Téléphone partagé/volé                                                            | Effacement local à la déconnexion, verrouillage par PIN, aucune donnée financière en cache sur un compte non-owner | Élevée (avec la PWA)        |
| S7  | Double soumission                                                                                                            | Bien géré côté base (clés d'idempotence + contraintes)                            | Généraliser au nouvel écran de vente et aux dépenses                                                               | Élevée                      |
| S8  | Sauvegardes                                                                                                                  | Dépend du plan Supabase (gratuit = pas de restauration à un instant précis)       | Export automatique hebdomadaire + vérifier le plan                                                                 | Élevée                      |
| S9  | Clé publishable présente dans le workflow et dans `vercel.json`                                                              | Normal (publique par conception), aucune clé secrète trouvée (`check:secrets` OK) | —                                                                                                                  | —                           |

---

## 9. Améliorations nécessaires (synthèse)

**Garder tel quel** : moteur de stock et son historique, commandes WhatsApp, rendez-vous et anti-chevauchement, promotions, RLS et rôles, design noir/or, tests.

**Ajouter** : vente comptoir, dépenses, paiements multiples et partiels, modes de paiement configurables, recette de prestation, coût figé et marge, espace Finances en langage simple, mode hors connexion réel avec synchronisation, campagnes marketing et envoi push réel, affectation des prestations, aides contextuelles et assistant de démarrage.

**Corriger** : catalogue (Silkening Mist / 7 produits), rechargement automatique de mise à jour, poids du code, fond menthe, publication Vercel.

---

## 10. Priorités de développement

1. **Critique** : décision catalogue (T1) · vérification production (S1) · vente comptoir · dépenses · fondations hors-ligne (T4, T5).
2. **Élevée** : paiements partiels et modes · finances simples · synchronisation complète · mise à jour sans perte (T3) · navigation et aides (U1–U4) · sécurité téléphone (S5, S6) · Vercel (T6).
3. **Moyenne** : recette de prestation et affectation · campagnes et push · alertes rotation/dormant · couleurs (U5) · supervision.
4. **Faible** : cibles tactiles restantes, pages d'information légales (à faire avant toute campagne marketing, cependant).

---

# ÉTAPE B — Plan d'amélioration par phases

Chaque phase est livrée, testée (`npm run check` + `bash scripts/test-db.sh` + scénario §12 correspondant), vérifiée à 390 px et 1440 px, puis validée par vous avant la suivante. **Aucune table existante n'est supprimée ; les migrations sont seulement additives.**

### Phase 1 — Fiabilité et architecture des données

- **Base** : migration `ventes_comptoir` (tables `ventes`, `vente_lignes` avec `cout_unitaire_fige`), `paiements` (plusieurs par vente ou commande), `modes_paiement` (configurables), `depenses` + `categories_depenses` ; coût moyen pondéré sur `variantes` mis à jour à chaque réception ; nouveaux types de mouvement `usage_prestation`, `don`, `endommage`. RPC transactionnelles idempotentes : `enregistrer_vente`, `annuler_vente`, `enregistrer_depense`, `annuler_depense`, `ajouter_paiement`. RLS : owner/admin ; `ventes` sans accès aux coûts.
- **Catalogue** : migration de dépublication selon votre décision (§11), sans suppression.
- **Fichiers** : `supabase/migrations/2026120…_*.sql`, `supabase/tests/ventes.test.sql`, `depenses.test.sql`, `src/types/database.ts` (régénéré).
- **Dépend de** : accès au projet Supabase réel (pour appliquer et vérifier).
- **Validation** : scénarios 1, 2, 5 en SQL ; double appel avec la même clé = une seule vente.

### Phase 2 — PWA et hors connexion

- **Front** : `src/services/horsligne/` (IndexedDB via `idb`), file d'opérations, moteur de synchronisation, persistance du cache TanStack Query, page « Opérations en attente », bouton « Synchroniser », indicateur d'état. Service worker remplacé par un pré-cache complet (coquille + écrans admin) ; mise à jour **proposée** et jamais imposée pendant une saisie.
- **Fichiers** : `public/sw.js` (ou `vite-plugin-pwa`), `src/features/app/installation.ts`, `src/app/providers/*`, `src/components/feedback/BandeauHorsLigne.tsx`, `vite.config.ts`.
- **Dépend de** : Phase 1 (les RPC idempotentes sont la cible de la synchronisation).
- **Validation** : scénario 3 dans Chromium hors ligne (fermeture/réouverture), puis sur un vrai Android et un vrai iPhone.

### Phase 3 — Produits et stocks

- Fiche produit complète (prix d'achat, statut actif/indisponible, variantes), réception enrichie (fournisseur, frais annexes, facture, total auto), sorties typées, historique filtrable en langage simple, alertes rotation/dormant poussées sur l'accueil, liste « À recommander ».
- **Fichiers** : `src/features/stock-admin/*`, `src/pages/admin/PageAdminStock.tsx`, `src/services/stock.service.ts`, migrations d'ajout de colonnes.
- **Validation** : scénario 1 (1 000 × 1 500 = 1 500 000 FCFA, stock 1 000).

### Phase 4 — Ventes et opérations commerciales

- Écran « Enregistrer une vente » (mobile d'abord, clavier numérique, recherche produit, remise, paiement, cliente facultative), confirmation en phrase claire, reçu partageable sur WhatsApp, annulation/retour tracés, ventes impayées et partielles.
- **Fichiers** : `src/pages/admin/PageAdminVentes.tsx` (nouveau), `src/features/ventes/*` (nouveau), `src/services/ventes.service.ts` (nouveau).
- **Validation** : scénario 2 (5 × 3 000 = 15 000 FCFA, stock −5, marge correcte).

### Phase 5 — Finances

- Espace « Finances » : phrases simples (« Vous avez vendu pour 85 000 FCFA aujourd'hui »), CA / encaissé / reste à encaisser / dépenses / coût des produits vendus / marge brute / résultat estimé / valeur du stock ; rapports jour, semaine, mois ; export ; ajout de dépense en 10 secondes.
- **Base** : RPC `rapport_financier(du, au)` qui calcule tout côté serveur.
- **Validation** : scénario 5 avec un jeu de données connu, totaux vérifiés à la main.

### Phase 6 — Rendez-vous et prestations

- Rendez-vous terminé → recette de prestation (+ produits utilisés sortis du stock) ; affectation facultative à une coiffeuse (`intervenantes`) ; contrainte anti-chevauchement **par intervenante** ; rappels sous forme de liste « À envoyer aujourd'hui ».
- **Fichiers** : `src/pages/admin/PageAdminRendezVous.tsx`, `src/features/rendez-vous/*`, migration.
- **Validation** : scénario 4.

### Phase 7 — Notifications et fidélisation

- Campagnes (titre, message, image, début/fin, audience, destination) programmables ; envoi Web Push réel via Edge Function + clés VAPID (la clé privée reste côté serveur) ; demande d'autorisation **après** un geste utile (ex. après une commande), jamais à l'ouverture ; iPhone : seulement si l'app est installée sur l'écran d'accueil (iOS 16.4+) ; désabonnement en un geste ; canal WhatsApp = liste de diffusion préparée (envoi manuel) tant qu'aucune API n'est branchée. **Statut « Envoyée » seulement si le service d'envoi a répondu.**
- **Dépend de** : clés VAPID et accès aux Edge Functions du projet.
- **Validation** : scénario 7 sur Android Chrome + iPhone installé.

### Phase 8 — UX/UI et accompagnement

- Navigation admin : barre du bas **Accueil · Vendre · Stock · Rendez-vous · Plus** (Plus = Produits, Dépenses, Finances, Clientes, Promotions, Paramètres) ; accueil « ce matin » (vendu, encaissé, rendez-vous du jour, produits à recommander, opérations en attente) ; aides ⓘ et glossaire ; assistant de première utilisation ; couleurs menthe → ivoire/or.
- **Fichiers** : `src/layouts/LayoutAdmin.tsx`, `src/pages/admin/PageAdminAccueil.tsx`, `src/components/ui/Aide.tsx` (nouveau), `src/index.css`.
- **Validation** : scénario 6 + test « sans explication » avec la propriétaire.

### Phase 9 — Sécurité et tests finaux

- Vérification RLS en production table par table, code PIN local, effacement des données locales à la déconnexion, sauvegarde automatique, supervision des erreurs, Playwright pour les 7 scénarios, audit Lighthouse mobile.
- **Validation** : les 7 scénarios automatisés passent ; aucun accès anonyme aux tables internes.

---

## 11. Décisions à prendre avant de commencer

1. **Catalogue « sept produits »** : le code en définit 19 (gamme pro, cils, coffret) et **Silkening Mist est publié**. Les 7 visuels d'origine sont : Lace Glue, Lace Melting Spray, Lace Glue Remover Spray, Glue Residue Remover Shampoo, Wax Stick, Hair Curl Mousse, Braid Gel. **Faut-il dépublier les 12 autres** (cils, coffret, Glue Liquid Gel, Hair Styling Gel, Silkening Mist…), ou seulement Silkening Mist ? (Dépublier ≠ supprimer : l'historique reste.)
2. **Accès à la base de production** : relier le connecteur Supabase au compte propriétaire du projet `jsaggenlgszbosgjymmz`, ou me donner un autre moyen d'y appliquer les migrations.
3. **Compte de test « propriétaire »** pour vérifier l'admin en conditions réelles.
4. **Modes de paiement réellement utilisés** (Wave, Orange Money, MTN MoMo… ?).
5. **Plusieurs coiffeuses ?** Si oui, leurs noms (pour l'affectation des rendez-vous).
6. **Ordre des phases** : je recommande **1 → 4 → 5 → 2 → 3 → 8 → 6 → 7 → 9** (la vente comptoir et les dépenses apportent un bénéfice immédiat ; le hors-ligne s'appuie dessus).
