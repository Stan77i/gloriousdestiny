# Glorious Destiny — Lot correctif UX/UI de l'espace équipe

Date : 7 décembre 2026.

| Élément         | État                                                                     |
| --------------- | ------------------------------------------------------------------------ |
| Branche locale  | `lot-ux-espace-equipe`, créée depuis `main` (`20fa154`)                  |
| Git             | Un commit local (voir § 10). **Aucun push, fusion ni déploiement**       |
| Supabase        | Aucune requête vers Supabase, aucune migration, aucune donnée touchée    |
| Inventaire      | Séance de production intacte : 24 lignes à compter, aucune saisie        |
| Interdits tenus | Aucune quantité saisie ; commandes, paiements, WhatsApp et rôles intacts |

## 1. Problèmes identifiés

### A. Écrans coupés et boutons inaccessibles (vos deux captures)

1. **En-tête de l'espace équipe sous la barre d'état de l'iPhone.**
   - Quand l'application est installée sur l'écran d'accueil, l'heure, le réseau et la batterie se superposent à plusieurs boutons : le logo GD, la cloche, le choix du thème, l'avatar et la déconnexion.
   - C'est visible sur votre capture « Clientes » : l'heure 5:10 est posée sur le logo.
   - En reproduction, les 6 boutons de l'en-tête étaient sous la barre d'état, sur les 6 écrans testés et les 3 formats de téléphone.
2. **Panneaux latéraux sous la barre d'état.** Cela concerne « Tous les modules », la fiche d'un article et « Nouveau produit » :
   - le titre et le bouton de fermeture passent sous l'heure et la batterie ;
   - c'est visible sur votre capture « Tous les modules » : la croix chevauche la batterie ;
   - mesuré : bouton « Fermer » à 12 px du haut, au lieu de rester sous les 47 px de la barre d'état.
3. **Barre d'onglets du bas sur la zone du geste d'accueil.** La barre d'onglets touchait la barre blanche de l'iPhone, et la marge en bas de page ne tenait pas compte de cette zone.
4. **Boutons du bas des panneaux sur la zone du geste d'accueil.** Exemples : « Enregistrer » et « Annuler » de « Nouveau produit ».
5. **Défilement des panneaux.** Dans un panneau latéral, tout défilait, y compris le titre et le bouton « Fermer », qui sortaient de l'écran sur une longue fiche.

### B. Difficile de savoir où aller

1. **Pas d'accès rapides.** L'accueil de l'équipe n'affiche que des chiffres. Aucun lien n'y mène vers les produits, les quantités ou l'inventaire.
2. **Stock caché sur téléphone.** Le module Stock était dans le menu « Plus », derrière « Clientes ».
3. **Ajouter un produit : 3 étapes.** Il fallait passer par Stock, puis l'onglet « Inventaire », puis « Nouveau produit », un bouton visible seulement dans cet onglet.
4. **Ajouter une variante (un format) : trop caché.** Le bouton se trouvait tout en bas de la fiche de l'article, après tout le formulaire, dans un style très discret.
5. **Deux « inventaires » qui se confondent.** L'onglet « Inventaire » de la page Stock, qui est la liste des articles, se confondait avec « Inventaire d'ouverture ».
6. **Actions des articles réduites à des icônes.** Les 5 actions de chaque article (gérer, réception, perte, comptage, alertes) n'avaient aucun texte visible.
7. **Menu « Plus » sans explications.** Il n'affichait qu'une liste de noms, sans indiquer ce qu'on fait dans chaque module.

### C. Inventaire d'ouverture

1. **Variantes éparpillées.** Chaque variante était une carte séparée, avec le nom du produit répété. Les 3 tailles d'un même produit n'étaient pas regroupées.
2. **Ligne qui disparaît à l'enregistrement.** Dès l'enregistrement, la ligne quittait la liste « À inventorier ». On ne voyait pas clairement que la saisie était prise en compte : seule une notification éphémère s'affichait.
3. **Pas de mode d'emploi.** Rien n'expliquait les étapes sur l'écran lui-même.
4. **Ligne trop longue sur téléphone.** Elle répétait « Quantité comptée — » et « Coût inconnu » au-dessus des champs à remplir.

## 2. Causes techniques

