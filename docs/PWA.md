# PWA et fonctionnement hors connexion

La coquille PWA et le socle métier hors connexion sont actifs sur la branche
`reprise-phase-5-operations`. Le cache local ne remplace jamais l’autorité de Supabase : les droits,
les rôles et les validations restent contrôlés au serveur.

## Déjà en place

- `index.html` : `theme-color`, `color-scheme`, `viewport-fit=cover` (encoches des téléphones).
- `src/hooks/useEnLigne.ts` + `BandeauHorsLigne` : l’état réseau est visible et les domaines pris en charge sont explicités.
- `public/offline.html` : écran de repli autonome, également utilisable pour l’espace équipe.
- Espace admin chargé à la demande (`lazy`) : le site public reste léger à installer.
- `public/sw.js` : coquille et assets précachés, navigation avec repli hors ligne et activation différée.
- IndexedDB (avec repli mémoire) : cache de lectures autorisées séparé par compte et file d’opérations persistante.
- Synchronisation sur retour `online`, focus et intervalle de deux minutes, avec verrou par compte.

## Stratégie de cache en place

- **mis en cache** : coquille publique déjà visitée, assets Vite, icônes, polices et manifeste ;
- **repli** : `offline.html` si aucune page publique n’est disponible ;
- **jamais mis en cache** : Supabase, stock, commandes, rendez-vous et espace `/admin` ;
- **commander et réserver exigent le réseau** : elles ne sont pas mises en file hors connexion.

Le cache est versionné par publication. Une mise à jour attend un geste sûr et ne force pas de
rechargement pendant une saisie ou une opération.

## Domaines pris en charge

- Dépenses : RPC `enregistrer_depense`, avec clé d’idempotence conservée dans la file.
- Réceptions fournisseur : RPC `receptionner`, avec `cle_idempotence` serveur.
- Versements : RPC `ajouter_paiement`, avec `cle_idempotence` serveur.

Chaque opération reste en attente jusqu’à confirmation serveur. Une erreur réseau est réessayable ;
un refus métier est conservé comme refusé et visible dans `/admin/synchronisation`. La déconnexion ne
supprime plus les opérations non confirmées du compte.

## Domaines volontairement exclus

Les ventes, commandes et rendez-vous ne sont pas mis en file hors ligne. Leur contrat d’idempotence,
leurs conflits de stock/créneaux et leurs effets transactionnels doivent être démontrés avant toute
extension.

## Limites de validation

Les tests automatisés et le build couvrent le socle. Un parcours authentifié réel et une coupure
réseau dans un navigateur avec compte autorisé restent à valider sur un environnement HTTPS réel.
Le mode hors connexion ne promet pas la consultation de données qui n’ont jamais été chargées en ligne.
