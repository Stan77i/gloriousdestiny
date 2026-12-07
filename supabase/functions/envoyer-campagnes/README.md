# envoyer-campagnes — fonction serveur des campagnes marketing

**Préparée localement, non déployée, non planifiée.**

## Avant toute mise en service

1. Appliquer `supabase/migrations/20261210090000_marketing_campagnes.sql` (avec validation).
2. Générer une paire de clés VAPID (`npx web-push generate-vapid-keys`) ; la clé **privée**
   ne va que dans les secrets du serveur.
3. Poser les secrets côté serveur :
   `supabase secrets set MARKETING_SECRET_APPEL=… VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:… SITE_URL=https://…`
   (`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis par Supabase.)
4. Déployer : `supabase functions deploy envoyer-campagnes --no-verify-jwt`
   (l'appel est protégé par l'en-tête `x-gd-secret`).
5. Planifier un appel toutes les 5 minutes : `planification.sql` (pg_cron + pg_net + Vault),
   préparé dans ce dossier, **non appliqué** ; à exécuter à la main, geste inverse inclus
   (`cron.unschedule`).
6. Laisser `MARKETING_ENVOI_ACTIF` absent : la page Marketing affiche « envoi non activé ».
   Vérifier la réception sur appareils réels, puis seulement poser `MARKETING_ENVOI_ACTIF=oui`.
7. `SITE_URL` doit être l'adresse exacte du site publié, sous-dossier compris (ex.
   `https://exemple.github.io/gloriousdestiny`) : le service worker n'ouvre au toucher qu'une
   page de son propre site. La réception est assurée par `public/sw-push.js` (chargé par
   `public/sw.js`).
8. La clé VAPID **publique** est enregistrée en base à chaque passage
   (`moteur_marketing_passage`) ; le site la lit (`cle_push_publique`) pour abonner les
   appareils. Tant que la fonction n'est pas passée une fois, l'abonnement n'est pas proposé.

## Garde-fous

- Appel : POST avec l'en-tête `x-gd-secret` (comparaison en temps constant) ; sinon 401. Une
  configuration incomplète répond 503 sans nommer les secrets (les noms vont au journal).
- Adresses d'abonnement : seuls les services push des navigateurs (Google, Mozilla, Apple,
  Microsoft) sont contactés, en base comme dans la fonction ; une autre adresse est révoquée
  sans être appelée.
- Consentement relu juste avant chaque lot : désabonnement, catégorie retirée, alerte coupée
  ou compte désactivé depuis la préparation → `revoque`, rien n'est envoyé.
- Purge à chaque passage : abonnements révoqués depuis 30 jours supprimés, ou adresse et clés
  effacées s'ils ont un historique (`moteur_purger_abonnements`).

- Consentement : seules les visiteuses abonnées à la catégorie de la campagne, et les membres
  de l'équipe actifs ayant laissé l'alerte push, sont visés (fonction SQL `cibles_marketing`).
- Doublons : destinataires figés une fois ; envois réservés sous verrou (`for update skip locked`).
- Abus : 5 campagnes et 1 000 envois au plus par passage ; une campagne par audience sur 20 h ;
  un appareil reçoit au plus un message marketing sur 20 h ; pas d'envoi de 21 h à 8 h.
- Résultat : « envoyé » seulement sur réponse 201 ; 404/410 révoquent l'abonnement ;
  3 tentatives au plus pour les erreurs temporaires (429, 5xx, réseau).