| Problème         | Cause                                                                                                                                                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 à A4          | `index.html` demande à l'iPhone d'afficher la page **sous** la barre d'état (`viewport-fit=cover`, barre `black-translucent`). L'application publique en tient compte, mais pas `LayoutAdmin` ni `Modale` : aucune marge pour les zones de l'iPhone (`safe-area-inset-top` et `-bottom`) |
| A5               | Dans `Modale`, le conteneur intérieur du tiroir n'avait pas de hauteur (`max-h: inherit` valait `none`). Le défilement se faisait donc sur toute la fenêtre                                                                                                                              |
| B1               | `PageAdminAccueil` (propriétaire, administration, ventes) n'affichait que le tableau de bord chiffré                                                                                                                                                                                     |
| B2               | `LayoutAdmin` prenait les 4 premiers modules dans l'ordre du menu de l'ordinateur. Le Stock, 5ᵉ, tombait dans « Plus »                                                                                                                                                                   |
| B3 à B7, C1 à C4 | Organisation et textes des écrans : aucun problème technique, mais des choix d'interface à revoir                                                                                                                                                                                        |

Les tests navigateur ne montraient pas ces débordements : un navigateur d'ordinateur n'a pas de barre d'état. J'ai donc simulé la barre d'état de l'iPhone (47 px) et la zone du geste d'accueil (34 px) pour les reproduire (§ 5).

## 3. Fichiers modifiés

