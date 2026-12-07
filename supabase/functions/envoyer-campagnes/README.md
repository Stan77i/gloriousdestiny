# envoyer-campagnes — fonction serveur des campagnes marketing

**Préparée localement, non déployée, jamais exécutée contre un vrai service push.**

## Avant toute mise en service

1. Appliquer `supabase/migrations/20261210090000_marketing_campagnes.sql` (avec validation).
2. Générer une paire de clés VAPID (`npx web-push generate-vapid-keys`) ; la clé **privée**
   ne va que dans les secrets du serveur.
3. Poser les secrets côté serveur :
   `supabase secrets set MARKETING_SECRET_APPEL=… VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:… SITE_URL=https://…`
   (`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis par Supabase.)
4. Déployer : `supabase functions deploy envoyer-campagnes --no-verify-jwt`
   (l'appel est protégé par l'en-tête `x-gd-secret`).
5. Planifier un appel toutes les 5 minutes (pg_cron + pg_net, ou planificateur Supabase).
6. Laisser `MARKETING_ENVOI_ACTIF` absent : la page Marketing affiche « envoi non activé ».
   Vérifier la réception sur appareils réels, puis seulement poser `MARKETING_ENVOI_ACTIF=oui`.
7. Le service worker du site (`public/sw.js`) doit d'abord savoir afficher un message `push`
   de type `campagne` et ouvrir `url` au toucher : pas encore fait (fichier partagé).

## Garde-fous

- Consentement : seules les visiteuses abonnées à la catégorie de la campagne, et les membres
  de l'équipe actifs ayant laissé l'alerte push, sont visés (fonction SQL `cibles_marketing`).
- Doublons : destinataires figés une fois ; envois réservés sous verrou (`for update skip locked`).
- Abus : 5 campagnes et 1 000 envois au plus par passage ; une campagne par audience sur 20 h ;
  un appareil reçoit au plus un message marketing sur 20 h ; pas d'envoi de 21 h à 8 h.
- Résultat : « envoyé » seulement sur réponse 201 ; 404/410 révoquent l'abonnement ;
  3 tentatives au plus pour les erreurs temporaires (429, 5xx, réseau).
