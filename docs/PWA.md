# PWA et fonctionnement hors connexion

La coquille PWA est active en production. Le service worker est enregistré uniquement en
production et son activation reste coordonnée avec les opérations et les saisies en cours.

## Déjà en place

- `index.html` : `theme-color`, `color-scheme`, `viewport-fit=cover` (encoches des téléphones).
- `src/hooks/useEnLigne.ts` + `BandeauHorsLigne` : la cliente est prévenue quand le réseau est coupé.
- `public/offline.html` : écran de repli autonome, également utilisable pour l'espace équipe.
- Espace admin chargé à la demande (`lazy`) : le site public reste léger à installer.
- Aucune logique métier dans le navigateur : rien à resynchroniser après une coupure.

## Stratégie de cache en place

- **mis en cache** : coquille publique déjà visitée, assets Vite, icônes, polices et manifeste ;
- **repli** : `offline.html` si aucune page publique n'est disponible ;
- **jamais mis en cache** : Supabase, stock, commandes, rendez-vous et espace `/admin` ;
- **commander et réserver exigent le réseau** : aucune file métier hors connexion (pas de stock
  fantôme, voir `ARCHITECTURE.md`, section H).

Le cache est versionné par publication. Une mise à jour attend un geste sûr et ne force pas de
rechargement pendant une saisie ou une opération.

## Limites et validation restante

Le mode hors connexion ne promet pas la consultation de données qui n'ont pas encore été chargées
en ligne. La validation sur Android et iPhone doit encore être faite sur un déploiement HTTPS réel :
ouvrir une page publique, couper le réseau, naviguer vers une page déjà visitée puis vérifier le
repli, et confirmer qu'une commande, une réservation ou une action `/admin` reste bloquée sans
réseau.
