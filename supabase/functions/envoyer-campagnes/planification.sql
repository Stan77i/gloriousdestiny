-- Glorious Destiny : planification de la fonction envoyer-campagnes.
-- PRÉPARÉE, NON ACTIVÉE. Ce fichier n'est PAS une migration : il n'est jamais appliqué
-- automatiquement. À exécuter à la main (éditeur SQL Supabase), seulement quand :
--   1. la migration 20261210090000_marketing_campagnes.sql est appliquée ;
--   2. la fonction est déployée (--no-verify-jwt) avec ses secrets ;
--   3. MARKETING_ENVOI_ACTIF est encore ABSENT (premiers passages à blanc : la page Marketing
--      affiche alors « Envoi Push non activé » et la clé publique devient lisible par le site).
-- Prérequis : extensions pg_cron et pg_net activées (Database → Extensions).
-- Les deux valeurs ci-dessous restent dans Vault, chiffrées ; rien n'est écrit dans le dépôt.

-- 1. Secrets (remplacer les deux valeurs entre chevrons au moment de l'exécution).
select vault.create_secret('https://<REF_PROJET>.supabase.co/functions/v1/envoyer-campagnes', 'gd_marketing_url');
select vault.create_secret('<MARKETING_SECRET_APPEL : la même valeur que le secret de la fonction>', 'gd_marketing_secret');

-- 2. Passage toutes les 5 minutes. La fonction elle-même refuse la nuit (programmation 8 h – 21 h),
--    limite chaque passage (5 campagnes, 1 000 envois, 50 s) et ne fait rien sans échéance.
select cron.schedule(
  'gd-envoyer-campagnes',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'gd_marketing_url'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-gd-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'gd_marketing_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);

-- Contrôle : select * from cron.job where jobname = 'gd-envoyer-campagnes';
--            select * from cron.job_run_details order by start_time desc limit 10;
-- Geste inverse (arrêt immédiat de la planification) :
--   select cron.unschedule('gd-envoyer-campagnes');
-- Arrêt des ENVOIS sans arrêter la planification : retirer le secret MARKETING_ENVOI_ACTIF.
