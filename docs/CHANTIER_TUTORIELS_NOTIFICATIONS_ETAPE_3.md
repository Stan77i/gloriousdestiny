# Chantier tutoriels et notifications — Étape 3 : notifications Push

## Ce qui fonctionne réellement

- **Réception hors application** (`public/sw-push.js`, chargé par `public/sw.js` grâce à un seul `importScripts` isolé) :
  - la notification s'affiche avec l'application fermée ou en arrière-plan ;
  - elle porte le nom « Glorious Destiny », l'icône, le badge monochrome (`icones/badge-96.png`), le titre, le message et une image facultative (en https uniquement) ;
  - un toucher ouvre la bonne page, uniquement sur le site lui-même ; si l'application est déjà ouverte, elle navigue sans rechargement ;
  - les doublons sont évités par `tag` par campagne et par une mémoire des campagnes reçues ;
  - un abonnement renouvelé par le navigateur est automatiquement réenregistré.
- **Parcours d'abonnement** (`src/features/push/`, panneau intégré au centre cliente, à l'espace compte et aux préférences de l'équipe) :
  - le panneau explique avant de demander quoi que ce soit ;
  - la permission n'est demandée qu'après le clic sur « Activer les notifications » ;
  - les catégories sont décochées par défaut ;
  - le visiteur peut répondre « Non merci » ou « Changer d'avis » ;
  - le désabonnement se fait au même endroit que l'abonnement ;
  - un abonnement expiré est signalé et retiré de la base ;
  - si le navigateur a refusé, le panneau explique comment changer ce réglage, sans jamais contourner ce refus ;
  - sur iPhone, le panneau invite à installer l'application sur l'écran d'accueil.
- **Catégories** : Actualités et annonces, Nouveautés, Promotions et offres, Conseils et informations utiles. L'audience d'un envoi est relue au moment de la réservation : une personne désabonnée entre-temps passe en `revoque` et ne reçoit rien.

## Ce qui est prêt côté serveur local et état distant constaté

- Dans le fichier local `20261210090000_marketing_campagnes.sql`, avec son retour arrière :
  - les seuls services Push acceptés sont ceux de Google, Mozilla, Apple et Microsoft ;
  - les clés de l'abonnement sont contrôlées ;
  - un frein limite les abonnements créés par des robots ;
  - les RPC `etat_push_public`, `cle_push_publique`, `revoquer_abonnement_push` et `moteur_purger_abonnements` sont ajoutées ; la purge s'applique 30 jours après la révocation et efface les données de l'appareil quand des envois existent.
- La fonction `envoyer-campagnes` :
  - garde la clé VAPID privée côté serveur ;
  - renvoie une erreur 503 sans nommer les secrets si la configuration est incomplète ;
  - traite un service Push non autorisé comme une erreur 410 ;
  - supprime les abonnements qui répondent 404 ou 410 ;
  - utilise l'en-tête `topic` ;
  - compte les envois réels ;
  - lance la purge à chaque passage.
- La planification est préparée dans `supabase/functions/envoyer-campagnes/planification.sql`, avec pg_cron, pg_net et Vault. Elle **n'est pas activée**, et son geste inverse `cron.unschedule` est fourni.

Une lecture seule du projet Supabase `jsaggenlgszbosgjymmz` a confirmé que le schéma marketing est
déjà présent sous la migration distante `20261208111231` (`marketing_campagnes`), avec RLS activé,
les contraintes attendues et les RPC critiques. Cette session n'a rien appliqué. La fonction Edge
`envoyer-campagnes` n'est pas déployée, aucune ligne n'est présente dans `marketing_moteur` et
l'activation des secrets/planification n'a pas été vérifiée ni effectuée.

## Ce qui nécessite encore des secrets ou une configuration Supabase

1. Comparer et réconcilier explicitement la migration distante `20261208111231` avec le fichier local
   `20261210090000_marketing_campagnes.sql`; ne pas la rejouer aveuglément.
2. Générer de vraies clés VAPID et poser les secrets de la fonction (voir son README).
3. Déployer `envoyer-campagnes`.
4. Exécuter `planification.sql` en remplaçant les valeurs factices.
5. Vérifier un passage réel via `marketing_moteur` avant toute annonce d'activation.

## Tests réalisés

- Tests automatisés :
  - `npm run -s check` : vert, 49 fichiers et 338 tests, dont ceux du Service Worker, du module push et du panneau ;
  - `scripts/test-db.sh` : toutes les sections passent (endpoints refusés, consentement retiré avant l'envoi, révocation, purge) ;
  - les retours arrière sont vérifiés et le schéma est identique après retour ;
  - typecheck et lint de la fonction serveur.
- Navigateur réel (Chromium, build de production servi localement) : 10 contrôles sur 10 réussis, à savoir catégories obligatoires, abonnement enregistré avec les bonnes catégories, notification affichée, application ouverte prévenue, pas de doublon, ouverture de la destination, réception avec l'application fermée, désabonnement, expiration et refus respecté.
  - L'autorisation et les évènements `push` étaient réels.
  - En revanche, **l'abonnement auprès du service Push était simulé**, parce que la version open source de Chromium n'a pas de service Push.
- **Aucun test sur appareil physique** (Android ni iPhone installé) : à faire une fois les clés et le déploiement en place.

## Conflits

- `public/sw.js` était identique sur main et sur toutes les branches ; il n'a reçu que l'ajout d'un `importScripts` protégé par `try`.
- Aucun conflit.