| Fichier                                                        | Modification                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/index.css`                                                | Deux variables, `--zone-haut` et `--zone-bas`, pour les zones de l'iPhone (0 ailleurs). Elles remplacent les `env(safe-area-…)` déjà présents : même comportement pour le site public                                                                                                                                                                          |
| `src/features/catalogue/ApercuProduit.tsx`                     | Même remplacement, sur 1 ligne                                                                                                                                                                                                                                                                                                                                 |
| `src/components/ui/Modale.tsx`                                 | Panneau latéral : le titre et « Fermer » restent sous la barre d'état et ne défilent plus. Les boutons du bas restent au-dessus du geste d'accueil. Les fenêtres centrées sont inchangées                                                                                                                                                                      |
| `src/layouts/LayoutAdmin.tsx`                                  | En-tête du téléphone sous la barre d'état. Barre d'onglets et bas de page au-dessus du geste d'accueil. Onglets du téléphone par ordre d'usage : Aperçu, **Stock**, Commandes, Agenda, puis Plus. Menu « Plus » avec une ligne d'explication par module. Menu de l'ordinateur inchangé                                                                         |
| `src/features/tableau-de-bord/AccesRapides.tsx` (nouveau)      | Bloc « Que voulez-vous faire ? » : accès rapides selon le rôle                                                                                                                                                                                                                                                                                                 |
| `src/pages/admin/PageAdminAccueil.tsx`                         | Affiche ces accès rapides sous « Bonjour », pour tous les rôles                                                                                                                                                                                                                                                                                                |
| `src/pages/admin/PageAdminStock.tsx`                           | Phrase d'explication. Bouton « Ajouter un produit » en haut de page. Encart « Inventaire d'ouverture : N articles à compter », avec le bouton « Saisir les quantités comptées » (direction), sans doublon. Onglet « Inventaire » renommé **« Articles »**. Actions des articles avec leur nom visible. Ouverture directe des fenêtres depuis les accès rapides |
| `src/features/stock-admin/FicheArticle.tsx`                    | « Ajouter un format » remonté sous les quantités, avec une phrase d'explication                                                                                                                                                                                                                                                                                |
| `src/pages/admin/PageAdminInventaireOuverture.tsx`             | Variantes regroupées par produit, avec le compteur « 1 sur 3 formats comptés ». Guide en 5 étapes. Coche verte « Enregistré : 12 unités » qui reste affichée. Ligne compacte. Champ « Quantité comptée » mis en avant                                                                                                                                          |
| `src/features/tableau-de-bord/AccesRapides.test.tsx` (nouveau) | 3 tests : accès rapides selon le rôle                                                                                                                                                                                                                                                                                                                          |
| `src/pages/admin/PageAdminInventaireOuverture.test.tsx`        | 1 test ajouté (regroupement et confirmation). 1 vérification adaptée : « Coût inconnu » est désormais le texte d'exemple du champ du coût, et le test vérifie toujours qu'aucun coût n'est proposé                                                                                                                                                             |

Aucun fichier de base de données, de service, de commande, de paiement, de WhatsApp ou de droits n'a été modifié. Le code ne fait aucun nouvel appel à la base de données. Les accès rapides réutilisent les deux lectures existantes de l'inventaire.

## 4. Améliorations apportées

### Arrivée dans l'espace équipe

Sous « Bonjour », un bloc **« Que voulez-vous faire ? »** propose des tuiles. Chaque tuile a un titre et une phrase d'explication.

| Tuile                              | Rôles qui la voient                 | Où elle mène                                                                              |
| ---------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------- |
| **Inventaire d'ouverture** (en or) | propriétaire, administration        | Pendant la séance seulement : « 13 articles à compter : saisissez les quantités réelles » |
| Ajouter un produit                 | propriétaire, administration, stock | Le formulaire s'ouvre directement                                                         |
| Produits et quantités              | propriétaire, administration, stock | La liste des articles                                                                     |
| Réception de marchandise           | propriétaire, administration, stock | Le formulaire s'ouvre directement                                                         |
| Prix et visibilité                 | propriétaire, administration        | Le Catalogue                                                                              |
| Commandes                          | ventes, logistique, direction       | Les commandes                                                                             |

Ce sont les mêmes règles que les menus : la base refuse de toute façon ce qui n'est pas permis.

### Saisir un produit et ses variantes

- **Ajouter un produit** : 1 clic depuis l'accueil, ou le bouton « Ajouter un produit » en haut de la page Stock, quel que soit l'onglet.
- **Ajouter une variante** : touchez l'article, puis « Ajouter un format » juste sous ses quantités, avec l'explication « Une autre taille ou contenance ? Elle aura sa propre quantité. »
- **Actions des articles** : chaque action porte son nom en texte (Gérer, Réception, Perte, Comptage, Alertes). Les actions bloquées pendant l'inventaire restent grisées.

### Inventaire d'ouverture

```
Braid Gel                                      0 sur 3 formats comptés
───────────────────────────────────────────────────────────────────────
250 ml   · GD-1                                         ● À inventorier
Ancien stock provisoire : 40 (non fiable, ne pas recopier)
┌──────────────────────────┬───────────────────────────┐
│ Quantité comptée *       │ Coût d'achat (FCFA)       │
│ [ Ex. 12 ]               │ [ Coût inconnu ]          │
│ Unités en rayon. 0 si    │ Facultatif. Jamais le     │
│ aucune.                  │ prix de vente.            │
│ [ ✓ Enregistrer                                   ] │
└──────────────────────────────────────────────────────┘
500 ml   · GD-2   …
```

Les valeurs ci-dessus sont celles de la maquette de démonstration : rien n'a été enregistré en production.

- **Guide « Comment saisir un comptage »**, en 5 étapes. Il est ouvert tant que rien n'est compté, puis se replie sur un toucher.
- **Après « Enregistrer »** :
  - la ligne **reste affichée** avec une coche verte : « Enregistré : 12 unités. De nouveau commandable sur le site. » ;
  - le compteur du produit avance (« 1 sur 3 formats comptés »), ainsi que le compteur général ;
  - la ligne rejoint « Inventoriés » au prochain changement de filtre.
- Les erreurs (« Nombre entier de 0 à 100 000 », « Non enregistré ») s'affichent toujours sous le champ concerné.

## 5. Captures avant et après

Elles sont dans `sauvegardes/captures-lot-ux/avant/` (27 captures) et `sauvegardes/captures-lot-ux/apres/` (40 captures). Ce dossier est ignoré par git.

**Méthode :**

- Application locale branchée sur une **maquette** de Supabase, un hôte fictif : aucune requête n'est partie vers un vrai projet.
- Données de démonstration : 13 formats répartis sur 7 produits, séance d'inventaire en cours.
- La barre d'état de l'iPhone (47 px) et la zone du geste d'accueil (34 px) sont simulées et dessinées sur les captures.

**À regarder en priorité :**

| Capture                       | Avant                                      | Après                                                       |
| ----------------------------- | ------------------------------------------ | ----------------------------------------------------------- |
| `01-accueil-equipe-390`       | En-tête sous l'heure, chiffres seulement   | En-tête dégagé, accès rapides, Stock dans les onglets       |
| `07-menu-plus-390`            | Titre et croix sous la batterie, liste nue | Croix accessible, chaque module expliqué                    |
| `04-inventaire-ouverture-390` | Cartes séparées par variante               | Produit puis formats, guide en 5 étapes                     |
| `10-saisie-inventaire-390`    | —                                          | Saisie enregistrée sur la maquette                          |
| `03-stock-articles-390`       | Icônes seules, encart en double            | Actions nommées, encart unique avec bouton                  |
| `09-fiche-article-390`        | —                                          | Titre sous la barre d'état, « Ajouter un format » plus haut |
| `01-accueil-equipe-1440`      | —                                          | Accès rapides en 3 colonnes                                 |

## 6. Résultats des tests

| Vérification                                                                                             | Résultat                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run -s check` : typecheck, lint, format, tests unitaires, build de production, recherche de secrets | **Réussi** : 29 fichiers et **146 tests** passés (142 avant, 4 ajoutés), build réussi, aucun secret détecté (647 fichiers)                                             |
| `git diff --check`                                                                                       | Aucune erreur                                                                                                                                                          |
| Éléments cliquables sous la barre d'état simulée, sur les 6 écrans de l'équipe, à 390, 375 et 430 px     | **Avant** : 6 par écran (tout l'en-tête). **Après** : 0                                                                                                                |
| Bouton « Fermer » des panneaux latéraux                                                                  | Avant : à 12 px du haut, sous la batterie. Après : à 59 px, sous la barre d'état                                                                                       |
| Dernier bouton de chaque page, défilée jusqu'en bas, à 375, 390 et 430 px                                | Au-dessus de la barre d'onglets sur les 12 combinaisons. La barre est à 46 px du bas : 12 px de marge plus la zone du geste                                            |
| Débordement horizontal, à 375, 390, 430 et 1 440 px                                                      | 0 px partout                                                                                                                                                           |
| Erreurs JavaScript                                                                                       | 0 sur les 39 scénarios                                                                                                                                                 |
| Parcours sur la maquette                                                                                 | « Ajouter un produit » et « Réception » s'ouvrent directement, puis le paramètre est retiré de l'adresse. Fiche article, saisie d'inventaire et menu « Plus » vérifiés |
| Routes publiques, avec chargement puis rechargement, à 390 et 1 440 px                                   | `/`, `/produits`, `/produits/braid-gel`, `/connexion`, `/route/inconnue` : 0 erreur. `/admin/stock/ouverture` sans session renvoie vers `/connexion`                   |
| Écritures                                                                                                | Seule `saisir_inventaire_ouverture` a été appelée, **sur la maquette locale**. Aucune requête vers Supabase                                                            |

`bash scripts/test-db.sh` n'a pas été relancé : aucun fichier SQL n'est modifié.

## 7. Anomalies restantes

1. **Non vérifié sur un vrai iPhone.** La correction utilise le réglage standard des zones de l'iPhone, déjà employé par l'application publique, et la simulation la confirme. À vérifier sur votre téléphone après publication : app installée, puis Clientes et menu « Plus ».
2. **Champ masqué par le clavier.** Sur iPhone, le navigateur fait normalement défiler la page vers le champ touché. Ce comportement ne se simule pas : à confirmer à l'usage.
3. **Liste des articles longue sur téléphone.** Chaque article y occupe une carte haute (état, disponible, réservé, en rayon, seuil, actions). Elle est lisible, mais longue à parcourir : la recherche et le filtre par catégorie aident.
4. **Système de design.** Le menu « Plus » affiche toujours ce module réservé à l'équipe. Il est inchangé, pour ne supprimer aucune fonction.
5. **Une icône seule dans « Nouvelle réception ».** Le bouton « Retirer la ligne » n'est qu'une croix. Son nom complet est lu par les lecteurs d'écran. C'est une action secondaire, que je n'ai pas modifiée.

## 8. À reporter aux prochaines phases

- Créer plusieurs formats en une seule fois lors de la création d'un produit. Aujourd'hui, on crée le produit avec un format, puis on ajoute les autres un par un depuis sa fiche.
- Une vue « Produits » de la page Stock qui regroupe les formats par produit, comme l'inventaire d'ouverture.
- Une saisie rapide des réceptions par produit, avec une ligne par format.
- Choisir entre Vercel et GitHub Pages (point déjà soulevé dans `LOT_2_1_PUBLICATION.md`).

## 9. Suite proposée, sur votre autorisation

1. Commit local de ces fichiers sur `lot-ux-espace-equipe`, rapport compris si vous le souhaitez.
2. Push de la branche seule, pour obtenir un aperçu Vercel. Vous pourrez l'essayer sur votre iPhone, connectée.
3. Si c'est conforme : fusion dans `main`, publication, puis vérification en production.

## 10. Finalisation (seconde passe)

### Corrections finales

1. **Accueil sur téléphone réordonné** (`PageAdminAccueil.tsx`) :
   - ordre : « Bonjour », puis « Que voulez-vous faire ? », puis le choix de période et le bouton « Commandes », puis les statistiques ;
   - les règles par rôle sont inchangées ;
   - mesuré à 375, 390 et 430 px : les accès rapides commencent à 237 px du haut, contre environ 860 px pour le choix de période ;
   - les tuiles « Inventaire d'ouverture », « Ajouter un produit », « Produits et quantités » et « Réception de marchandise » sont visibles sans défiler.
2. **Confirmation après enregistrement dans l'inventaire : défaut trouvé et corrigé** (`PageAdminInventaireOuverture.tsx`) :
   - après « Enregistrer », la liste est relue avant que la ligne reçoive sa réponse ;
   - devenue « inventoriée », la ligne quittait le filtre « À inventorier » et disparaissait ;
   - ni la coche verte ni la notification ne s'affichaient alors ;
   - le test unitaire ne le voyait pas, parce que l'ordre des deux étapes y est différent ;
   - correction : la ligne est retenue dès l'envoi. Vérifié dans le navigateur sur la maquette : « Enregistré : 12 unités. De nouveau commandable sur le site. » et « 1 sur 3 formats comptés ».

### Parcours vérifiés sur téléphone (maquette locale, barre d'état et zone du geste simulées)

| Parcours                         | Résultat, à 375, 390 et 430 px                                                                                                                                        |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ajouter un produit               | Depuis l'accueil, le formulaire s'ouvre directement. Boutons « Annuler » et « Créer le produit » au-dessus du geste. « Fermer » à 59 px, sous la barre d'état         |
| Ajouter un format                | Fiche, puis « Ajouter un format à … » ; formulaire « Ajouter le format » et « Annuler ». Fiche longue défilée jusqu'en bas : l'en-tête et « Fermer » restent en place |
| Consulter les produits           | « Produits et quantités » mène à l'onglet « Articles ». Les actions portent leur nom en texte (« Réception »…)                                                        |
| Réception                        | Le formulaire s'ouvre directement. Boutons « Annuler » et « Enregistrer » au-dessus du geste                                                                          |
| Inventaire d'ouverture et saisie | Accès par la tuile en or. Champ avec clavier numérique (`inputmode="numeric"`), puis « Enregistrer »                                                                  |
| Confirmation                     | Coche verte et compteur du produit à jour                                                                                                                             |
| Menu « Plus »                    | 6 entrées, chacune expliquée. Un toucher ouvre le module et referme le menu                                                                                           |

Résultats d'ensemble :

- 21 parcours (7 parcours × 3 largeurs) ;
- 0 erreur JavaScript ;
- 0 débordement horizontal ;
- 0 bouton visible sous la barre d'état ;
- dernier bouton de chaque page au-dessus de la barre d'onglets, sur les 12 combinaisons.

Captures `parcours-*` dans `sauvegardes/captures-lot-ux/final/`.

### Ce qui n'a pas été testé

- **Aucun test sur un véritable iPhone.** Toutes les vérifications sont simulées dans Chromium : la barre d'état (47 px) et la zone du geste (34 px) y sont reproduites par des variables CSS.
- **Le clavier de l'iPhone ne se simule pas.** Seuls sont vérifiés :
  - le type de clavier demandé (numérique) ;
  - le défilement des fenêtres, qui permet de remonter un champ.

  Que le clavier ne masque aucun champ reste à confirmer sur votre téléphone.

### Contrôles techniques

| Commande           | Résultat                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `npm run -s check` | Réussi : 29 fichiers et 146 tests passés, build réussi, aucun secret détecté (648 fichiers)            |
| `git diff --check` | Aucune erreur                                                                                          |
| Routes publiques   | `/`, `/produits`, `/produits/braid-gel`, `/connexion`, `/route/inconnue` : 0 erreur, à 390 et 1 440 px |

Aucun test n'a été modifié pendant cette seconde passe.
